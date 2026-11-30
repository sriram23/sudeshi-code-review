# Sudeshi Code Review — v1.3.0 Release Plan

**Status:** Release candidate locally validated; final CI, merge, tagging, and npm publication pending  
**Release preparation branch:** `docs/v1.3.0-release-readiness`  
**Target branch:** `main`  
**Target version:** `1.3.0`  
**Release theme:** Security Engine Reliability  
**Release type:** Minor release  
**Release date:** 2026-11-30 (planned)

---

## 1. Release objective

Improve the reliability and interpretability of the existing deterministic security rules through targeted corrections and reproducible regression coverage.

Make Markdown and terminal reports more actionable by providing clearer summaries, source locations, evidence, confidence information, and remediation guidance.

Clearly distinguish deterministic rule-engine findings from optional advisory AI assessments while preserving the existing JSON report structure.

This release does not introduce new detection rules, comprehensive taint analysis, or benchmark-based claims about false-positive or false-negative rates.

## 2. Delivered scope

### 2.1 Targeted rule corrections

- Corrected module-level declaration resolution for the supported static JSON-LD exemption in `dangerous-html`.
- Improved whitespace normalization for statically identifiable `javascript:` URL values in supported JSX link patterns.
- Added regression coverage for relevant whitespace boundaries and declaration-resolution scenarios.

### 2.2 Deterministic regression coverage

- Integrated the 34-fixture rule test lab into the automated test suite.
- Covered the three existing rules:
  - `dangerous-html`
  - `hardcoded-secret`
  - `unsafe-link`
- Included mixed-rule cases, expected findings by rule and source location, and safe controls.
- Kept the fixture suite deterministic and independent of Sarvam AI, network access, and external services.

**Qualification:** The fixture lab is a deterministic regression suite. It is not an independent benchmark and must not be represented as measured detection accuracy.

### 2.3 Reporting improvements

- Added shared reporting metadata for files scanned, finding totals, severity counts, and findings grouped by rule.
- Improved Markdown and terminal reports.
- Added explicit deterministic rule-engine attribution to findings.
- Improved source locations, explanations, confidence information, available code evidence, and remediation guidance.
- Improved terminal output wrapping and sanitization of terminal control characters in displayed text.
- Clearly separated optional `AI Assessment (Advisory)` details from deterministic rule-engine findings.
- Added an explicit `Not performed` state when an AI assessment is unavailable for a finding requiring AI review.

### 2.4 JSON compatibility

- Preserved the existing JSON serialization contract for review results.
- Kept presentation-only summaries and remediation text out of the serialized JSON structure.
- Added reporter compatibility and non-mutation regression tests.

### 2.5 Package and dependency updates

- Updated package version from `1.2.0` to `1.3.0`.
- Updated `package.json` and `package-lock.json` consistently.
- Added 12 npm package keywords relevant to code review, static security analysis, JavaScript, TypeScript, React, and AI-assisted review.
- Resolved the reported dependency vulnerabilities through `npm audit fix`.
- Updated affected development dependencies, including ESLint, TypeScript-ESLint, and minimatch.
- Removed unnecessary package metadata and verified that the CLI executable is exposed through the package's `bin` field.
- Retained the Node.js `>=24` engine requirement.

## 3. Explicitly deferred or out of scope

The following work is intentionally excluded from v1.3.0.

### 3.1 Deferred issues

- **Issue #51 — Broader dangerous-HTML false-positive and accuracy work:** Deferred. BenchProctor does not provide directly relevant cases for the specific dangerous-HTML behavior in scope, and no independent before-and-after accuracy benchmark is available.
- **Issue #46 — CLI progress and error handling:** Deferred to a future release.
- **Issue #47 — Practical examples and annotated sample report:** Deferred to a future release.
- **AI redaction assessment reliability:** A limitation was observed where an AI assessment interpreted `[REDACTED]` evidence as an indication of a placeholder value. The deterministic finding remains available, but this AI-assessment behavior requires further improvement. Deferred to a subsequent patch or minor release.

### 3.2 Product and engineering scope exclusions

- No new detection rules.
- No comprehensive JavaScript taint analysis.
- No cross-file data-flow analysis.
- No broad sanitizer-library support.
- No autofix functionality.
- No IDE extension or plugin framework.
- No changes to the AI model or provider integration.

### 3.3 Documentation and presentation exclusions

- README screenshots and terminal demonstrations are deferred.
- Coverage metrics and coverage badges are deferred to a future minor release.
- No claims of comprehensive security coverage or independently measured detection accuracy.

These exclusions do not block the v1.3.0 release.

## 4. Release gates

The following checklist distinguishes completed local validation from outstanding release work.

### 4.1 Source, dependencies, and build

- [x] `npm ci` succeeds on Node.js 24.21.0.
- [x] `npm run format:check` passes.
- [x] `npm run lint` passes.
- [x] `npm test` passes: 272 tests across 23 test files.
- [x] `npm run build` completes successfully.
- [x] `npm audit` reports zero vulnerabilities after dependency updates.
- [x] `npm audit --omit=dev` reports zero vulnerabilities.
- [x] Actual package creation using `npm pack` succeeds.
- [x] The generated package contains the expected CLI files and metadata.
- [ ] Final GitHub Actions run for the release commit is green.

### 4.2 Documentation and metadata

- [x] README explains deterministic finding metadata, rule confidence, severity, AI assessments, advisory limitations, and the `Not performed` state.
- [x] Changelog includes the intended v1.3.0 changes.
- [x] GitHub release notes have been prepared.
- [x] `package.json` identifies version `1.3.0`.
- [x] `package-lock.json` identifies version `1.3.0`.
- [x] Node.js engine requirement remains `>=24`.
- [x] npm package keywords have been added.
- [x] No documentation claims independent benchmarking or measured detection-accuracy improvements.
- [ ] Final review of changelog and GitHub release notes against the exact release commit.

### 4.3 Package and consumer validation

- [x] Generated the actual `sudeshi-code-review-1.3.0.tgz` package.
- [x] Inspected the packed `package.json`.
- [x] Confirmed package name, version, executable path, Node.js requirement, and keywords.
- [x] Confirmed the incorrect `main` entry is absent.
- [x] Installed the generated tarball in a temporary consumer project.
- [x] Confirmed consumer installation reports zero vulnerabilities.
- [x] Confirmed the installed CLI reports version `1.3.0`.
- [x] Confirmed the installed CLI help command works.
- [x] Executed a repository scan using the installed package.
- [x] Confirmed Markdown report generation.
- [x] Inspected generated Markdown using explicit UTF-8 decoding.
- [ ] Repeat the consumer installation from a fresh temporary directory against the exact final tagged tarball.
- [ ] Run a deterministic scan with `SARVAM_API_KEY` explicitly unset.
- [ ] Verify JSON output, parse it successfully, and confirm its expected structure.
- [ ] Explicitly confirm the runtime TypeScript dependency is present in the clean consumer installation.

### 4.4 Git and publishing

- [x] Release candidate changes are prepared on `docs/v1.3.0-release-readiness`.
- [x] Six intended release files have been reviewed in the staged diff.
- [x] Staged whitespace and patch checks pass.
- [ ] Create the final release commit.
- [ ] Push the release preparation branch.
- [ ] Open and review the release pull request into `main`.
- [ ] Confirm release PR checks and required CI are green.
- [ ] Merge the release candidate into `main`.
- [ ] Confirm `main` points to the intended release commit.
- [ ] Create annotated Git tag `v1.3.0` at that commit.
- [ ] Verify that the tag points to the intended commit.
- [ ] Create the GitHub release using the reviewed v1.3.0 release notes.
- [ ] Verify the currently published npm version and dist-tags.
- [ ] Authenticate with the intended npm account.
- [ ] Run `npm publish --dry-run`.
- [ ] Publish `sudeshi-code-review@1.3.0`.
- [ ] Verify npm registry metadata, package version, and published installation.
- [ ] Perform a final published-package CLI smoke test.

## 5. Release execution procedure

All commands in this section are maintainer-run operations. Do not publish or create a release tag before the required validation and merge steps are complete.

### 5.1 Final release candidate validation

Run from the release preparation branch using Node.js 24 or later:

```bash
npm ci
npm run format:check
npm run lint
npm test
npm run build
npm audit
npm pack
```

Inspect the resulting package and verify its metadata.

Install the exact tarball in an independent temporary consumer project and verify the executable, version, help, scanning, Markdown output, and JSON output.

### 5.2 Commit and merge

Review the complete release diff:

```bash
git status --short --branch
git diff --check
git diff --cached --check
git diff --cached --stat
```

Create the release preparation commit:

```bash
git commit -m "chore(release): prepare v1.3.0"
```

Push the release preparation branch and open a pull request into `main`.

Merge only after the final diff review and required CI checks are successful.

### 5.3 Tag and GitHub release

After merging:

```bash
git switch main
git pull --ff-only origin main
git log -1 --oneline
```

Create the annotated release tag:

```bash
git tag -a v1.3.0 -m "Release v1.3.0"
```

Verify the tag:

```bash
git show --no-patch --decorate v1.3.0
```

Push the tag:

```bash
git push origin v1.3.0
```

Create the GitHub release using the reviewed contents of:

`docs/GITHUB-RELEASE-NOTES-v1.3.0.md`

### 5.4 npm publication

Before publishing, verify the registry and npm account:

```bash
npm view sudeshi-code-review version
npm view sudeshi-code-review dist-tags
npm whoami
npm publish --dry-run
```

Confirm that the package is not already published at version `1.3.0`.

Check out the exact release tag and generate the final package from that source:

```bash
git checkout v1.3.0
npm ci
npm pack
```

Repeat the clean consumer installation and smoke tests against this exact tarball.

Publish only after all required release gates are complete:

```bash
npm publish
```

Then verify the published version:

```bash
npm view sudeshi-code-review version
npm view sudeshi-code-review dist-tags.latest
```

Finally, install the published package in a clean consumer project and verify the CLI version and basic scan functionality.

## 6. Release principle

Ship only behavior that has been implemented and tested.

Keep security claims narrow. Preserve JSON compatibility. Distinguish deterministic detection from advisory AI assessment.

Do not represent regression fixtures as independent accuracy benchmarks. Do not imply comprehensive security analysis from a clean report.

Defer unrelated features and improvements rather than expanding the release scope.

**The objective of v1.3.0 is Security Engine Reliability: targeted rule corrections, reproducible regression coverage, clearer findings, and a validated package that users can install and run.**
