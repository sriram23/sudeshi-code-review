# Sudeshi Code Review — Deterministic Rule Test Lab

A deliberately small, controlled repository for testing the current deterministic rules:

- `dangerous-html`
- `hardcoded-secret`
- `unsafe-link`

## Run

The fixtures are part of the repository regression suite. From the repository root, run:

```sh
npm test
```

The fixture suite invokes the deterministic analyzer rules directly. It does not invoke the CLI, AI review, external services, or network access.

## Layout

- `fixtures/combinations/` — all 8 combinations of the three rules (2^3 matrix).
- `fixtures/dangerous-html/` — expected matches, safe JSON-LD suppression, and boundary cases.
- `fixtures/hardcoded-secret/` — variable/property/computed-property/template/database URL cases and safe controls.
- `fixtures/unsafe-link/` — direct, expression, variable, parenthesized and normalized JavaScript URL cases, plus safe controls.
- `fixtures/mixed/` — multi-rule files and a clean control.
- `expected-results.json` — expected deterministic findings by file, rule, and 1-based source line.

## Important testing notes

1. The automated suite invokes only the three deterministic analyzer rules. It does not call the CLI or the optional Sarvam AI review stage.
2. The suite requires no `SARVAM_API_KEY`, network access, or external service.
3. Compare findings by **rule ID + file + line**, not only by total count.
4. Do not treat every expected match as a confirmed vulnerability. For example, a static literal passed to `dangerouslySetInnerHTML` is still matched by the current rule, even though it may be safe.
5. `hardcoded-secret` is currently name-based. It reports non-empty static strings assigned to a fixed set of secret-like names; it does not validate whether the value is a real credential.
6. `unsafe-link` currently detects literal `javascript:` href values and simple references to visible variable declarations. It does not evaluate arbitrary function calls or all runtime data flows.

## Expected result caveat

The manifest records the expected behavior after the `dangerous-html` JSON-LD scope fix and the `unsafe-link` whitespace-normalization fix. When a rule intentionally changes, update the manifest and fixture coverage in the same pull request.

The `unsafe-link/05-tab-newline-normalization.tsx` fixture contains JavaScript escaped tab and newline sequences (`\t\n`) in its string value. The rule sees the resulting control characters after TypeScript parses the literal. Separate unit tests cover physical newlines in template literals, escaped tabs, internal ordinary spaces, and non-ASCII whitespace.
