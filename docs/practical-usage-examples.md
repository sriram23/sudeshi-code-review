# Practical usage examples

These examples use the installed `sudeshi-code-review` command. Install the package globally as described in the [README](../README.md#installation), or use `npx sudeshi-code-review` in place of the command if you prefer not to install it globally.

The examples use `./my-app` as the repository to scan. Replace it with the path to a JavaScript or TypeScript repository you are authorized to review. The scan looks for selected patterns in `.js`, `.jsx`, `.ts`, and `.tsx` files.

## Run a scan

Scan a repository with the default format:

```sh
sudeshi-code-review ./my-app
```

In an interactive terminal, the default output is a formatted terminal report. When stdout is redirected or the process is non-interactive, the default report is Markdown. Progress and AI status messages are written to stderr, so they do not become part of JSON or Markdown report data written to stdout.

## Choose a report format

Write JSON to stdout:

```sh
sudeshi-code-review ./my-app --format json
```

Write Markdown to stdout explicitly:

```sh
sudeshi-code-review ./my-app --format markdown
```

Save a Markdown report to a file:

```sh
sudeshi-code-review ./my-app --format markdown --output ./review.md
```

Save a JSON report to a file:

```sh
sudeshi-code-review ./my-app --format json --output ./review.json
```

The output path is resolved from the command's current working directory. The directory for the report must already exist. JSON retains the existing review-result structure; the explanatory Markdown and terminal presentation is not added to the JSON format.

## Enable optional AI review

Without `SARVAM_API_KEY`, the CLI runs deterministic rules only. Findings that support AI review are marked `Not performed` in Markdown and terminal reports.

Set the key in the environment before running the command. Replace the placeholder with a key supplied through your approved secret-handling process; do not commit it or put it in source code.

**Bash or another POSIX shell:**

```sh
export SARVAM_API_KEY='replace-with-your-key'
sudeshi-code-review ./my-app --format markdown --output ./review.md
```

**PowerShell:**

```powershell
$env:SARVAM_API_KEY = 'replace-with-your-key'
sudeshi-code-review './my-app' --format markdown --output './review.md'
```

When enabled, selected source context is sent to Sarvam AI. Only enable AI review when you are authorized and comfortable sharing the repository context with that provider. The AI assessment is advisory; it can be incorrect or incomplete and does not change what the deterministic rule detected.

## Patterns the current rules can detect

These snippets are small examples of supported syntax, not complete security tests. Each snippet includes only fake or non-functional values.

| Rule               | Example pattern                                      | What the match means                                                                                                                                       |
| ------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dangerous-html`   | `<div dangerouslySetInnerHTML={{ __html: html }} />` | The HTML insertion sink is present. The rule does not prove that `html` is attacker-controlled.                                                            |
| `hardcoded-secret` | `const apiKey = 'example-placeholder';`              | A non-empty static value is assigned to a supported secret-like name. The value is redacted in finding evidence; it is not validated as a real credential. |
| `unsafe-link`      | `<a href="javascript:alert(1)">open</a>`             | A statically identifiable `javascript:` URL is used as a JSX `href`.                                                                                       |

Example of a value that is not a direct match for `unsafe-link` because it is computed dynamically:

```tsx
const destination = buildDestination(userChoice);
return <a href={destination}>open</a>;
```

This does not mean the dynamic value is safe. The rule does not comprehensively evaluate runtime values or data flow. Similarly, a `dangerous-html` match can be safe in context, and a `hardcoded-secret` match can be a placeholder. Review the relevant code and runtime behavior.

## Annotated sample report

The following sanitized report demonstrates the Markdown layout. The file path, code, and AI text are illustrative; this is not a scan of a real repository or a prediction of what the AI provider will return.

````markdown
# Sudeshi Code Review

## Summary

- Files scanned: 1
- Total findings: 1
- High severity: 1
- Medium severity: 0
- Low severity: 0

### Findings by rule

- `dangerous-html`: 1

## Findings

### HIGH · dangerous-html

**Source:** Deterministic rule-engine finding

**Location:** `src/Preview.tsx:8`

**Explanation:**

dangerouslySetInnerHTML can introduce HTML injection when used with untrusted content. Prefer rendering content as React text, or sanitize HTML before inserting it into the DOM.

**Rule confidence:** 100%

**Evidence:**

```tsx
<div dangerouslySetInnerHTML={{ __html: html }} />
```
````

**Recommended remediation:**

Prefer rendering untrusted content as React text. If HTML insertion is necessary, sanitize it with a maintained HTML sanitizer and a restrictive allowlist before passing it to dangerouslySetInnerHTML.

#### AI Assessment (Advisory)

- **Assessment:** AI considers this a valid finding
- **AI confidence:** 88%
- **Reason:** The code inserts a value through an HTML insertion sink.
- **Recommendation:** Verify the value's origin and sanitize it before insertion if it can contain untrusted content.
- **Limitations:** This AI assessment is advisory only. It does not prove that a finding is exploitable or a false positive. Verify it against the source code and application context.

```

How to read the example:

- **HIGH** is the potential-impact category assigned by the current rule. It is not proof of exploitability.
- **Location** gives the repository-relative file and one-based line number reported by the rule.
- **Evidence** shows the matched source line. For `hardcoded-secret`, recognized secret literals are replaced with `[REDACTED]` in evidence.
- **Rule confidence** describes confidence in the pattern match, not whether an attacker can control the value.
- **Recommended remediation** is rule-specific guidance. Check that it fits the actual code and application.
- **AI Assessment (Advisory)** is separate from the deterministic result. Its confidence and recommendation can be wrong or omit relevant context; verify them independently.

Without an API key, AI assessment is not run. For findings that require AI review, the report instead shows `Not performed`; this does not clear or downgrade the deterministic finding.

## Detection boundaries

The rules are static pattern checks with limited scope:

- `dangerous-html` identifies selected uses of React's `dangerouslySetInnerHTML`. It does not perform comprehensive taint analysis or establish whether the inserted value is untrusted. A narrowly scoped static JSON-LD case is exempted.
- `hardcoded-secret` checks non-empty static strings and static template literals assigned to supported secret-like variable names or object-property keys. It also checks database URLs with embedded username and password credentials. It cannot reliably recognize arbitrary credential formats or values assembled dynamically, and a match does not establish that a value is an active credential.
- `unsafe-link` checks statically identifiable `javascript:` values in JSX `href` attributes, including supported direct strings, static templates, and locally resolvable variable values. It does not analyze every expression or runtime data flow.

Static analysis can produce false positives and false negatives. A report with no findings does not establish that a repository is secure. Review findings in context and use other testing and review methods appropriate to the application.

AI review has additional limitations: it may return incorrect, incomplete, or irrelevant observations. Redaction of source context before sending it to the provider is best-effort, not a guarantee that all sensitive information is removed. Treat AI output as optional supporting context, never as a security verdict.
```
