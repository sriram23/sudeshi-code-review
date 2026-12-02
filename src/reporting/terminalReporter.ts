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
  /** Whether a review engine was configured for this CLI run. */
  aiReviewConfigured?: boolean;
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
      return ANSI.dim;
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

function sanitizeTerminalSingleLine(value: string): string {
  return sanitizeTerminalText(value).replaceAll('\n', '\\x0A');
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

      const boundary = findWrapBoundary(remaining, safeWidth);
      lines.push(remaining.slice(0, boundary).trimEnd());
      offset += remaining.slice(0, boundary).length;
      while (sourceLine[offset] === ' ') offset += 1;
    }
  }

  return lines.length > 0 ? lines : [''];
}

function findWrapBoundary(text: string, width: number): number {
  const limit = Math.min(text.length, width);
  let boundary = -1;
  for (let i = 0; i < limit; i += 1) {
    if (/\s/.test(text[i] ?? '')) boundary = i + 1;
  }
  if (boundary > 0) return boundary;

  // Keep ordinary hyphenated words intact; use natural separators only for
  // an otherwise unbreakable token (for example, a long file path).
  for (let i = limit - 1; i > 0; i -= 1) {
    if (text[i] === '\\' && /^\\x[\da-f]{2}/i.test(text.slice(i))) {
      continue;
    }
    if (/[\\/._-]/.test(text[i] ?? '')) return i + 1;
  }

  // Unbreakable tokens are split only as a last resort to keep within width.
  let safeBoundary = Math.min(width, text.length);
  for (const match of text.matchAll(/\\x[\da-f]{2}/gi)) {
    const escapeStart = match.index ?? 0;
    const escapeEnd = escapeStart + match[0].length;
    if (escapeStart < safeBoundary && safeBoundary < escapeEnd) {
      safeBoundary = escapeStart > 0 ? escapeStart : escapeEnd;
      break;
    }
  }
  return Math.max(1, safeBoundary);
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
    lines.push(paint(line, ANSI.bold, color));
  }
}

function appendSection(
  lines: string[],
  label: string,
  value: string,
  width: number,
): void {
  appendWrapped(lines, `${label}: ${value}`, width);
}

function appendFindingHeading(
  lines: string[],
  severity: string,
  rule: string,
  width: number,
  color: boolean,
): void {
  const severityLabel = `[${severity.toUpperCase()}] `;
  const safeRule = sanitizeTerminalSingleLine(rule);
  const wrapped = wrapText(`${severityLabel}${safeRule}`, width);

  wrapped.forEach((line, index) => {
    if (index === 0) {
      lines.push(
        `${paint(severityLabel, `${ANSI.bold}${getSeverityColor(severity)}`, color)}${paint(line.slice(severityLabel.length), ANSI.bold, color)}`,
      );
      return;
    }

    lines.push(paint(line, ANSI.bold, color));
  });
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
  const dividerWidth = Math.max(1, width - 1);
  const divider = '─'.repeat(dividerWidth);
  const summary = createReportSummary(result);

  const lines: string[] = [];

  const aiReviewConfigured = options.aiReviewConfigured ?? true;

  lines.push(paint('SUDESHI CODE REVIEW', `${ANSI.bold}${ANSI.cyan}`, color));

  lines.push(paint(divider, ANSI.dim, color), '');

  appendPaintedWrapped(
    lines,
    `✓ Scan complete · ${summary.filesScanned} ${summary.filesScanned === 1 ? 'file' : 'files'} · ${summary.totalFindings} ${summary.totalFindings === 1 ? 'finding' : 'findings'} · ${(result.durationMs / 1000).toFixed(2)}s`,
    width,
    ANSI.green,
    color,
  );

  appendHeading(lines, 'SUMMARY', width, color);

  if (!aiReviewConfigured) {
    appendWrapped(
      lines,
      'AI review was not configured; deterministic findings remain unchanged and have not been assessed by AI.',
      width,
    );
  }

  appendWrapped(
    lines,
    `Severity: ${summary.severityCounts.high} high · ${summary.severityCounts.medium} medium · ${summary.severityCounts.low} low`,
    width,
  );

  if (summary.ruleCounts.length === 0) {
    appendWrapped(lines, 'By rule: none', width);
  } else {
    appendWrapped(
      lines,
      `By rule: ${summary.ruleCounts.map(({ rule, count }) => `${sanitizeTerminalSingleLine(rule)} (${count})`).join(' · ')}`,
      width,
    );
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

  appendHeading(lines, `FINDINGS (${summary.totalFindings})`, width, color);

  result.findings.forEach((finding) => {
    const remediation =
      getRuleRemediation(finding.rule) ??
      'No rule-specific remediation guidance is available for this rule.';

    lines.push('');
    appendFindingHeading(lines, finding.severity, finding.rule, width, color);
    appendWrapped(
      lines,
      `${sanitizeTerminalSingleLine(finding.file)}:${finding.line}`,
      width,
      '  ',
    );

    appendSection(lines, 'Explanation', finding.message, width);

    appendSection(
      lines,
      'Rule confidence',
      `${Math.round(finding.confidence * 100)}%`,
      width,
    );

    if (finding.evidence !== undefined) {
      appendWrapped(lines, 'Evidence:', width);
      appendCodeEvidence(lines, finding.evidence, width);
    }

    appendSection(lines, 'Recommended action', remediation, width);

    if (finding.aiReview) {
      const assessment = finding.aiReview.valid
        ? 'AI considers this a valid finding'
        : 'AI considers this a possible false positive';

      lines.push('');
      appendHeading(lines, 'AI ASSESSMENT (ADVISORY)', width, color);

      appendSection(lines, 'Assessment', assessment, width);

      appendSection(
        lines,
        'AI confidence',
        `${Math.round(finding.aiReview.confidence * 100)}%`,
        width,
      );

      appendSection(lines, 'Reason', finding.aiReview.reason, width);

      appendSection(
        lines,
        'AI recommendation',
        finding.aiReview.recommendation,
        width,
      );

      appendSection(
        lines,
        'Limitations',
        'This AI assessment is advisory only. It does not prove that a finding is exploitable or a false positive. Verify it against the source code and application context.',
        width,
      );
    } else if (finding.requiresAIReview && aiReviewConfigured) {
      lines.push('');
      appendHeading(lines, 'AI ASSESSMENT (ADVISORY)', width, color);
      appendSection(lines, 'Status', 'Not performed', width);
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
