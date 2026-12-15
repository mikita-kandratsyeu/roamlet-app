# Testing and verification

[Back to overview](../README.md)

## Lightweight CI

[GitHub Actions CI](../.github/workflows/ci.yml) runs lint, TypeScript checking and server/client unit tests on pushes and pull requests, using Node.js 26.x and the pinned Yarn release. It does not run production builds, layout, E2E or offline browser suites; the full regression command remains available locally.

The tracked Husky hooks run the same `yarn check:ci` command before both local commits and pushes. The workflow uses that command too, so the checks stay in sync.

CI caches Yarn's downloaded packages in `.yarn/cache`, keyed by the OS, Node runtime, lockfile, Yarn configuration/release and package manifests. A compatible older download cache can be reused, but `install --immutable` always runs; `node_modules` and install state are not cached.

Vitest disables native Node Web Storage in its workers with `--no-experimental-webstorage`, so `localStorage` and `sessionStorage` come from jsdom and remain isolated between test files. This prevents Node.js 26 globals from shadowing browser storage or becoming unavailable without a storage file. Tests that temporarily stub these globals restore the jsdom implementations.

ESLint uses a content-based cache in `.yarn/ci-eslint.cache`. Its key includes dependency manifests, the lockfile, ESLint configuration and commit SHA; compatible earlier results can be restored. Changed files are checked again. Unit tests and TypeScript checks always run on code-changing workflows; test results are not cached. Superseded runs on the same workflow/ref are cancelled.

Pushes and pull requests changing only Markdown files or files under `docs/` skip this workflow. Changes to code, configuration or `yarn.lock` still trigger it. If this CI is configured as a required status check, GitHub can leave documentation-only pull requests pending because the workflow was skipped; remove the path filters or use a separate always-reporting required gate before enabling that requirement.

## Validation commands

```sh
yarn check:ci
yarn typecheck
yarn lint
yarn format:check
# Apply automatic lint fixes and readable formatting:
yarn lint:fix
yarn format
yarn test
yarn build
yarn preview
# First browser test run only:
yarn workspace @roamlet/client playwright install chromium
yarn test:layout
yarn test:e2e
yarn test:offline
# Complete regression gate (after Chromium is installed):
yarn test:regression
```

`yarn test:regression` runs lint, type checking, server/client units, the standalone Chromium layout checks, a production build, desktop/mobile E2E and production offline tests. `yarn test:layout` exposes the standalone layout tests that are outside Vitest's test selection. Browser suites exercise Chromium desktop/mobile layouts, English/Russian copy, light/dark themes, keyboard focus, touch targets, local library/GPX workflows and production service-worker recovery. Map and routing fixtures keep these checks deterministic; passing them does not verify live provider availability or Safari/Firefox. Browser checks wait for the global loader to release the editor and for responsive map controls to settle before interacting. Drag checks bring both endpoints into the planner's scroll viewport. Screenshots and retained failure traces use Playwright's output directory, not a developer-specific path. The complete runner separates `client/test-results/e2e` and `client/test-results/offline` so the offline run does not erase E2E evidence.

## Live AI chat scenarios

`yarn test:ai:live` is opt-in and is not part of CI, unit tests, or the regression gate. Run it once per provider with a scoped test key. It reports two groups separately: five route proposal/action contract scenarios and two Russian reply-quality checks (quoting the known distance concisely, and acknowledging missing route data without giving a numeric duration). The text checks are focused heuristics for these prompts, not character limits or a general quality score. Explicit coordinate insertion and numbered-stop removal are covered by server unit tests because they do not call a model. The live suite uses synthetic requests, does not call geocoding or mutate routes, and can make up to three billable completion calls per scenario, including a possible tool follow-up and correction. A key is read only from the process environment and is not printed.

From the repository root in Bash:

```bash
read -r -s -p 'Provider API key: ' ROAMLET_AI_LIVE_KEY
printf '\n'
ROAMLET_AI_LIVE_PROVIDER=deepseek ROAMLET_AI_LIVE_KEY="$ROAMLET_AI_LIVE_KEY" yarn test:ai:live
unset ROAMLET_AI_LIVE_KEY
```

Use `openai` or `openrouter` instead of `deepseek` with the key for that provider. Do not put the key in source files, shared logs or the command line. Missing configuration fails before making a provider request. The suite reports actual model behavior for the run, not a guarantee that subsequent responses will match.

## Route slope checks

Use `yarn test:client src/domain/routeSlope.test.ts src/components/RouteMap.test.tsx src/App.test.tsx src/i18n.test.ts`, followed by `yarn typecheck` and `yarn test:e2e map-view.spec.ts`. Domain tests cover the distance window, gaps, zero-distance height jumps, partial/invalid data and bounded large tracks without mutation. For manual additions retaining known heights, also select `src/domain/routeElevation.test.ts`, `src/components/elevationChartSamples.test.ts`, `src/components/Statistics.test.tsx`, `src/services/mixedRouting.test.ts` and `src/domain/routingPersistence.test.ts`, then run `yarn test:e2e routing-tools.spec.ts -g 'section detour'`. These checks distinguish explicitly labeled known-section metrics from unavailable whole-route totals and verify partial heights survive library/draft/backup/GPX round trips. Map/component tests cover provenance, keyboard toggling, localized legends, ORS notices, stale data and style restoration. Browser tests exercise synthetic GPX coloring and the tools menu on desktop/mobile in both languages/themes without routing requests. They do not establish real-world height accuracy.

## Dependency security checks

After dependency updates, run `yarn install --immutable` and `yarn npm audit --all --recursive --no-deprecations`, then lint, typecheck, unit tests and a production build. The audit covers runtime and development dependencies in every workspace; `--no-deprecations` omits package deprecation notices, not security advisories. Use `yarn npm audit --all --recursive` to include those notices too.

MapLibre 6 uses named ESM exports and a separate worker. The application imports that worker as a Vite URL asset and configures it before rendering, so it is served locally in development and included in the production manifest/offline shell. After map dependency updates, run `yarn test:e2e map-view.spec.ts` and `yarn test:offline` to verify actual worker loading as well as mocked map units.

The root manifest overrides the ESLint/TypeScript tooling's Minimatch 10 ranges with patched Minimatch 11 releases. ESLint 10 avoids the older callable Minimatch 3 API; do not override that API with Minimatch 11. Remove the scoped overrides when upstream tooling requests patched versions itself. The React Hooks lint configuration retains the two existing checks without introducing React Compiler rules as part of a dependency update.

## Verification

Browser verification uses synthetic provider responses and non-real keys; it does not establish current provider availability, account quotas or legal permissions. Check both basemap styles and configured custom style URLs, manual planning and GPX without an ORS key, visible OpenStreetMap/OpenMapTiles attribution, and eligible GPX/ORS elevation. Coordinate/map editing should not trigger geocoding or terrain-tile requests.

Planner and chat place search share the server-side geocoder. Use `node --test server/place-search.test.mjs server/ai-assistant.test.mjs` for the names-only transport contract. Use `yarn test:e2e routing-tools.spec.ts --grep 'adds an explicitly selected place'` for standalone planner search and `yarn test:e2e connectors.spec.ts --grep 'resolves named places'` for chat preview. These checks use mocked providers.

Run targeted client tests for changed workflows, then the full validation commands as appropriate. Native departure-field layout coverage uses desktop/mobile Chromium and mobile WebKit emulation: `node --test client/src/components/RouteSchedule.layout.test.mjs`. If browser binaries are missing, restore them with `yarn workspace @roamlet/client exec playwright install chromium webkit`. Emulation does not replace checking the native picker on physical devices.

```sh
yarn test:client
yarn typecheck
yarn lint
yarn format:check
yarn build
yarn test:e2e
yarn test:offline
```

Unit/component coverage should include automatic routing failures, coordinate/map waypoint input, absence of geocoding/terrain requests, hidden elevation UI for manual/legacy unmarked routes or tracks with no drawable known-height run, labeled known-section metrics and chart gaps for partial GPX/mixed heights, retained full elevation statistics/chart for complete imported GPX heights, storage cleanup with ORS/manual/legacy Mapbox/GPX retention, GPX metadata, map-view persistence, language/theme state and keyboard focus. Manual checks should cover adding/moving/reordering/deleting points, undo last point, the 2,000-point manual versus 200-stop automatic limit, with each Directions request still limited to 50 coordinates, ordering standalone GPX waypoints along a track, exact direct-segment distance, estimated duration at 18 km/h cycling or 5 km/h hiking, no Directions requests, editable save/duplicate/reopen, exact-point GPX export without Mapbox routing attribution, and confirmed geometry-replacing mode switches with start-only loop activation. Browser checks should cover desktop/mobile route planning, both the ruler-icon button in `map-extra-controls` alongside zoom/geolocation/fit and the empty planner’s labelled manual-drawing action, absence of a Manual route-style tab, the hidden automatic “Point-to-point”/“Round trip” selector and short noninteractive straight-line/no-snapping planner hint while the manual tool is active, “Undo last point” immediately after the ruler in `map-extra-controls` only while manual mode is editable (order: +, −, locate, fit route, ruler, undo), ruler separation from navigation and pressed primary-theme styling, the informational-only map drawing hint remaining hidden in compact layouts, save/reload/export and missing-token handling. Production offline checks should verify the static shell, local library, GPX workflows and manual calculations without caching external basemap or provider responses; basemaps remain online-only. Browser tests use synthetic styles/geometry only as test fixtures; production has no fixture fallback.

Point-preserving GPX conversion should keep the dialog responsive, show a pending state, run ordering in the local worker, and cancel without replacing the route when dismissed.

Successful map/routing requests and browser checks do not establish provider availability guarantees, country/payment eligibility, permanent Directions storage permission or GPX redistribution rights. Public credentials belong in gitignored client environment files and are expected to be visible in the built frontend and requests.
