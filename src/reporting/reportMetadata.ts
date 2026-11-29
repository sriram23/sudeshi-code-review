import type { ReviewResult } from '../review/reviewEngine.js';

export type ReportSummary = {
  filesScanned: number;
  totalFindings: number;
  severityCounts: {
    high: number;
    medium: number;
    low: number;
  };
  ruleCounts: Array<{
    rule: string;
    count: number;
  }>;
};

const RULE_REMEDIATION: Record<string, string> = {
  'dangerous-html':
    'Prefer rendering untrusted content as React text. If HTML insertion is necessary, sanitize it with a maintained HTML sanitizer and a restrictive allowlist before passing it to dangerouslySetInnerHTML.',

  'hardcoded-secret':
    'This rule uses secret-like identifier names and static non-empty string literals; a match is not proof that the value is a live credential. Verify the value. If it is a credential, move it to an approved secret store and inject it at runtime. Rotate it if it was committed or otherwise exposed.',

  'unsafe-link':
    'Reject javascript: URLs. Parse and normalize the URL, then allow only explicitly approved schemes (typically https: and, where required, http:). Do not rely solely on a string-prefix check.',
};

export function createReportSummary(
  result: Pick<ReviewResult, 'findings' | 'filesScanned'>,
): ReportSummary {
  const severityCounts = {
    high: 0,
    medium: 0,
    low: 0,
  };

  const ruleCounts = new Map<string, number>();

  for (const finding of result.findings) {
    severityCounts[finding.severity] += 1;

    ruleCounts.set(finding.rule, (ruleCounts.get(finding.rule) ?? 0) + 1);
  }

  const sortedRuleCounts = Array.from(ruleCounts, ([rule, count]) => ({
    rule,
    count,
  })).sort((a, b) => (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0));

  return {
    filesScanned: result.filesScanned,
    totalFindings: result.findings.length,
    severityCounts,
    ruleCounts: sortedRuleCounts,
  };
}

export function getRuleRemediation(rule: string): string | undefined {
  return Object.hasOwn(RULE_REMEDIATION, rule)
    ? RULE_REMEDIATION[rule]
    : undefined;
}
