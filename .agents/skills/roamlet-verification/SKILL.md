---
name: roamlet-verification
description: >-
  Selects and runs the smallest Roamlet checks for a change. Use when verifying
  code, choosing regression coverage, or running unit, component, API, layout,
  browser, or offline tests, and when the user asks to проверить, прогнать тесты,
  or prepare a change for review.
---

# Verify a change

1. Inspect the changed files and classify the behavior: client logic or UI, server contract, layout, offline or persistence, configuration, or documentation. Separate the user's existing edits from the edits made for this task.
2. Read [commands and coverage](./references/commands.md) and the current package scripts. Use Node 26.x and the pinned Yarn. Do not add a tool only to validate the change.
3. Run the smallest checks that cover the change. Pass related test files to one invocation. For a TypeScript change, include `yarn typecheck`. Lint and format the edited files before considering a repository-wide command. A new or changed `t('...')` key also needs `yarn test:client src/i18n.test.ts`. Documentation-only work needs no application test unless a documentation check already exists.
4. Widen to adjacent tests or a broader suite when a shared contract, the build, or a failure requires it. Service-worker behavior uses `yarn test:offline`. Ordinary `yarn dev` does not validate the production shell. `yarn check:ci` is the commit, push, and CI gate; it does not include layout, build, E2E, or offline tests.
5. Read the failure output before retrying. Separate a regression from a missing tool, a busy port, or a missing browser. Playwright suites own ports 4174 and 4175. Do not start a second server for them and do not kill an unrelated process. Install dependencies only after a missing-dependency failure or an approved manifest change. Never change an assertion to hide a failure.
6. Inspect the final diff. The fix is saved, temporary artifacts are gone, and the user's edits are intact. For a customization change, check YAML frontmatter, discovery descriptions, file patterns, skill folder and `name` consistency, and relative links.
7. Report in Russian: the commands that ran, pass or fail, and the checks not run with the reason. A mocked browser or API test does not prove a live provider, a production deployment, or an untested browser.
