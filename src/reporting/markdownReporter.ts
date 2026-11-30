import { extname } from 'node:path';
import type { ReviewResult } from '../review/reviewEngine.js';
import { createReportSummary, getRuleRemediation } from './reportMetadata.js';

const EVIDENCE_LANGUAGES: Record<string, string> = {
  '.tsx': 'tsx',
  '.ts': 'ts',
  '.jsx': 'jsx',
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.json': 'json',
  '.html': 'html',
  '.css': 'css',
  '.scss': 'scss',
};

function getEvidenceLanguage(file: string): string {
  return EVIDENCE_LANGUAGES[extname(file).toLowerCase()] ?? 'text';
}

function getCodeFence(evidence: string): string {
  const backtickRuns = evidence.match(/`+/g) ?? [];
  const longestRun = backtickRuns.reduce(
    (longest, run) => Math.max(longest, run.length),
    0,
  );

  return '`'.repeat(Math.max(3, longestRun + 1));
}

function formatEvidence(evidence: string, file: string): string {
  const fence = getCodeFence(evidence);
  const language = getEvidenceLanguage(file);

  return `${fence}${language}\n${evidence}\n${fence}`;
}

export function generateMarkdownReport(result: ReviewResult): string {
  const summary = createReportSummary(result);

  const summaryLines = [
    '## Summary',
    '',
    `- Files scanned: ${summary.filesScanned}`,
    `- Total findings: ${summary.totalFindings}`,
    `- High severity: ${summary.severityCounts.high}`,
    `- Medium severity: ${summary.severityCounts.medium}`,
    `- Low severity: ${summary.severityCounts.low}`,
    '',
    '### Findings by rule',
    ...(summary.ruleCounts.length > 0
      ? summary.ruleCounts.map(({ rule, count }) => `- \`${rule}\`: ${count}`)
      : ['- None']),
  ];

  const findings = result.findings.map((finding) => {
    const remediation = getRuleRemediation(finding.rule);

    const sections = [
      `### ${finding.severity.toUpperCase()} · ${finding.rule}`,
      '**Source:** Deterministic rule-engine finding',
      `**Location:** \`${finding.file}:${finding.line}\``,
      `**Explanation:**\n\n${finding.message}`,
      `**Rule confidence:** ${Math.round(finding.confidence * 100)}%`,
    ];

    if (finding.evidence) {
      sections.push(
        `**Evidence:**\n\n${formatEvidence(finding.evidence, finding.file)}`,
      );
    }

    sections.push(
      `**Recommended remediation:**\n\n${
        remediation ??
        'No rule-specific remediation guidance is available for this rule.'
      }`,
    );

    if (finding.aiReview) {
      sections.push(
        [
          '#### AI Assessment (Advisory)',
          `- **Assessment:** ${
            finding.aiReview.valid
              ? 'AI considers this a valid finding'
              : 'AI considers this a possible false positive'
          }`,
          `- **AI confidence:** ${Math.round(finding.aiReview.confidence * 100)}%`,
          `- **Reason:** ${finding.aiReview.reason}`,
          `- **Recommendation:** ${finding.aiReview.recommendation}`,
          '- **Limitations:** This AI assessment is advisory only. It does not prove that a finding is exploitable or a false positive. Verify it against the source code and application context.',
        ].join('\n'),
      );
    } else if (finding.requiresAIReview) {
      sections.push(
        [
          '#### AI Assessment (Advisory)',
          '- **Status:** Not performed',
          '- No AI assessment is available for this finding. The deterministic rule-engine result remains unchanged; review it using the evidence and remediation guidance above.',
        ].join('\n'),
      );
    }

    return sections.join('\n\n');
  });

  const findingsSection =
    findings.length > 0
      ? findings.join('\n\n')
      : [
          'No supported patterns were detected by the current rules.',
          '',
          'This is not a comprehensive security assessment and does not establish that the repository is secure.',
        ].join('\n');

  return [
    '# Sudeshi Code Review',
    '',
    ...summaryLines,
    '',
    '## Findings',
    '',
    findingsSection,
  ].join('\n');
}
