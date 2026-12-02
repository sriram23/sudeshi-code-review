import type { Finding } from '../analyzer/finding.js';
import { describe, expect, it, vi } from 'vitest';
import { generateTerminalReport } from './terminalReporter.js';

function createFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'finding-1',
    category: 'security',
    severity: 'high',
    confidence: 1,
    file: 'src/example.ts',
    line: 12,
    rule: 'dangerous-html',
    message: 'Example finding',
    requiresAIReview: false,
    ...overrides,
  };
}

function stripAnsi(value: string): string {
  const sequences = [
    '\u001b[0m',
    '\u001b[1m',
    '\u001b[2m',
    '\u001b[31m',
    '\u001b[32m',
    '\u001b[33m',
    '\u001b[36m',
  ];

  return sequences.reduce(
    (result, sequence) => result.replaceAll(sequence, ''),
    value,
  );
}

/**
 * Reconstruct the original evidence from the terminal's indented code rows.
 *
 * A continuation row starts with "    > ".
 * A new source line starts with four spaces.
 */
function reconstructEvidence(report: string): string {
  const evidenceStart = report.indexOf('Evidence:');

  expect(evidenceStart).toBeGreaterThanOrEqual(0);

  const evidenceContentStart = evidenceStart + 'Evidence:\n'.length;

  const remediationStart = report.indexOf(
    '\n  Recommended action:',
    evidenceContentStart,
  );

  expect(remediationStart).toBeGreaterThan(evidenceContentStart);

  const evidenceBlock = report.slice(evidenceContentStart, remediationStart);

  const reconstructedLines: string[] = [];

  for (const line of evidenceBlock.split('\n')) {
    if (line.startsWith('    > ')) {
      expect(reconstructedLines.length).toBeGreaterThan(0);

      reconstructedLines[reconstructedLines.length - 1] += line.slice(6);
    } else if (line.startsWith('    ')) {
      reconstructedLines.push(line.slice(4));
    } else {
      reconstructedLines.push(line);
    }
  }

  return reconstructedLines.join('\n');
}

describe('generateTerminalReport', () => {
  it.each([80, 100, 120])('keeps the divider within %i columns', (width) => {
    const report = generateTerminalReport(
      { findings: [], filesScanned: 2, durationMs: 40 },
      { color: false, width },
    );
    const dividerLines = report.split('\n').filter((line) => /^─+$/.test(line));
    expect(dividerLines.length).toBeGreaterThan(0);
    expect(dividerLines.every((line) => line.length <= width)).toBe(true);
    expect(new Set(dividerLines.map((line) => line.length)).size).toBe(1);
  });

  it('reports disabled AI review once, including for empty results', () => {
    for (const findings of [
      [],
      [
        createFinding({ requiresAIReview: true }),
        createFinding({ id: 'two', requiresAIReview: true }),
      ],
    ]) {
      const report = generateTerminalReport(
        { findings, filesScanned: 1, durationMs: 50 },
        { color: false, aiReviewConfigured: false },
      );
      expect(report.match(/AI review was not configured/g)).toHaveLength(1);
      expect(report).not.toContain('Status: Not performed');
    }
  });

  it('retains per-finding skipped statuses when configured AI review ran', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({ requiresAIReview: true }),
          createFinding({
            id: 'assessed',
            requiresAIReview: true,
            aiReview: {
              valid: true,
              confidence: 0.8,
              reason: 'Reviewed',
              recommendation: 'Verify',
            },
          }),
        ],
        filesScanned: 1,
        durationMs: 50,
      },
      { color: false, aiReviewConfigured: true },
    );
    expect(report).toContain('AI ASSESSMENT (ADVISORY)');
    expect(report).toContain('Status: Not performed');
    expect(report).toContain('AI considers this a valid finding');
    expect(report).not.toContain('AI review was not configured');
  });

  it('wraps prose at spaces and splits long tokens only as needed', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            message: 'A string-prefix must remain intact in recommended text.',
          }),
        ],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: false, width: 30 },
    );
    expect(report).toContain('string-prefix');
    expect(report.split('\n').every((line) => line.length <= 30)).toBe(true);
  });

  it('sanitizes control characters in rule identifiers before rendering headings', () => {
    const report = generateTerminalReport(
      {
        findings: [createFinding({ rule: 'unsafe\u001b[31m\nrule' })],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: false, width: 80 },
    );
    expect(report).toContain('unsafe\\x1B[31m\\x0Arule');
    expect(report).not.toContain('\u001b[31m');
  });

  it('keeps sanitized escape sequences intact when a rule heading wraps', () => {
    const report = generateTerminalReport(
      {
        findings: [createFinding({ rule: `${'a'.repeat(16)}\nend` })],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: false, width: 24 },
    );
    const lines = report.split('\n');
    expect(report).toContain('\\x0A');
    expect(lines.some((line) => line.includes('\\x0A'))).toBe(true);
    expect(lines.every((line) => line.length <= 24)).toBe(true);
    expect(
      [...report].every((character) => {
        const code = character.codePointAt(0) ?? 0;
        return !(
          code <= 0x08 ||
          (code >= 0x0b && code <= 0x1f) ||
          (code >= 0x7f && code <= 0x9f)
        );
      }),
    ).toBe(true);
  });

  it('sanitizes multiline rule names in the summary and heading, preserving evidence lines', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            rule: 'custom-rule\nsecond-line',
            evidence: 'first evidence line\nsecond evidence line',
          }),
        ],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: false, width: 120 },
    );

    expect(report).toContain('By rule: custom-rule\\x0Asecond-line (1)');
    expect(report).toContain('[HIGH] custom-rule\\x0Asecond-line');
    expect(report).not.toContain('By rule: custom-rule\nsecond-line');
    expect(report).toContain('first evidence line\n    second evidence line');
  });

  it('renders an accurate summary and cautious wording for empty results', () => {
    const report = generateTerminalReport(
      {
        findings: [],
        filesScanned: 5,
        durationMs: 1250,
      },
      { color: false },
    );

    expect(report).toContain('SUDESHI CODE REVIEW');
    expect(report).toContain('5 files · 0 findings · 1.25s');
    expect(report).toContain('0 high · 0 medium · 0 low');
    expect(report).toContain('By rule: none');

    expect(report).toContain(
      'No supported patterns were detected by the current rules.',
    );

    const normalizedReport = report.replace(/\s+/g, ' ');

    expect(normalizedReport).toContain(
      'does not establish that the repository is secure.',
    );

    expect(report).not.toContain('The repository is secure.');
    expect(report).not.toContain('\u001b[');
  });

  it('includes severity counts and counts grouped by rule', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            severity: 'high',
            rule: 'dangerous-html',
          }),
          createFinding({
            severity: 'medium',
            rule: 'hardcoded-secret',
          }),
          createFinding({
            severity: 'low',
            rule: 'dangerous-html',
          }),
          createFinding({
            severity: 'high',
            rule: 'unsafe-link',
          }),
        ],
        filesScanned: 10,
        durationMs: 500,
      },
      { color: false },
    );

    expect(report).toContain('10 files · 4 findings');
    expect(report).toContain('2 high · 1 medium · 1 low');

    expect(report).toContain('dangerous-html (2)');
    expect(report).toContain('hardcoded-secret (1)');
    expect(report).toContain('unsafe-link (1)');
  });

  it('renders distinct finding fields and rule-specific remediation', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            rule: 'hardcoded-secret',
            message: 'A secret-like identifier has a static string value.',
            evidence: "const apiKey = 'example';",
          }),
        ],
        filesScanned: 1,
        durationMs: 500,
      },
      { color: false },
    );

    expect(report).toContain('[HIGH] hardcoded-secret');
    expect(report).toContain('src/example.ts:12');

    expect(report).toContain('Explanation:');
    expect(report).toContain(
      'A secret-like identifier has a static string value.',
    );

    expect(report).toContain('Rule confidence:');
    expect(report).toContain('100%');

    expect(report).toContain('Evidence:');
    expect(report).toContain("const apiKey = 'example';");

    expect(report).toContain('Recommended action:');
    expect(report.replace(/\s+/g, ' ')).toContain(
      'not proof that the value is a live credential',
    );
    expect(report.replace(/\s+/g, ' ')).toContain('approved secret store');
    expect(report.replace(/\s+/g, ' ')).toContain(
      'Rotate it if it was committed',
    );
  });

  it('keeps multiple findings separate and consistently structured', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            id: 'finding-1',
            rule: 'dangerous-html',
            file: 'src/first.tsx',
            line: 10,
          }),
          createFinding({
            id: 'finding-2',
            severity: 'medium',
            rule: 'unsafe-link',
            file: 'src/second.tsx',
            line: 20,
            message: 'A javascript URL was detected.',
          }),
        ],
        filesScanned: 2,
        durationMs: 900,
      },
      { color: false },
    );

    expect(report).toContain('[HIGH] dangerous-html');
    expect(report).toContain('[MEDIUM] unsafe-link');

    expect(report).toContain('src/first.tsx:10');
    expect(report).toContain('src/second.tsx:20');

    expect(report).toContain('dangerous-html');
    expect(report).toContain('unsafe-link');
    expect(report).toContain('Recommended action:');
  });

  it('wraps long evidence without losing code, indentation, or line breaks', () => {
    const evidence = [
      "    const veryLongIdentifier = 'some-value-that-exceeds-the-terminal-width';",
      '    return veryLongIdentifier;',
    ].join('\n');

    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            evidence,
          }),
        ],
        filesScanned: 1,
        durationMs: 400,
      },
      { color: false, width: 28 },
    );

    expect(reconstructEvidence(report)).toBe(evidence);
  });

  it('wraps long file paths without losing characters or the line number', () => {
    const filePath =
      'src/very/long/nested/directory/structure/components/person-json-ld.tsx';

    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            file: filePath,
            line: 42,
          }),
        ],
        filesScanned: 1,
        durationMs: 400,
      },
      { color: false, width: 32 },
    );

    const headingStart = report.indexOf('[HIGH] dangerous-html');
    const locationBlock =
      report.slice(headingStart).split('\n  Explanation:')[0] ?? '';

    expect(locationBlock.replace(/\s/g, '')).toContain(
      `${filePath}:42`.replace(/\s/g, ''),
    );
  });

  it('renders newlines in finding paths as visible escapes without affecting evidence', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            file: 'src/unsafe\nname.ts',
            line: 42,
            evidence: 'first evidence line\nsecond evidence line',
          }),
        ],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: false, width: 100 },
    );

    expect(report).toContain('src/unsafe\\x0Aname.ts:42');
    expect(report).not.toContain('src/unsafe\nname.ts:42');
    expect(report).toContain('first evidence line\n    second evidence line');
  });

  it('keeps every rendered line within a narrow configured width', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            file: 'src/a/very/long/path/with/many/nested/directories/example.tsx',
            message:
              'This explanation contains a very long unbroken identifier called dangerouslySetInnerHTML and additional text that needs wrapping.',
            evidence:
              "const veryLongIdentifier = 'some-value-that-exceeds-the-terminal-width';\nreturn veryLongIdentifier;",
          }),
        ],
        filesScanned: 1,
        durationMs: 400,
      },
      { color: false, width: 32 },
    );

    for (const line of report.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it('renders rule-specific remediation for the other supported rules', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            rule: 'dangerous-html',
          }),
          createFinding({
            id: 'finding-2',
            rule: 'unsafe-link',
          }),
        ],
        filesScanned: 2,
        durationMs: 500,
      },
      { color: false },
    );

    expect(report).toContain('sanitize it with a maintained HTML sanitizer');
    expect(report).toContain('Reject javascript: URLs');
    expect(report).toContain('explicitly approved schemes');
  });

  it('shows unknown-rule remediation fallback text', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            rule: 'unknown-rule',
          }),
        ],
        filesScanned: 1,
        durationMs: 300,
      },
      { color: false },
    );

    expect(report.replace(/\s+/g, ' ')).toContain(
      'No rule-specific remediation guidance is available for this rule.',
    );
  });

  it('keeps AI assessment separate from deterministic remediation', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            rule: 'hardcoded-secret',
            aiReview: {
              valid: false,
              confidence: 0.85,
              reason: 'The value appears to be a placeholder.',
              recommendation: 'Verify whether the value is used in production.',
            },
          }),
        ],
        filesScanned: 1,
        durationMs: 300,
      },
      { color: false },
    );

    expect(report).toContain('Recommended action:');
    expect(report.replace(/\s+/g, ' ')).toContain(
      'not proof that the value is a live credential',
    );
    expect(report).not.toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
    expect(report).toContain('AI ASSESSMENT (ADVISORY)');
    expect(report).toContain('Assessment:');
    expect(report).toContain('AI considers this a possible false positive');
    expect(report).toContain('AI confidence');
    expect(report).toContain('85%');
    expect(report).toContain('The value appears to be a placeholder.');
    expect(report).toContain('AI recommendation:');
    expect(report).toContain('Limitations:');

    const normalizedReport = report.replace(/\s+/g, ' ');
    expect(normalizedReport).toContain(
      'does not prove that a finding is exploitable or a false positive',
    );
  });

  it('labels deterministic-only findings without implying an AI assessment', () => {
    const report = generateTerminalReport(
      {
        findings: [createFinding({ requiresAIReview: false })],
        filesScanned: 1,
        durationMs: 300,
      },
      { color: false },
    );

    expect(report).not.toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
    expect(report).not.toContain('AI ASSESSMENT (ADVISORY)');
  });

  it('labels AI-supported findings as an advisory assessment', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            aiReview: {
              valid: true,
              confidence: 0.75,
              reason: 'The source supports the rule-engine finding.',
              recommendation: 'Review the identified rendering path.',
            },
          }),
        ],
        filesScanned: 1,
        durationMs: 300,
      },
      { color: false },
    );

    expect(report).toContain('AI ASSESSMENT (ADVISORY)');
    expect(report).toContain('AI considers this a valid finding');
    expect(report).toContain('75%');
    expect(report).toContain('The source supports the rule-engine finding.');
    expect(report).toContain('Review the identified rendering path.');
  });

  it('shows when a requested AI assessment was not performed', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            severity: 'high',
            confidence: 0.9,
            rule: 'dangerous-html',
            message: 'Potentially dangerous HTML was detected.',
            requiresAIReview: true,
          }),
        ],
        filesScanned: 1,
        durationMs: 300,
      },
      { color: false },
    );

    expect(report).not.toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
    expect(report).toContain('AI ASSESSMENT (ADVISORY)');
    expect(report).toContain('Status:');
    expect(report).toContain('Not performed');

    const normalizedReport = report.replace(/\s+/g, ' ');

    expect(normalizedReport).toContain(
      'The deterministic rule-engine result remains unchanged',
    );
    expect(report).toContain('HIGH');
    expect(report).toContain('90%');
    expect(report).toContain('Potentially dangerous HTML was detected.');
    expect(report).not.toContain('AI confidence');
  });

  it('adds ANSI colors when color output is enabled', () => {
    const report = generateTerminalReport(
      {
        findings: [createFinding()],
        filesScanned: 1,
        durationMs: 500,
      },
      { color: true },
    );

    expect(report).toContain('\u001b[');

    expect(report).toContain('\u001b[1m\u001b[36mSUDESHI CODE REVIEW\u001b[0m');
    expect(report).toContain('\u001b[1m\u001b[31m[HIGH] \u001b[0m');
    expect(report).toContain('\u001b[1mdangerous-html\u001b[0m');
    expect(report).toContain('\u001b[32m✓ Scan complete');
    expect(report).not.toContain('\u001b[36mSUMMARY');

    expect(stripAnsi(report)).toContain('dangerous-html');
    expect(stripAnsi(report)).toContain('Recommended action:');
  });

  it('keeps ANSI-colored visible lines within 80 columns', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            file: `src/${'deep-directory/'.repeat(8)}long-file-name.ts`,
            message: `This is a long finding description with normal words and an identifier ${'unbroken'.repeat(12)} that must wrap safely.`,
          }),
        ],
        filesScanned: 1,
        durationMs: 20,
      },
      { color: true, width: 80 },
    );
    expect(
      stripAnsi(report)
        .split('\n')
        .every((line) => line.length <= 80),
    ).toBe(true);
  });

  it('uses severity colors only for severity and keeps ordinary text neutral', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({ severity: 'medium', rule: 'medium-rule' }),
          createFinding({ severity: 'low', rule: 'low-rule' }),
        ],
        filesScanned: 2,
        durationMs: 500,
      },
      { color: true },
    );

    expect(report).toContain('\u001b[1m\u001b[33m[MEDIUM] \u001b[0m');
    expect(report).toContain('\u001b[1m\u001b[2m[LOW] \u001b[0m');
    expect(report).toContain('\n  Explanation: Example finding');
    expect(report).not.toContain('\u001b[33mExample finding');
  });

  it('sanitizes terminal control characters in paths and evidence', () => {
    const report = generateTerminalReport(
      {
        findings: [
          createFinding({
            file: 'src/unsafe\u001b[31m.ts',
            evidence: 'value\u0007',
          }),
        ],
        filesScanned: 1,
        durationMs: 100,
      },
      { color: false },
    );

    expect(report).toContain('src/unsafe\\x1B[31m.ts');
    expect(report).toContain('value\\x07');
    expect(report).not.toContain('\u001b[31m');
  });

  it('disables automatic colors when NO_COLOR is set', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      process.stdout,
      'isTTY',
    );

    vi.stubEnv('NO_COLOR', '1');

    Object.defineProperty(process.stdout, 'isTTY', {
      configurable: true,
      value: true,
    });

    try {
      const report = generateTerminalReport({
        findings: [],
        filesScanned: 5,
        durationMs: 1250,
      });

      expect(report).not.toContain('\u001b[');
    } finally {
      vi.unstubAllEnvs();

      if (originalDescriptor) {
        Object.defineProperty(process.stdout, 'isTTY', originalDescriptor);
      } else {
        Reflect.deleteProperty(process.stdout, 'isTTY');
      }
    }
  });
});
