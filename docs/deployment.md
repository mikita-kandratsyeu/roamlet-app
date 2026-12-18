# Production deployment

[Back to overview](../README.md)

## Production: Vercel static frontend and routing functions

```sh
yarn build
# Inspect the existing build locally:
yarn start
# Equivalent:
yarn preview
```

`yarn build` produces static assets in `client/dist`. Both `yarn start` and `yarn preview` run Vite preview at `http://127.0.0.1:4173`; they require an existing build and are local preview commands, not production hosting. Deploy the repository on Vercel at the origin root using `vercel.json`: Root Directory is the repository root, Node.js is 26.x (matching the package engines), and Output Directory is `client/dist`. Vercel deploys the root `api/*.mjs` functions alongside the static frontend; uploading only `client/dist` elsewhere does not include routing. No application database is needed. HTTPS is required outside localhost for the offline app shell.

## Public legal documents

Publish the bilingual [privacy policy](../client/public/legal/privacy.html) and [terms of use](../client/public/legal/terms.html) with their corresponding Word files. Use the deployed `/legal/privacy.html` URL for Google OAuth branding. The HTML is the source for each Word copy; update both when releasing a revision. For a revision requiring confirmation, bump the acknowledgement key in the client and update the browser-test fixtures. Review the operator details, actual hosting and provider settings, and applicable requirements before making the documents effective.

## Server key and public API protection

1. Create an ORS key in the [HeiGIT account dashboard](https://account.heigit.org/).
2. In Vercel **Settings → Environment Variables**, add **Sensitive** `ORS_API_KEY` for Production, then redeploy. Use a separate key for Preview or leave routing disabled there. Remove any old `VITE_ORS_API_KEY`; rotate keys previously shipped in a browser build.
3. Before public access, configure **Vercel Firewall** rate limiting on `POST /api/route` and `POST /api/place-search`. Set per-client limits according to the account's current quotas; loop discovery can make up to six Directions calls, mixed routing can make multiple calls, and an explicit planner search makes one Pelias request. Verify that the deployment plan supports Firewall rules. The repository does not configure Firewall or use an in-memory limiter.
4. Monitor aggregate ORS daily/per-minute usage and Vercel function usage; IP limits are not an account-wide budget. Restrict deployment access or disable the key if protection or quota monitoring is unavailable. Do not log coordinates, keys or raw upstream errors.
5. Verify two real deployments: service-worker update, draft recovery, routing and offline/manual workflows. Test the permanent production domain before users save routes; browser storage is origin-specific.

For API failures, copy the response's `X-Request-Id` from browser network details and search that exact value in Vercel **Logs → Runtime Logs**. The matching structured entry identifies the endpoint/provider action, failure stage, safe error category, HTTP status and duration. Logs intentionally omit request/response contents and credentials; successful API requests are not application-logged. See the [logging contract](architecture.md#api-implementation-and-error-contract).

The Directions proxy accepts only four cycling/hiking profiles, 2–50 longitude/latitude points, the supported ferry/step avoidance options and bounded point alternatives. It enforces a 16 KiB request-body limit, an 8 MiB upstream-body limit, a 4 MiB final serialized JSON response limit (leaving headroom for Vercel), and a 20-second timeout covering both the provider request and response-body consumption. It sanitizes responses/errors, disables API caching and rejects cross-origin browser requests. These checks protect the key and constrain requests, but **do not replace Firewall rate limits**. Maps and GPX stay client-side.

Planner place search uses the same server-only `ORS_API_KEY` to call HeiGIT Pelias, without needing the AI endpoint enabled. Verify the key's geocoding access and quota, and exclude search request bodies and outbound query strings from infrastructure logs and tracing. A missing key leaves coordinate and map editing usable.

## AI assistant deployment

The AI endpoint is disabled on Vercel until `AI_ASSISTANT_ENABLED=1` is set and the deployment is rebuilt. Before enabling it, apply a Vercel Firewall rate limit to `POST /api/ai-assistant`, verify that infrastructure logs and tracing exclude authorization headers and bodies, and test OpenAI, OpenRouter, and DeepSeek with controlled API keys on the HTTPS deployment. Users supply their own keys; do not set provider keys in Roamlet environment variables. Vite dev and preview expose the same handler for local testing. See [AI assistant](connections.md#ai-assistant) for the user workflow and data sent.

Chat place search uses the server-only `ORS_API_KEY` to call the fixed HeiGIT Pelias search endpoint. Each explicit search can use up to four geocoding requests. Check the key's geocoding access and quota before deployment, include geocoding in the firewall budget, and exclude outbound geocoding query strings from tracing. A missing ORS key does not disable coordinate or map editing.

To enable **Remember for 7 days**, set a separate Sensitive `AI_ASSISTANT_SESSION_SECRET` (canonical base64 of 32 random bytes, for example `openssl rand -base64 32`). The key encrypts origin-bound HttpOnly/SameSite=Strict cookies that expire seven days after verification; they are marked Secure on HTTPS. A separate non-secret cookie only indicates that a restore is worth trying. Exclude request cookies and `Set-Cookie` headers from logs and tracing. Rotating the secret invalidates all remembered AI connections but does not affect other connectors. Without a valid secret, Vercel still supports tab-only connections. Local Vite uses a per-process encryption key if no secret is configured, so its remembered sessions survive tab reloads but not Vite restart. HTTP cookies are limited to loopback development origins.
