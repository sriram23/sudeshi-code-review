import type { Finding } from '../analyzer/finding.js';
import { describe, expect, it } from 'vitest';
import { createReportSummary, getRuleRemediation } from './reportMetadata.js';

function createFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'finding-1',
    category: 'security',
    severity: 'low',
    confidence: 1,
    file: 'src/example.ts',
    line: 1,
    rule: 'dangerous-html',
    message: 'Example finding',
    requiresAIReview: false,
    ...overrides,
  };
}

describe('createReportSummary', () => {
  it('returns zero counts when there are no findings', () => {
    const summary = createReportSummary({
      filesScanned: 5,
      findings: [],
    });

    expect(summary).toEqual({
      filesScanned: 5,
      totalFindings: 0,
      severityCounts: {
        high: 0,
        medium: 0,
        low: 0,
      },
      ruleCounts: [],
    });
  });

  it('aggregates severity and rule counts correctly', () => {
    const summary = createReportSummary({
      filesScanned: 10,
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
        createFinding({
          severity: 'medium',
          rule: 'custom-rule',
        }),
      ],
    });

    expect(summary.filesScanned).toBe(10);
    expect(summary.totalFindings).toBe(5);

    expect(summary.severityCounts).toEqual({
      high: 2,
      medium: 2,
      low: 1,
    });

    expect(summary.ruleCounts).toEqual([
      { rule: 'custom-rule', count: 1 },
      { rule: 'dangerous-html', count: 2 },
      { rule: 'hardcoded-secret', count: 1 },
      { rule: 'unsafe-link', count: 1 },
    ]);
  });

  it('returns rule counts in deterministic order', () => {
    const findings = [
      createFinding({ rule: 'unsafe-link' }),
      createFinding({ rule: 'dangerous-html' }),
      createFinding({ rule: 'hardcoded-secret' }),
    ];

    const firstSummary = createReportSummary({
      filesScanned: 3,
      findings,
    });

    const secondSummary = createReportSummary({
      filesScanned: 3,
      findings: [...findings].reverse(),
    });

    expect(firstSummary.ruleCounts).toEqual(secondSummary.ruleCounts);
  });

  it('counts unknown rule IDs without failing', () => {
    const summary = createReportSummary({
      filesScanned: 1,
      findings: [
        createFinding({
          rule: 'unknown-rule',
          severity: 'medium',
        }),
      ],
    });

    expect(summary.ruleCounts).toEqual([{ rule: 'unknown-rule', count: 1 }]);
  });
});

describe('getRuleRemediation', () => {
  it('provides remediation guidance for dangerous-html', () => {
    const remediation = getRuleRemediation('dangerous-html');

    expect(remediation).toContain('React text');
    expect(remediation).toContain('sanitize');
    expect(remediation).toContain('allowlist');
  });

  it('provides remediation guidance for hardcoded-secret', () => {
    const remediation = getRuleRemediation('hardcoded-secret');

    expect(remediation).toContain('not proof');
    expect(remediation).toContain('secret store');
    expect(remediation).toContain('Rotate');
  });

  it('provides remediation guidance for unsafe-link', () => {
    const remediation = getRuleRemediation('unsafe-link');

    expect(remediation).toContain('javascript:');
    expect(remediation).toContain('approved schemes');
    expect(remediation).toContain('string-prefix');
  });

  it('returns undefined for unknown rule IDs', () => {
    expect(getRuleRemediation('unknown-rule')).toBeUndefined();
    expect(getRuleRemediation('')).toBeUndefined();
  });

  it('does not return inherited object properties as remediation', () => {
    expect(getRuleRemediation('constructor')).toBeUndefined();
    expect(getRuleRemediation('toString')).toBeUndefined();
    expect(getRuleRemediation('__proto__')).toBeUndefined();
  });
});
