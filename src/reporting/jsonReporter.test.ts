import type { Finding } from '../analyzer/finding.js';
import type { ReviewResult } from '../review/reviewEngine.js';
import { describe, expect, it } from 'vitest';
import { generateJsonReport } from './jsonReporter.js';

function createFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'finding-1',
    category: 'security',
    severity: 'high',
    confidence: 1,
    file: 'src/App.tsx',
    line: 12,
    rule: 'dangerous-html',
    message: 'Potentially dangerous HTML',
    evidence: 'dangerouslySetInnerHTML={{ __html: content }}',
    requiresAIReview: false,
    ...overrides,
  };
}

describe('generateJsonReport', () => {
  it('serializes an empty review result with the existing structure', () => {
    const result: ReviewResult = {
      findings: [],
      filesScanned: 3,
      durationMs: 12,
    };

    const report = generateJsonReport(result);
    const parsed = JSON.parse(report) as Record<string, unknown>;

    expect(parsed).toEqual(result);
    expect(Object.keys(parsed).sort()).toEqual(
      ['findings', 'filesScanned', 'durationMs'].sort(),
    );
    expect(report).toContain('\n  ');
  });

  it('preserves all finding fields without adding reporting-only metadata', () => {
    const result: ReviewResult = {
      findings: [
        createFinding({
          id: 'finding-dangerous-html',
          severity: 'high',
          rule: 'dangerous-html',
          file: 'src/App.tsx',
          line: 12,
        }),
        createFinding({
          id: 'finding-unsafe-link',
          severity: 'medium',
          confidence: 0.95,
          rule: 'unsafe-link',
          file: 'src/Link.tsx',
          line: 24,
          message: 'A javascript: URL was detected.',
          evidence: 'href="javascript:alert(1)"',
          requiresAIReview: true,
          aiReview: {
            valid: true,
            severity: 'medium',
            confidence: 0.9,
            reason: 'The URL uses a javascript scheme.',
            recommendation: 'Use an explicitly approved URL scheme.',
          },
        }),
      ],
      filesScanned: 5,
      durationMs: 125,
    };

    const report = generateJsonReport(result);
    const parsed = JSON.parse(report) as {
      findings: Array<Record<string, unknown>>;
      [key: string]: unknown;
    };

    expect(parsed).toEqual(result);

    // Preserve the existing top-level ReviewResult contract.
    expect(Object.keys(parsed).sort()).toEqual(
      ['findings', 'filesScanned', 'durationMs'].sort(),
    );

    // Preserve the existing Finding contract, including optional AI review.
    expect(Object.keys(parsed.findings[0] ?? {}).sort()).toEqual(
      [
        'id',
        'category',
        'severity',
        'confidence',
        'file',
        'line',
        'rule',
        'message',
        'evidence',
        'requiresAIReview',
      ].sort(),
    );

    expect(Object.keys(parsed.findings[1] ?? {}).sort()).toEqual(
      [
        'id',
        'category',
        'severity',
        'confidence',
        'file',
        'line',
        'rule',
        'message',
        'evidence',
        'requiresAIReview',
        'aiReview',
      ].sort(),
    );

    expect(parsed.findings).toHaveLength(2);
    expect(parsed.findings[0]?.rule).toBe('dangerous-html');
    expect(parsed.findings[1]?.rule).toBe('unsafe-link');
    expect(parsed.findings[1]?.aiReview).toEqual({
      valid: true,
      severity: 'medium',
      confidence: 0.9,
      reason: 'The URL uses a javascript scheme.',
      recommendation: 'Use an explicitly approved URL scheme.',
    });

    // Derived reporting metadata must never become part of JSON.
    expect(parsed).not.toHaveProperty('severityCounts');
    expect(parsed).not.toHaveProperty('ruleCounts');
    expect(parsed).not.toHaveProperty('remediation');

    for (const finding of parsed.findings) {
      expect(finding).not.toHaveProperty('remediation');
    }
  });
});
