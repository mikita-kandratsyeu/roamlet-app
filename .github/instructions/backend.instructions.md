---
description: 'Use when changing Roamlet routing or connector APIs, server validation, provider transport, or client network services.'
applyTo: 'api/**/*.mjs,server/**/*.mjs,scripts/local-routing-api*.mjs,client/src/services/**/*.ts'
---

# API, connectors, and trust boundaries

Synced with `.cursor/rules/backend.mdc`.

- Keep [Vercel entrypoints](../../api/) thin. Share the implementation in [server](../../server/) between Vercel and the local Vite middleware. Do not duplicate server logic in the browser.
- `ORS_API_KEY` and connector credentials are server-only. Never prefix a secret with `VITE_`. The routing availability endpoint returns availability, not configuration. Do not read a real environment file for an example or print a secret.
- Follow the existing [routing validation](../../server/routing-contract.mjs), [HTTP limits](../../server/routing-http.mjs), and [ORS transport](../../server/ors-client.mjs). Do not weaken body or response size limits, point bounds, supported profiles, same-origin checks, timeouts, or API cache exclusion.
- Treat input and upstream JSON as untrusted. Validate shape, ranges, and finite numbers before use. Do not let input choose an arbitrary upstream URL or server header.
- Keep the `{ error: { code, message } }` contract, HTTP statuses, and numeric ORS codes the client already handles. Never return a raw upstream body, stack trace, or internal configuration.
- Do not log coordinates, route contents, keys, cookies, tokens, emails, repository names, or complete request and response bodies. Routing logs stay metadata-only. Connector logs use the allowlisted `connector_failure` fields in [connector-logging.mjs](../../server/connector-logging.mjs).
- Cancellation and timeouts must cover both the request and response consumption. Do not add an unbounded retry. Account for quotas and for a request the caller already cancelled.
- Keep handlers testable through the existing injected fetch, key getter, and logger. Tests must not call a live provider or use a real credential.
- A missing key, provider outage, weather failure, or connector failure must not block manual planning, the library, or GPX. Cloud backup and calendar writes remain explicit user actions.
- Validate a contract change on the server and on the affected client callers. Do not replace the documented Vercel Firewall protection with an in-memory limiter, and do not claim unit tests prove live availability or provider quotas. See [deployment protection](../../docs/deployment.md#server-key-and-public-api-protection).
