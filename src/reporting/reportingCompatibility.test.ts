import type { Finding } from '../analyzer/finding.js';
import type { ReviewResult } from '../review/reviewEngine.js';
import { describe, expect, it } from 'vitest';
import { generateJsonReport } from './jsonReporter.js';
import { generateMarkdownReport } from './markdownReporter.js';
import { generateTerminalReport } from './terminalReporter.js';

function createCompatibilityResult(): ReviewResult {
  const findings: Finding[] = [
    {
      id: 'finding-dangerous-html',
      category: 'security',
      severity: 'high',
      confidence: 1,
      file: 'src/App.tsx',
      line: 12,
      rule: 'dangerous-html',
      message: 'Potentially dangerous HTML',
      evidence: 'dangerouslySetInnerHTML={{ __html: content }}',
      requiresAIReview: false,
    },
    {
      id: 'finding-unsafe-link',
      category: 'security',
      severity: 'medium',
      confidence: 0.95,
      file: 'src/Link.tsx',
      line: 24,
      rule: 'unsafe-link',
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
    },
  ];

  return {
    findings,
    filesScanned: 5,
    durationMs: 125,
  };
}

describe('reporting compatibility', () => {
  it('does not mutate a multi-finding result across any reporter', () => {
    const result = createCompatibilityResult();
    const original = structuredClone(result);

    const jsonReport = generateJsonReport(result);

    expect(JSON.parse(jsonReport)).toEqual(original);
    expect(result).toEqual(original);

    const markdownReport = generateMarkdownReport(result);

    expect(markdownReport).toContain('# Sudeshi Code Review');
    expect(markdownReport).toContain('dangerous-html');
    expect(markdownReport).toContain('unsafe-link');
    expect(result).toEqual(original);

    const terminalReport = generateTerminalReport(result, {
      color: false,
      width: 48,
    });

    expect(terminalReport).toContain('SUDESHI CODE REVIEW');
    expect(terminalReport).toContain('[HIGH] dangerous-html');
    expect(terminalReport).toContain('[MEDIUM] unsafe-link');
    expect(result).toEqual(original);
  });

  it('does not mutate an empty result across any reporter', () => {
    const result: ReviewResult = {
      findings: [],
      filesScanned: 3,
      durationMs: 12,
    };

    const original = structuredClone(result);

    const jsonReport = generateJsonReport(result);
    expect(JSON.parse(jsonReport)).toEqual(original);
    expect(result).toEqual(original);

    const markdownReport = generateMarkdownReport(result);
    expect(markdownReport).toContain(
      'No supported patterns were detected by the current rules.',
    );
    expect(result).toEqual(original);

    const terminalReport = generateTerminalReport(result, {
      color: false,
    });
    expect(terminalReport).toContain(
      'No supported patterns were detected by the current rules.',
    );
    expect(result).toEqual(original);
  });
});
