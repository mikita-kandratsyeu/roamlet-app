# Architecture and API contracts

[Back to overview](../README.md)

## API implementation and error contract

The files in `api/` remain thin Vercel entry points. Shared implementation lives outside that directory:

- `server/routing.mjs`: HTTP handlers and metadata-only request logging; `createRoutingHandlers` accepts an API-key getter, ORS client and logger for isolated tests.
- `server/routing-contract.mjs`: input validation and sanitized GeoJSON output.
- `server/routing-http.mjs`: bounded body parsing, same-origin checks and JSON responses.
- `server/ors-client.mjs`: provider transport, bounded stream consumption and cancellation; `createOrsClient` accepts a fetch implementation and timeout.
- `server/routing-config.mjs`: server-only environment access.
- `server/place-search.mjs`: shared HeiGIT Pelias lookup and standalone `POST /api/place-search` handler. The planner sends `{ "query": "…" }` and receives up to four `{ "label": "…", "coordinate": [longitude, latitude] }` matches plus an `addressFallback` flag indicating whether a numbered query fell back to broader results. No AI session or route payload is accepted.

Vite development/preview middleware and Vercel entry points use the same default handlers. Errors use `{ "error": { "code": "…", "message": "…" } }`; the Directions endpoint keeps ORS codes `2004`, `2009` and `2010` numeric for route-limit/no-route handling.

| HTTP status     | Application code                                                            | Meaning                                                                 |
| --------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 400 / 413 / 415 | `INVALID_REQUEST` / `REQUEST_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE`          | Rejected input                                                          |
| 403 / 405       | `FORBIDDEN` / `METHOD_NOT_ALLOWED`                                          | Origin or method rejected                                               |
| 400 / 404 / 422 | Safe numeric ORS code or `INVALID_REQUEST` / `UPSTREAM_REJECTED`            | Provider rejected the route request                                     |
| 502             | `UPSTREAM_UNAVAILABLE` / `UPSTREAM_RESPONSE_TOO_LARGE`                      | Provider/network/response failure                                       |
| 503             | `ROUTING_NOT_CONFIGURED` / `UPSTREAM_UNAVAILABLE` / `UPSTREAM_RATE_LIMITED` | Missing key, provider credentials rejected, or provider quota exhausted |
| 504             | `UPSTREAM_TIMEOUT`                                                          | Provider exceeded the time budget                                       |

Provider `401`/`403` responses are not forwarded as user authorization failures. Provider `429` becomes `503` with `UPSTREAM_RATE_LIMITED`; the browser still reports quota exhaustion and does not retry loop candidates. Firewall-generated `429` remains a separate deployment-level rate limit, handled by the browser by status regardless of response format.

Every API function response returns a server-generated `X-Request-Id`; failure logs include the same ID so a browser/API report can be matched to a Vercel runtime log. The shared server logger emits structured JSON entries with the same event envelope (`event: "api_failure"`, `requestId`, `durationMs`, `status`, `subsystem`) for every endpoint. Routing failures add a fixed `category`; connector failures add safe `provider`, `action`, `stage`, `reason` and `code` fields. AI failures also include the validated `modelProvider` (`openai`, `openrouter` or `deepseek`); its `stage` distinguishes `request`, `place-search`, `provider-request` and `provider-response`. Fields use fixed allowlisted values; coordinates, keys, request/response bodies, raw provider errors, URLs, cookies, tokens, emails, repository names and model names are never included. Logging failures do not change API responses. Successful requests and unauthenticated session probes produce no log entries. In Vercel Runtime Logs, search for the exact `requestId` returned in the response's `X-Request-Id` header. API caching remains disabled; no shared route cache or application database is introduced.

## Architecture

Yarn has one application workspace, `client/`. Root scripts delegate frontend development, build and browser tests to it; `yarn test` also runs server tests. The deployed frontend uses server-only routing functions.

- `client/`: React/TypeScript/Vite app, browser tests, assets and public environment settings.
- `client/src/domain/`: typed route/provider contracts, geometry calculations, bounded GPX parsing/export and Dexie persistence.
- `client/src/services/routing.ts`: same-origin proxy requests, routing profiles and bounded client-side caches.
- `api/`: Vercel routing and availability function entrypoints.
- `server/routing.mjs`: shared server-only validation, ORS requests and response sanitization, also used by Vite local middleware.
- `server/*.test.mjs`: Node tests for server handlers without real provider requests.
- `client/src/components/`: map, statistics, library and dialogs.
- `client/src/App.tsx`: composition of the planner, map, separate library screen and workflow dialogs.
- `client/src/hooks/`: serializable editor state/history, cancellable routing, draft autosaving and confirmed app updates.
- `client/public/sw.js`: revisioned production shell and same-origin assets, including library/statistics code; excludes all third-party map/routing requests.

The planner loads chat and AI review on first use; closing chat keeps its current conversation mounted. Time scenarios remain in the startup bundle so they can open for the first time without a connection. GPX serialization loads with the export dialog. Production offline preparation still precaches the full asset manifest, including these deferred chunks.

The map processes the latest route-hover event once per animation frame. Hover, click and line drag share the stop projections for the current geometry and waypoint arrays; changing either invalidates the lookup without simplifying or rewriting the route. The saved-route menu count validates records through a cursor without building or sorting a library list, and excludes malformed records.

IndexedDB version 3 adds favorites/tags and a separate draft store; version 4 adds the separate bike collection. These migrations do not delete supported routes. The earlier version 2 cleanup removed unsupported retired sources, not supported snapshots. Supported sources are `openrouteservice`, `mixed`, legacy `mapbox`, `gpx` and `manual`; saving, duplicating and reopening retains each source and exact geometry. Optional surface data for new cycling routes is stored with the route without a database schema change. GPX exports of `openrouteservice` routes credit openrouteservice and OpenStreetMap contributors; legacy Mapbox exports retain Mapbox/OSM attribution. Manual/GPX exports make no routing-provider claim. No provider data is relabeled as ODbL-licensed.

`elevationSource: "openrouteservice"` records the origin of known heights, not necessarily complete coverage. A generated mixed route can retain this metadata with 3D automatic runs and 2D direct runs, while whole-route `stats.ascent`/`stats.descent` remain unset. Validation permits this partial mixed shape only with drawable known-height edges and height-free direct sections, without accepting fabricated full-route totals. Planner profiles and slope colors use separate known-run analysis, leaving strict full-route statistics/time contracts unchanged.

Saved and imported routes open as snapshots and are never silently rerouted. Editing a manual snapshot is explicit and recalculates direct segments locally; converting GPX or online snapshots requires confirmation before replacing geometry. Coordinates use `[longitude, latitude, elevation?]`, distances metres and durations seconds. GPX files are bounded to 10 MiB/100,000 points; segment boundaries and standalone waypoints are preserved. HTTPS or localhost is required for the service worker.
