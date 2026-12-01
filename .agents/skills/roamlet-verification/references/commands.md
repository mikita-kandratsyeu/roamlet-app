# Validation commands

Run from the repository root with the Node.js release in `engines` (currently 26.x) and the pinned Yarn. Recheck the package scripts when they change. Replace the example paths with the files this change affects.

## Focused checks

```sh
# Client units and components. Selectors are relative to the client workspace.
yarn test:client src/hooks/useRoutingToast.test.ts src/hooks/usePointRouting.test.ts

# Locale key parity and placeholder checks after copy changes.
yarn test:client src/i18n.test.ts

# TypeScript project validation.
yarn typecheck

# Lint and formatting for the edited files, not the whole repository.
yarn exec eslint client/src/hooks/useRoutingToast.ts client/src/hooks/useRoutingToast.test.ts
yarn exec prettier --check client/src/hooks/useRoutingToast.ts client/src/hooks/useRoutingToast.test.ts

# Server units, using the existing Node runner.
node --test server/routing.test.mjs server/routing-modules.test.mjs scripts/local-routing-api.test.mjs

# Standalone layout tests are outside Vitest's include pattern.
yarn test:layout

# Browser workflows. Both configured projects run by default.
yarn test:e2e routing-tools.spec.ts preparation.spec.ts

# Production service worker, local shell, and offline workflows.
yarn test:offline

# The same lint, typecheck, and unit tests that Husky and CI run.
yarn check:ci
```

Regular Playwright tests start their own Vite server on port 4174 and use synthetic map and routing fixtures. Offline tests build and preview on port 4175. Do not start another server for these suites and do not kill an unrelated process that holds a port. Diagnose failures from the test output and the retained traces.

Vitest is already configured with `--no-experimental-webstorage`. Do not remove that flag: on Node 26 it keeps `localStorage` on the isolated jsdom implementation.

## Coverage selection

| Change                          | Start with                                      | Add when relevant                               |
| ------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Hook or domain calculation      | Affected Vitest files, typecheck, targeted lint | Adjacent contracts and caller tests             |
| Component interaction or copy   | Component tests and `src/i18n.test.ts`          | Related desktop and mobile browser specs        |
| Styling or map controls         | Related component and layout checks             | Browser layout, keyboard, and responsive checks |
| Routing API or transport        | Affected Node and client service tests          | Browser failure and cancellation flow           |
| Connector, calendar, or weather | Affected server and client service tests        | Failure path that leaves local planning usable  |
| Storage, draft, backup, or GPX  | Affected domain and hook tests                  | Save/reload, browser workflows, and offline     |
| Service worker or build         | Relevant tests and a production build           | Production offline suite                        |
| Documentation or customizations | Metadata, paths, links, and the diff            | Documentation tests only if they already exist  |

## Broader checks

Use these only when the scope or a failure justifies them:

```sh
yarn lint
yarn format:check
yarn test
yarn build
yarn test:regression
```

`yarn test:regression` includes lint, typecheck, server and client units, layout, build, regular E2E, and the offline suite. Do not run it beside another browser suite that uses the same ports. Do not run a repository-wide format or fix command across unrelated user edits.
