# Development

[Back to overview](../README.md)

## Local setup

Use Yarn 4.18.1 (the latest stable release verified on 28 October 2026), pinned in `packageManager` and bundled in `.yarn/releases`. `.yarnrc.yml` selects the standard npm registry and the familiar `node_modules` linker. Corepack uses the pin; existing Yarn Classic installations forward to the bundled release via `.yarnrc`. Without either launcher, use `node .yarn/releases/yarn-4.18.1.cjs` instead of `yarn`:

```sh
yarn install --immutable
cp client/.env.example client/.env.local
cp .env.example .env.local
# For routing and place search, set ORS_API_KEY in root .env.local (never commit actual keys)
# Optionally set VITE_MAP_STYLE to an http(s) or root-relative style URL
# Optionally set VITE_THUNDERFOREST_API_KEY in client/.env.local to enable OpenCycleMap (public browser key)
yarn dev
```

Installing dependencies enables the tracked Husky hooks via the root `postinstall` script. Both local commits and pushes run `yarn check:ci`, the same checks used by GitHub Actions.

Use Node.js 26.x, matching the root/client package engines and CI, and the pinned Yarn release. With nvm, run `nvm install 26 && nvm use 26`. Yarn’s default install-script restrictions remain in place; only esbuild’s required build script is explicitly allowed via `dependenciesMeta`. Configure server-only `ORS_API_KEY` in root `.env.local` for [hosted routing and planner/chat place search](providers.md#routing-overview). Never use a `VITE_` prefix for server secrets or commit actual keys. Restart Vite after changing the server key; on Vercel, redeploy after changing server environment variables. Public `VITE_MAP_STYLE` and `VITE_THUNDERFOREST_API_KEY` changes require a restart or rebuild. The optional Thunderforest key is necessarily visible in browser tile requests; use a key intended for client use and restrict it to the deployed domain if Thunderforest provides that option. A missing key leaves OpenCycleMap disabled while the other maps, manual planning, local library, coordinate/map input and GPX workflows remain available. Create an ORS key in the [HeiGIT account dashboard](https://account.heigit.org/); configure the separate Thunderforest key in the [Thunderforest dashboard](https://manage.thunderforest.com/users/sign_in).

`yarn dev` starts the client Vite server at `http://127.0.0.1:5173` with local API middleware using the same server handlers as Vercel. `yarn preview` includes this middleware too. Public map settings live in gitignored `client/.env.local`; the server key lives in root `.env.local` (or the process environment, which takes precedence). Basemaps remain browser-direct; routing goes through `/api/route`. `/api/routing-config` returns only `{ "available": true/false }` with no secret. No client-visible ORS key is needed.

On a loopback address with `yarn dev`, **Remember for 7 days** is selected by default for a new AI connection. After successful verification, the browser stores the key in an encrypted HttpOnly cookie. It survives reloads and reopening the browser on the same origin. To preserve the connection across Vite restarts, generate a separate secret with `openssl rand -base64 32`, set it as `AI_ASSISTANT_SESSION_SECRET` in the gitignored root `.env.local`, then restart Vite and verify the connection again. Without this secret, a restart makes the existing cookie unreadable.

## Contributing

See [Contributing to Roamlet](../CONTRIBUTING.md) for issue reporting, implementation expectations, verification and the pull request/review workflow.
