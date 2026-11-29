import { readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { analyze } from '../analyze.js';
import { dangerousHtmlRule } from '../rules/dangerousHtml.js';
import { hardcodedSecretRule } from '../rules/hardcodedSecret.js';
import { unsafeLinkRule } from '../rules/unsafeLink.js';
import type { SourceFile } from '../sourceFile.js';

type RuleId = 'dangerous-html' | 'hardcoded-secret' | 'unsafe-link';
type ExpectedFindings = Partial<Record<RuleId, number[]>>;

type FixtureManifest = {
  rule_scope: RuleId[];
  combination_matrix: {
    H: RuleId;
    S: RuleId;
    L: RuleId;
    files: string[];
  };
  expected_findings_by_file: Record<string, ExpectedFindings>;
  combination_expected: Record<string, ExpectedFindings>;
};

type FixtureCase = {
  file: string;
  content: string;
  expected: ExpectedFindings;
};

type FindingIdentity = {
  id: string;
  rule: string;
  file: string;
  line: number;
};

const labDirectory = fileURLToPath(
  new URL('../../../test-fixtures/rule-lab/', import.meta.url),
);
const fixturesDirectory = join(labDirectory, 'fixtures');
const manifestPath = join(labDirectory, 'expected-results.json');
const manifest = JSON.parse(
  await readFile(manifestPath, 'utf8'),
) as FixtureManifest;
const expectedFindingsByFile = {
  ...manifest.expected_findings_by_file,
  ...manifest.combination_expected,
};

const rules = [hardcodedSecretRule, dangerousHtmlRule, unsafeLinkRule];

async function listFilesRecursively(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nestedPaths = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = join(directory, entry.name);

      if (entry.isDirectory()) {
        return listFilesRecursively(entryPath);
      }

      return entry.isFile() ? [entryPath] : [];
    }),
  );

  return nestedPaths.flat().sort();
}

function compareFindings(
  left: FindingIdentity,
  right: FindingIdentity,
): number {
  if (left.file !== right.file) {
    return left.file < right.file ? -1 : 1;
  }

  if (left.rule !== right.rule) {
    return left.rule < right.rule ? -1 : 1;
  }

  return left.line - right.line;
}

function getExpectedFindings(
  file: string,
  expected: ExpectedFindings,
): FindingIdentity[] {
  return Object.entries(expected)
    .flatMap(([rule, lines]) =>
      (lines ?? []).map((line) => ({
        id: rule,
        rule,
        file,
        line,
      })),
    )
    .sort(compareFindings);
}

const fixtureCases: FixtureCase[] = await Promise.all(
  (await listFilesRecursively(fixturesDirectory)).map(async (absolutePath) => {
    const relativePath = relative(fixturesDirectory, absolutePath)
      .split(sep)
      .join('/');
    const file = `fixtures/${relativePath}`;
    const expected = expectedFindingsByFile[file];

    if (!expected) {
      throw new Error(`Missing expected results for fixture: ${file}`);
    }

    return {
      file,
      content: await readFile(absolutePath, 'utf8'),
      expected,
    };
  }),
);

const combinationFileSet = new Set(manifest.combination_matrix.files);
const combinationCases = fixtureCases.filter(({ file }) =>
  combinationFileSet.has(file),
);

function analyzeFixture(fixture: FixtureCase) {
  const sourceFile: SourceFile = {
    path: fixture.file,
    content: fixture.content,
  };

  return analyze([sourceFile], rules);
}

describe('deterministic rule fixture regression lab', () => {
  it('includes all 34 fixtures with an expected-results entry', () => {
    const actualFiles = fixtureCases.map(({ file }) => file).sort();
    const expectedFiles = Object.keys(expectedFindingsByFile).sort();

    expect(fixtureCases).toHaveLength(34);
    expect(actualFiles).toEqual(expectedFiles);
  });

  it.each(fixtureCases)(
    'matches expected rule identities and source locations for $file',
    (fixture) => {
      const findings = analyzeFixture(fixture);
      const actualFindings = findings
        .map(({ id, rule, file, line }) => ({ id, rule, file, line }))
        .sort(compareFindings);
      const expectedFindings = getExpectedFindings(
        fixture.file,
        fixture.expected,
      );

      expect(actualFindings).toEqual(expectedFindings);

      for (const finding of findings) {
        expect(finding.id).toBe(finding.rule);
        expect(finding.category).toBe('security');
        expect(finding.severity).toBe('high');
        expect(finding.confidence).toBe(1);
        expect(finding.requiresAIReview).toBe(true);
        expect(finding.evidence).toBeTruthy();

        if (finding.rule === 'hardcoded-secret') {
          expect(finding.evidence ?? '').toContain('[REDACTED]');
        }
      }
    },
  );

  it('contains all eight H/S/L rule-presence combinations', () => {
    const actualCombinationFiles = combinationCases
      .map(({ file }) => file)
      .sort();

    expect(combinationCases).toHaveLength(8);
    expect(actualCombinationFiles).toEqual(
      [...manifest.combination_matrix.files].sort(),
    );

    const combinationCodes = actualCombinationFiles
      .map((file) =>
        basename(file).match(/combo-H([01])-S([01])-L([01])\.tsx$/),
      )
      .map((match) => match?.slice(1).join(''))
      .sort();

    expect(combinationCodes).toEqual([
      '000',
      '001',
      '010',
      '011',
      '100',
      '101',
      '110',
      '111',
    ]);
  });

  it.each(combinationCases)(
    'keeps the H/S/L matrix behavior isolated for $file',
    (fixture) => {
      const match = basename(fixture.file).match(
        /combo-H([01])-S([01])-L([01])\.tsx$/,
      );

      expect(match).not.toBeNull();

      const expectedRules = [
        ...(match?.[1] === '1' ? ['dangerous-html'] : []),
        ...(match?.[2] === '1' ? ['hardcoded-secret'] : []),
        ...(match?.[3] === '1' ? ['unsafe-link'] : []),
      ].sort();
      const actualRules = analyzeFixture(fixture)
        .map(({ rule }) => rule)
        .sort();

      expect(actualRules).toEqual(expectedRules);
    },
  );
});
