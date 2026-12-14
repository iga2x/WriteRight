# Contributing to WriteRight

Thank you for your interest in improving WriteRight!

## Core Engineering Principles

1. **Zero external runtime dependencies:** Keep all runtime browser scripts dependency-free and Manifest V3 compatible across Chromium browsers and Firefox 115+.
2. **Privacy & local-first by default:** Built-in grammar, spelling, and Personal Dictionary features must work offline with zero automatic external network transmission.
3. **Website-independent adapters first:** Improve generic DOM/ARIA adapters in `src/editors/` rather than adding brittle website-specific CSS hacks.
4. **Honest verification:** Never mark mocked or automated Node.js tests as live browser or live API verification.
5. **Never commit secrets:** Never put API keys, tokens, credentials, or personal local paths in source files, tests, docs, or commits.

## Running Tests & Builds

Requires Node.js 18+ for development tests and packaging only:

```powershell
# Run full automated test suite
$tests = (Get-ChildItem tests -Filter *.test.js | ForEach-Object { $_.FullName }); node --test @tests

# Validate JS syntax and build browser packages
node scripts/build-browsers.js
```

## Submitting Changes

1. Create a descriptive feature or bugfix branch.
2. Add or update unit/regression tests in `tests/` for every behavioral change.
3. Ensure the entire test suite and `node --check` pass with `0` failures.
4. Open a pull request describing the root cause, changes made, automated test results, and which real browsers were manually tested.
