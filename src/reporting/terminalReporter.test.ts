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
    '\nRecommended remediation:',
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
    expect(report).toContain('Files scanned: 5');
    expect(report).toContain('Total findings: 0');
    expect(report).toContain('High: 0');
    expect(report).toContain('Medium: 0');
    expect(report).toContain('Low: 0');
    expect(report).toContain('FINDINGS BY RULE');
    expect(report).toContain('None');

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

    expect(report).toContain('Files scanned: 10');
    expect(report).toContain('Total findings: 4');
    expect(report).toContain('High: 2');
    expect(report).toContain('Medium: 1');
    expect(report).toContain('Low: 1');

    expect(report).toContain('dangerous-html: 2');
    expect(report).toContain('hardcoded-secret: 1');
    expect(report).toContain('unsafe-link: 1');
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

    expect(report).toContain('FINDING 1');

    expect(report).toContain('Severity:');
    expect(report).toContain('HIGH');

    expect(report).toContain('Rule:');
    expect(report).toContain('hardcoded-secret');

    expect(report).toContain('Location:');
    expect(report).toContain('src/example.ts:12');

    expect(report).toContain('Explanation:');
    expect(report).toContain(
      'A secret-like identifier has a static string value.',
    );

    expect(report).toContain('Confidence:');
    expect(report).toContain('100%');

    expect(report).toContain('Evidence:');
    expect(report).toContain("const apiKey = 'example';");

    expect(report).toContain('Recommended remediation:');
    expect(report).toContain('not proof that the value is a live credential');
    expect(report).toContain('approved secret store');
    expect(report).toContain('Rotate it if it was committed');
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

    expect(report).toContain('FINDING 1');
    expect(report).toContain('FINDING 2');

    expect(report).toContain('src/first.tsx:10');
    expect(report).toContain('src/second.tsx:20');

    expect(report).toContain('dangerous-html');
    expect(report).toContain('unsafe-link');
    expect(report).toContain('Recommended remediation:');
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

    const locationBlock =
      report.split('Location:\n')[1]?.split('\nExplanation:')[0] ?? '';

    expect(locationBlock.replace(/\s/g, '')).toContain(
      `${filePath}:42`.replace(/\s/g, ''),
    );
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

    expect(report).toContain(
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

    expect(report).toContain('Recommended remediation:');
    expect(report).toContain('not proof that the value is a live credential');
    expect(report).toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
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

    expect(report).toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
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

    expect(report).toContain('DETERMINISTIC FINDING (RULE-ENGINE RESULT)');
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

    // Verify that the severity label itself receives its expected styling.
    expect(report).toContain('\u001b[1m\u001b[31mHIGH\u001b[0m');

    expect(stripAnsi(report)).toContain('dangerous-html');
    expect(stripAnsi(report)).toContain('Recommended remediation:');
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
