import { describe, expect, it } from 'vitest';
import type { Finding } from '../analyzer/finding.js';

function createMarkdownFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'finding-1',
    category: 'security',
    severity: 'high',
    confidence: 1,
    file: 'src/example.ts',
    line: 10,
    rule: 'dangerous-html',
    message: 'Potentially dangerous HTML',
    requiresAIReview: false,
    ...overrides,
  };
}

describe('markdownReporter', () => {
  it('includes finding details in the Markdown report', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 2,
      durationMs: 125,
      findings: [
        {
          id: 'hardcoded-secret',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/config.ts',
          line: 12,
          rule: 'hardcoded-secret',
          message: 'A hardcoded secret was detected.',
          evidence: 'apiKey = "example"',
          requiresAIReview: false,
        },
      ],
    });

    expect(report).toContain('**Source:** Deterministic rule-engine finding');
    expect(report).not.toContain('AI Assessment (Advisory)');

    expect(report).toContain('src/config.ts:12');
    expect(report).toContain('HIGH');
    expect(report).toContain('A hardcoded secret was detected.');
    expect(report).toContain('not proof that the value is a live credential');
    expect(report).toContain('approved secret store');
    expect(report).toContain('Rotate it if it was committed');
  });

  it('includes AI review assessments in the Markdown report', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/Comment.tsx',
          line: 6,
          rule: 'dangerous-html',
          message: 'dangerouslySetInnerHTML is used',
          evidence: 'dangerouslySetInnerHTML',
          requiresAIReview: true,
          aiReview: {
            valid: false,
            severity: 'low',
            confidence: 0.95,
            reason: 'The HTML is sanitized before rendering.',
            recommendation: 'Verify sanitization is consistently applied.',
          },
        },
      ],
    });

    expect(report).toContain('AI Assessment (Advisory)');
    expect(report).toContain('AI considers this a possible false positive');
    expect(report).toContain('**AI confidence:** 95%');
    expect(report).toContain('The HTML is sanitized before rendering.');
    expect(report).toContain('Verify sanitization is consistently applied.');
    expect(report).toContain(
      'does not prove that a finding is exploitable or a false positive',
    );
  });

  it('labels an AI-supported finding as an advisory assessment', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          aiReview: {
            valid: true,
            confidence: 0.75,
            reason: 'The source supports the rule-engine finding.',
            recommendation: 'Review the identified rendering path.',
          },
        }),
      ],
    });

    expect(report).toContain('AI considers this a valid finding');
    expect(report).toContain('**AI confidence:** 75%');
    expect(report).toContain('The source supports the rule-engine finding.');
    expect(report).toContain('Review the identified rendering path.');
  });

  it('frames an AI rejection as a possible false positive', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/Comment.tsx',
          line: 6,
          rule: 'dangerous-html',
          message: 'dangerouslySetInnerHTML is used',
          requiresAIReview: true,
          aiReview: {
            valid: false,
            confidence: 0.95,
            reason: 'The HTML is sanitized before rendering.',
            recommendation: 'No action required if sanitization is verified.',
          },
        },
      ],
    });

    expect(report).toContain('possible false positive');
  });

  it('shows when a requested AI assessment was not performed', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          severity: 'high',
          confidence: 0.9,
          rule: 'dangerous-html',
          message: 'Potentially dangerous HTML was detected.',
          requiresAIReview: true,
        }),
      ],
    });

    expect(report).toContain('Deterministic rule-engine finding');
    expect(report).toContain('**Status:** Not performed');

    const normalizedReport = report.replace(/\s+/g, ' ');

    expect(normalizedReport).toContain(
      'The deterministic rule-engine result remains unchanged',
    );
    expect(report).toContain('### HIGH · dangerous-html');
    expect(report).toContain('**Rule confidence:** 90%');
    expect(report).toContain('Potentially dangerous HTML was detected.');
    expect(report).not.toContain('**AI confidence:**');
  });

  it('includes a summary of scanned files and total findings', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 5,
      durationMs: 150,
      findings: [
        {
          id: 'hardcoded-secret',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/config.ts',
          line: 12,
          rule: 'hardcoded-secret',
          message: 'A hardcoded secret was detected.',
          requiresAIReview: false,
        },
      ],
    });

    expect(report).toContain('## Summary');
    expect(report).toContain('Files scanned: 5');
    expect(report).toContain('Total findings: 1');
  });
  it('includes finding counts grouped by severity', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 3,
      durationMs: 100,
      findings: [
        {
          id: 'secret-1',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/config.ts',
          line: 12,
          rule: 'hardcoded-secret',
          message: 'A hardcoded secret was detected.',
          requiresAIReview: false,
        },
        {
          id: 'html-1',
          category: 'security',
          severity: 'medium',
          confidence: 0.9,
          file: 'src/Comment.tsx',
          line: 6,
          rule: 'dangerous-html',
          message: 'Potentially unsafe HTML rendering.',
          requiresAIReview: false,
        },
        {
          id: 'html-2',
          category: 'security',
          severity: 'low',
          confidence: 0.7,
          file: 'src/Widget.tsx',
          line: 9,
          rule: 'dangerous-html',
          message: 'Review HTML rendering.',
          requiresAIReview: false,
        },
        {
          id: 'secret-2',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/env.ts',
          line: 3,
          rule: 'hardcoded-secret',
          message: 'Another hardcoded secret was detected.',
          requiresAIReview: false,
        },
      ],
    });

    expect(report).toContain('High severity: 2');
    expect(report).toContain('Medium severity: 1');
    expect(report).toContain('Low severity: 1');
  });
  it('reports when no findings are detected', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 5,
      durationMs: 80,
      findings: [],
    });

    expect(report).toContain('Files scanned: 5');
    expect(report).toContain('Total findings: 0');
    expect(report).toContain(
      'No supported patterns were detected by the current rules.',
    );

    expect(report).toContain(
      'This is not a comprehensive security assessment and does not establish that the repository is secure.',
    );

    expect(report).toContain('### Findings by rule');
    expect(report).toContain('- None');
  });
  it('includes evidence for a finding when available', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/components/UnsafePreview.tsx',
          line: 7,
          rule: 'dangerous-html',
          message: 'dangerouslySetInnerHTML is used',
          evidence: 'dangerouslySetInnerHTML={{ __html: htmlFromUser }}',
          requiresAIReview: true,
        },
      ],
    });

    expect(report).toContain('**Evidence:**');
    expect(report).toContain(
      'dangerouslySetInnerHTML={{ __html: htmlFromUser }}',
    );
  });
  it('includes finding confidence in the Markdown report', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 0.85,
          file: 'src/components/UnsafePreview.tsx',
          line: 7,
          rule: 'dangerous-html',
          message: 'Potentially unsafe HTML rendering.',
          requiresAIReview: true,
        },
      ],
    });

    expect(report).toContain('**Rule confidence:** 85%');
  });
  it('formats finding details without accidental indentation or punctuation', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 0.85,
          file: 'src/UnsafePreview.tsx',
          line: 7,
          rule: 'dangerous-html',
          message: 'Potentially unsafe HTML rendering.',
          evidence: 'dangerouslySetInnerHTML={{ __html: html }}',
          requiresAIReview: true,
        },
      ],
    });

    expect(report).toContain(
      '### HIGH · dangerous-html\n\n**Source:** Deterministic rule-engine finding\n\n**Location:** `src/UnsafePreview.tsx:7`\n\n**Explanation:**\n\nPotentially unsafe HTML rendering.',
    );
    expect(report).not.toContain('rendering.;');
    expect(report).toContain('**Rule confidence:** 85%');
    expect(report).toContain(
      '```tsx\ndangerouslySetInnerHTML={{ __html: html }}\n```',
    );
  });
  it('labels finding confidence as rule confidence in the Markdown report', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 0.85,
          file: 'src/components/UnsafePreview.tsx',
          line: 7,
          rule: 'dangerous-html',
          message: 'Potentially unsafe HTML rendering.',
          requiresAIReview: true,
        },
      ],
    });

    expect(report).toContain('**Rule confidence:** 85%');
    expect(report).not.toContain('**Confidence:** 85%');
  });
  it('includes AI review confidence in the Markdown report', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        {
          id: 'dangerous-html',
          category: 'security',
          severity: 'high',
          confidence: 1,
          file: 'src/Comment.tsx',
          line: 6,
          rule: 'dangerous-html',
          message: 'Potentially unsafe HTML rendering.',
          evidence: 'dangerouslySetInnerHTML',
          requiresAIReview: true,
          aiReview: {
            valid: false,
            severity: 'low',
            confidence: 0.95,
            reason: 'The HTML is sanitized before rendering.',
            recommendation: 'Verify sanitization is consistently applied.',
          },
        },
      ],
    });

    expect(report).toContain('**Rule confidence:** 100%');
    expect(report).toContain('**AI confidence:** 95%');
    expect(report).toContain('The HTML is sanitized before rendering.');
    expect(report).toContain('Verify sanitization is consistently applied.');
  });

  it('includes finding counts grouped by rule', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 5,
      durationMs: 100,
      findings: [
        createMarkdownFinding({ rule: 'dangerous-html' }),
        createMarkdownFinding({ rule: 'dangerous-html' }),
        createMarkdownFinding({ rule: 'hardcoded-secret' }),
        createMarkdownFinding({ rule: 'unsafe-link' }),
      ],
    });

    expect(report).toContain('### Findings by rule');
    expect(report).toContain('- `dangerous-html`: 2');
    expect(report).toContain('- `hardcoded-secret`: 1');
    expect(report).toContain('- `unsafe-link`: 1');
  });

  it('keeps multiple findings clearly separated', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 3,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          rule: 'dangerous-html',
          file: 'src/Preview.tsx',
          line: 10,
        }),
        createMarkdownFinding({
          rule: 'unsafe-link',
          file: 'src/Link.tsx',
          line: 25,
        }),
      ],
    });

    expect(report).toContain('### HIGH · dangerous-html');
    expect(report).toContain('### HIGH · unsafe-link');
    expect(report).toContain('src/Preview.tsx:10');
    expect(report).toContain('src/Link.tsx:25');
    expect(report).toContain('React text');
    expect(report).toContain('Reject javascript:');
  });

  it('preserves complete long evidence in a code block', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const evidence = `const payload = "${'x'.repeat(1000)}";`;

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          file: 'src/example.ts',
          evidence,
        }),
      ],
    });

    expect(report).toContain(`\`\`\`ts\n${evidence}\n\`\`\``);
  });

  it('uses a safe code fence when evidence contains backticks', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const evidence = 'const marker = "```";';

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          file: 'src/example.ts',
          evidence,
        }),
      ],
    });

    expect(report).toContain(`\`\`\`\`ts\n${evidence}\n\`\`\`\``);
  });

  it.each([
    ['src/example.ts', 'ts'],
    ['src/example.tsx', 'tsx'],
    ['src/example.js', 'js'],
    ['src/example.jsx', 'jsx'],
    ['src/example.unknown', 'text'],
  ])('uses the correct evidence language for %s', async (file, language) => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          file,
          evidence: 'const example = true;',
        }),
      ],
    });

    expect(report).toContain(`\`\`\`${language}`);
  });

  it('provides safe fallback remediation for unknown rules', async () => {
    const { generateMarkdownReport } = await import('./markdownReporter.js');

    const report = generateMarkdownReport({
      filesScanned: 1,
      durationMs: 100,
      findings: [
        createMarkdownFinding({
          rule: 'custom-rule',
        }),
      ],
    });

    expect(report).toContain('custom-rule');
    expect(report).toContain(
      'No rule-specific remediation guidance is available for this rule.',
    );
  });
});
