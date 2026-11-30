import type { ReviewResult } from '../review/reviewEngine.js';
import { createReportSummary, getRuleRemediation } from './reportMetadata.js';

const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  cyan: '\u001b[36m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
};

type TerminalReportOptions = {
  /** Override automatic terminal color detection, primarily for tests. */
  color?: boolean;
  /** Override the output width, primarily for tests. */
  width?: number;
};

function shouldUseColor(): boolean {
  return (
    Boolean(process.stdout.isTTY) &&
    !('NO_COLOR' in process.env) &&
    process.env.FORCE_COLOR !== '0'
  );
}

function paint(text: string, color: string, enabled: boolean): string {
  return enabled ? `${color}${text}${ANSI.reset}` : text;
}

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'high':
      return ANSI.red;
    case 'medium':
      return ANSI.yellow;
    default:
      return ANSI.cyan;
  }
}

/**
 * Prevent terminal control characters in paths and source evidence
 * from being interpreted by the user's terminal.
 */
function sanitizeTerminalText(value: string): string {
  const normalized = value
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll('\t', '\\t');

  let sanitized = '';

  for (const character of normalized) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isControlCharacter =
      (codePoint >= 0 && codePoint <= 0x08) ||
      codePoint === 0x0b ||
      codePoint === 0x0c ||
      (codePoint >= 0x0e && codePoint <= 0x1f) ||
      (codePoint >= 0x7f && codePoint <= 0x9f);

    sanitized += isControlCharacter
      ? `\\x${codePoint.toString(16).padStart(2, '0').toUpperCase()}`
      : character;
  }

  return sanitized;
}

/**
 * Wrap text without dropping characters.
 *
 * Existing line breaks are preserved, and long unbroken values such
 * as file paths are split when necessary.
 */
function wrapText(text: string, width: number): string[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const lines: string[] = [];

  for (const sourceLine of text.split('\n')) {
    if (sourceLine.length === 0) {
      lines.push('');
      continue;
    }

    let offset = 0;

    while (offset < sourceLine.length) {
      const remaining = sourceLine.slice(offset);

      if (remaining.length <= safeWidth) {
        lines.push(remaining);
        break;
      }

      const lastSpace = remaining.lastIndexOf(' ', safeWidth - 1);
      const chunkLength = lastSpace > 0 ? lastSpace + 1 : safeWidth;

      lines.push(remaining.slice(0, chunkLength));
      offset += chunkLength;
    }
  }

  return lines.length > 0 ? lines : [''];
}

function appendWrapped(
  lines: string[],
  text: string,
  width: number,
  indent = '  ',
): void {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeIndent = indent.slice(0, Math.max(0, safeWidth - 1));
  const contentWidth = Math.max(1, safeWidth - safeIndent.length);
  const safeText = sanitizeTerminalText(text);

  for (const line of wrapText(safeText, contentWidth)) {
    lines.push(`${safeIndent}${line}`);
  }
}

/**
 * Wrap and sanitize text before applying ANSI styling.
 * This prevents the sanitizer from escaping ANSI control sequences.
 */
function appendPaintedWrapped(
  lines: string[],
  text: string,
  width: number,
  textColor: string,
  colorEnabled: boolean,
  indent = '  ',
): void {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeIndent = indent.slice(0, Math.max(0, safeWidth - 1));
  const contentWidth = Math.max(1, safeWidth - safeIndent.length);
  const safeText = sanitizeTerminalText(text);

  for (const line of wrapText(safeText, contentWidth)) {
    lines.push(`${safeIndent}${paint(line, textColor, colorEnabled)}`);
  }
}

function appendHeading(
  lines: string[],
  text: string,
  width: number,
  color: boolean,
): void {
  for (const line of wrapText(text, width)) {
    lines.push(paint(line, `${ANSI.bold}${ANSI.cyan}`, color));
  }
}

function appendSection(
  lines: string[],
  label: string,
  value: string,
  width: number,
  color: boolean,
): void {
  appendHeading(lines, `${label}:`, width, color);
  appendWrapped(lines, value, width);
}

/**
 * Render evidence as indented code.
 *
 * Wrapped continuation rows use ">" as a visual marker.
 * Removing the row prefixes reconstructs the original source lines.
 */
function appendCodeEvidence(
  lines: string[],
  evidence: string,
  width: number,
): void {
  const safeWidth = Math.max(1, Math.floor(width));
  const sourceLines = sanitizeTerminalText(evidence).split('\n');

  for (const sourceLine of sourceLines) {
    if (sourceLine.length === 0) {
      lines.push('    '.slice(0, safeWidth));
      continue;
    }

    let offset = 0;
    let continuation = false;

    while (offset < sourceLine.length) {
      const indent = continuation ? '    > ' : '    ';
      const prefix = indent.slice(0, Math.max(0, safeWidth - 1));
      const contentWidth = Math.max(1, safeWidth - prefix.length);
      const chunk = sourceLine.slice(offset, offset + contentWidth);

      lines.push(`${prefix}${chunk}`);
      offset += chunk.length;
      continuation = true;
    }
  }
}

export function generateTerminalReport(
  result: ReviewResult,
  options: TerminalReportOptions = {},
): string {
  const color = options.color ?? shouldUseColor();
  const width = Math.max(
    1,
    Math.floor(options.width ?? process.stdout.columns ?? 80),
  );
  const divider = '─'.repeat(Math.min(width, 80));
  const summary = createReportSummary(result);

  const lines: string[] = [];

  appendHeading(lines, 'SUDESHI CODE REVIEW', width, color);

  lines.push(paint(divider, ANSI.dim, color), '');

  appendWrapped(
    lines,
    `Review complete in ${(result.durationMs / 1000).toFixed(2)}s`,
    width,
  );

  appendHeading(lines, 'SUMMARY', width, color);

  appendWrapped(lines, `Files scanned: ${summary.filesScanned}`, width);
  appendWrapped(lines, `Total findings: ${summary.totalFindings}`, width);

  lines.push('');
  appendHeading(lines, 'SEVERITY COUNTS', width, color);

  appendWrapped(lines, `High: ${summary.severityCounts.high}`, width);
  appendWrapped(lines, `Medium: ${summary.severityCounts.medium}`, width);
  appendWrapped(lines, `Low: ${summary.severityCounts.low}`, width);

  lines.push('');
  appendHeading(lines, 'FINDINGS BY RULE', width, color);

  if (summary.ruleCounts.length === 0) {
    appendWrapped(lines, 'None', width);
  } else {
    for (const { rule, count } of summary.ruleCounts) {
      appendWrapped(lines, `${rule}: ${count}`, width);
    }
  }

  if (result.findings.length === 0) {
    lines.push('', paint(divider, ANSI.dim, color), '');

    appendWrapped(
      lines,
      'No supported patterns were detected by the current rules.',
      width,
    );

    appendWrapped(
      lines,
      'This is not a comprehensive security assessment and does not establish that the repository is secure.',
      width,
    );

    return lines.join('\n');
  }

  lines.push('', paint(divider, ANSI.dim, color), '');

  appendHeading(lines, 'FINDINGS', width, color);

  result.findings.forEach((finding, index) => {
    const remediation =
      getRuleRemediation(finding.rule) ??
      'No rule-specific remediation guidance is available for this rule.';

    lines.push('');
    appendHeading(lines, `FINDING ${index + 1}`, width, color);
    appendHeading(
      lines,
      'DETERMINISTIC FINDING (RULE-ENGINE RESULT)',
      width,
      color,
    );

    appendWrapped(
      lines,
      'The following result comes from the deterministic rule engine.',
      width,
    );

    appendHeading(lines, 'Severity:', width, color);

    appendPaintedWrapped(
      lines,
      finding.severity.toUpperCase(),
      width,
      `${ANSI.bold}${getSeverityColor(finding.severity)}`,
      color,
    );

    appendSection(lines, 'Rule', finding.rule, width, color);

    appendSection(
      lines,
      'Location',
      `${finding.file}:${finding.line}`,
      width,
      color,
    );

    appendSection(lines, 'Explanation', finding.message, width, color);

    appendSection(
      lines,
      'Confidence',
      `${Math.round(finding.confidence * 100)}%`,
      width,
      color,
    );

    if (finding.evidence !== undefined) {
      appendHeading(lines, 'Evidence:', width, color);
      appendCodeEvidence(lines, finding.evidence, width);
    }

    appendSection(lines, 'Recommended remediation', remediation, width, color);

    if (finding.aiReview) {
      const assessment = finding.aiReview.valid
        ? 'AI considers this a valid finding'
        : 'AI considers this a possible false positive';

      lines.push('');
      appendHeading(lines, 'AI ASSESSMENT (ADVISORY)', width, color);

      appendSection(lines, 'Assessment', assessment, width, color);

      appendSection(
        lines,
        'AI confidence',
        `${Math.round(finding.aiReview.confidence * 100)}%`,
        width,
        color,
      );

      appendSection(lines, 'Reason', finding.aiReview.reason, width, color);

      appendSection(
        lines,
        'AI recommendation',
        finding.aiReview.recommendation,
        width,
        color,
      );

      appendSection(
        lines,
        'Limitations',
        'This AI assessment is advisory only. It does not prove that a finding is exploitable or a false positive. Verify it against the source code and application context.',
        width,
        color,
      );
    } else if (finding.requiresAIReview) {
      lines.push('');
      appendHeading(lines, 'AI ASSESSMENT (ADVISORY)', width, color);
      appendSection(lines, 'Status', 'Not performed', width, color);
      appendWrapped(
        lines,
        'No AI assessment is available for this finding. The deterministic rule-engine result remains unchanged; review it using the evidence and remediation guidance above.',
        width,
      );
    }
  });

  lines.push('', paint(divider, ANSI.dim, color));

  return lines.join('\n');
}
