# Sudeshi Code Review v1.3.0 — Security Engine Reliability

Sudeshi Code Review v1.3.0 focuses on targeted corrections to the existing deterministic rules, stronger regression coverage, and more useful reports. It does not add new detection rules or claim comprehensive security analysis.

## What's new

### Targeted rule corrections

- Fixed module-level declaration resolution for the narrowly scoped static JSON-LD exemption in `dangerous-html`.
- Improved whitespace normalization for statically identifiable `javascript:` link targets, with regression coverage for tabs, newlines, and other whitespace boundaries.

### Deterministic regression coverage

- Added a 34-fixture rule test lab covering `dangerous-html`, `hardcoded-secret`, and `unsafe-link`.
- Included mixed-rule combinations, expected findings by rule and source line, and safe controls.
- The fixture lab runs as part of the automated test suite without an AI API key, network access, or external services.
- This test lab is a deterministic regression suite. It is not an independent benchmark and does not provide measured false-positive or false-negative rates.

### More actionable reports

- Added report summaries with files scanned, total findings, severity counts, and findings grouped by rule.
- Improved Markdown and terminal findings with explicit deterministic rule-engine attribution, source location, explanation, confidence, code evidence, and remediation guidance.
- Improved terminal rendering with readable wrapping and sanitization of terminal control characters in displayed text.
- Clearly separated optional `AI Assessment (Advisory)` details from deterministic results.
- Reports indicate `Not performed` when an AI assessment is unavailable for a finding that requires AI review.

### JSON compatibility

- Preserved the existing JSON serialization contract for the review result.
- Report-only summaries and remediation text are not added to the JSON structure.
- Added compatibility and non-mutation regression tests across the reporters.

## Validation

The final release candidate must pass:

- `npm run format:check`
- `npm run lint`
- `npm test`
- `npm run build`
- `npm pack --dry-run`
- A clean consumer installation of the generated tarball with production dependencies only, followed by CLI smoke tests for terminal/Markdown and JSON output without `SARVAM_API_KEY`.

The release branch's existing CI run passed formatting, lint, build, automated tests, and package-content dry-run checks. The clean consumer installation must be performed against the final release tarball before publication.

## Install

```bash
npm install --global sudeshi-code-review
```

Requires Node.js 24 or later.

## Important limitations

Sudeshi Code Review is a focused static-analysis tool, not a comprehensive security scanner. The rules detect selected patterns and can produce false positives or false negatives. The `dangerous-html` rule does not perform comprehensive taint analysis or prove attacker control. A clean report does not establish that a repository is secure.

AI assessments are advisory and can be inaccurate. AI-context redaction is best-effort and does not guarantee that every secret will be detected or removed before source context is sent to Sarvam AI. Review the README and SECURITY.md before enabling AI review on private or sensitive source code.

**Full Changelog:** https://github.com/sriram23/sudeshi-code-review/compare/v1.2.0...v1.3.0
