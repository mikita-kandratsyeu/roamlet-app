---
description: 'Use when writing or modifying Roamlet Vitest, Testing Library, Node test runner, Playwright, layout, or offline regression tests.'
applyTo: 'client/src/**/*.test.ts,client/src/**/*.test.tsx,client/src/**/*.layout.test.mjs,client/tests/**/*.ts,client/playwright*.config.ts,client/src/test-setup.ts,server/**/*.test.mjs,scripts/**/*.test.mjs'
---

# Testing standards

Synced with `.cursor/rules/testing.mdc`.

- Use the existing runners. Vitest and Testing Library cover client units and components. `node:test` covers server tests and standalone layout checks. Playwright covers browser workflows. The production offline config covers the service worker. `client/vite.config.ts` already runs Vitest with `--no-experimental-webstorage` so Node 26 does not shadow jsdom storage. Do not remove that flag.
- Assert observable behavior and domain contracts, not incidental implementation details. Prefer accessible role and name queries and `user-event`. Reuse the existing browser helpers.
- For a bug fix, reproduce the failure with a focused regression test before changing behavior when that is feasible. Confirm it fails for the relevant reason, then passes after the fix.
- Cover the success, failure, and boundary cases the change can reach. Async changes need cancellation, stale-result, retry, and unmount coverage when those paths exist. Persistence changes need save, reload, and compatibility with existing records. Locale changes need matching keys and `{{placeholders}}` in both dictionaries; `src/i18n.test.ts` checks that.
- Mock the provider or network boundary with synthetic responses and non-real keys. Do not mock the logic under test or replace production failure handling with a fixture that only the test sees.
- Keep tests deterministic. Isolate `localStorage` and IndexedDB, restore mocks, unmount rendered components, and control time when the assertion depends on it. Wait for an observable state. Do not use an arbitrary sleep.
- Preserve map loader and viewport readiness and the existing drag helpers. Browser tests that change layout, focus, language, or theme keep desktop and mobile coverage where the current spec already does.
- Do not weaken an assertion, skip a failing test, or raise a timeout to hide a defect. Separate an environmental failure from a regression with the command output.
- Choose commands from the [verification reference](../../.agents/skills/roamlet-verification/references/commands.md). Start with the related files in one runner. Do not run `yarn test:regression` for a small change.
- A documentation or customization change needs metadata, path, and link checks. It does not need an application test unless a documentation check already exists.
