# Third-party dependencies and geographic data

Dependency versions below were checked against `package.json` and `yarn.lock` on 15 December 2026. The lockfile pins exact versions, including MapLibre GL JS 6.22.0. This document identifies dependencies and upstream notices; retain the license/NOTICE files supplied in packages when distributing bundled builds. Dependencies are not relicensed by this application. Check transitive notices too before distribution.

## Runtime libraries

| Dependency                     | Version | License and upstream notice                                                                          |
| ------------------------------ | ------- | ---------------------------------------------------------------------------------------------------- |
| React / React DOM              | 19.3.1  | [MIT](https://github.com/facebook/react/blob/main/LICENSE)                                           |
| MapLibre GL JS (`maplibre-gl`) | 6.22.0  | [BSD-3-Clause and bundled notices](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) |
| Dexie                          | 4.4.7   | [Apache-2.0](https://github.com/dexie/Dexie.js/blob/master/LICENSE)                                  |
| Turf distance                  | 7.5.1   | [MIT](https://github.com/Turfjs/turf/blob/master/LICENSE)                                            |
| fast-xml-parser                | 5.12.1  | [MIT](https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/LICENSE)                    |
| Lucide React icons             | 0.577.0 | [ISC, with included derived-icon notices](https://github.com/lucide-icons/lucide/blob/main/LICENSE)  |

The wordmark and winding-path app icon follow the user-supplied Roamlet brand reference. Typography uses self-hosted [Manrope from Google Fonts](https://fonts.google.com/specimen/Manrope), supplied by Fontsource Variable 5.3.2 and licensed under [SIL Open Font License 1.1](https://openfontlicense.org/); its license is retained in `client/public/manrope-license.txt` and shipped with the production build. The bundled metadata confirms Latin/Cyrillic subsets and variable weights 200–800. Manrope is used throughout the interface for consistent multilingual readability. No externally hosted fonts are requested.

Internationalization uses i18next 26.7.2 and react-i18next 16.6.6, both MIT-licensed; retain their bundled license notices.

UI components are generated from [shadcn/ui](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md) under MIT; its copyright and license are retained in `client/src/components/ui/LICENSE`. Accessible primitives use [Radix UI](https://github.com/radix-ui/primitives/blob/main/LICENSE), and elevation charts use [Recharts](https://github.com/recharts/recharts/blob/main/LICENSE), both MIT-licensed. Class composition uses class-variance-authority (Apache-2.0), clsx (MIT), and tailwind-merge (MIT); retain the notices shipped in those packages. Styling uses Tailwind CSS and its Vite plugin (MIT). Exact dependency versions are pinned in `yarn.lock`.

## GitHub connector brand asset

The connector uses the unmodified [official GitHub Mark](https://github.githubassets.com/assets/GitHub-Mark-ea2971cee799.png), bundled locally as `client/public/github-mark.png`, to identify GitHub integration. GitHub and its mark are trademarks of GitHub, Inc., not Roamlet artwork or ISC-licensed Lucide icons. Follow [GitHub's logo usage guidelines](https://github.com/logos). This integration is not endorsed by GitHub. The mark is loaded from the app origin at runtime, not from GitHub's CDN.

## Connector sign-in brand assets

The Google sign-in buttons for Drive and Calendar use the [official color Google G](https://developers.google.com/static/identity/images/g-logo.png) from Google's [sign-in branding guidelines](https://developers.google.com/identity/branding-guidelines). The GitHub sign-in button uses the white Invertocat from the [official GitHub logo kit](https://brand.github.com/GitHub_Logos.zip). Both assets are bundled locally in `client/src/assets`; they are provider trademarks, not Roamlet artwork.

## Google Drive connector brand asset

The connector identifies Google Drive using the unmodified [official 2026 Google Drive product icon](https://www.gstatic.com/images/branding/productlogos/drive_2026/v2/web-64dp/logo_drive_2026_color_2x_web_64dp.png), bundled as `client/public/google-drive-2026.png` and served only from the application origin at runtime. Google Drive and its icon are Google trademarks, not Roamlet artwork or Lucide icons. Follow [Google's brand guidance](https://about.google/brand-resource-center/) and applicable [Drive branding guidance](https://developers.google.com/workspace/drive/api/guides/branding). This integration is not endorsed by Google.

## Google Calendar connector brand asset

The connector uses the unmodified [official 2026 Google Calendar product icon](https://storage.googleapis.com/gweb-workspace-assets/uploads/7uffzv9dk4sn-5uz5aNoFbGRSZAKesuq7ux-a3ed8ba53797f125e822bdf4e5c945ab-calendar_2026-192px.svg), referenced by the [official Calendar product page](https://workspace.google.com/intl/en/products/calendar/) when checked on 4 November 2026. It is bundled as `client/public/google-calendar-2026.svg` and served from the application origin, without runtime Google CDN requests. Google Calendar and its icon are Google trademarks, not Roamlet artwork or Lucide icons. Follow [Google's brand guidance](https://about.google/brand-resource-center/). This integration is not endorsed by Google.

## AI provider brand assets

The provider selector uses the original marks to identify integrations, not to imply endorsement. The black and white Blossom are from the [official OpenAI logo kit](https://cdn.openai.com/brand/openai-logos.zip) and follow [OpenAI's brand guidelines](https://openai.com/brand/). The Ink and Cloud glyphs are from [OpenRouter's brand kit](https://openrouter.ai/brand). The DeepSeek mark is the [DeepSeek Harness favicon](https://github.com/deepseek-ai/deepseek-harness/blob/a9840f055f0091a3b729191a82fed28025ded3e1/apps/web/public/favicon.svg), displayed in inverse colors in the dark theme; its [MIT notice](./client/src/assets/deepseek-mark.LICENSE.txt) is retained. The marks remain the property of their respective owners and are bundled locally without runtime requests to the providers.

## Development libraries

- TypeScript 5.9.3: [Apache-2.0](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt).
- Vite 7.3.8 / React plugin 5.2.0: [MIT](https://github.com/vitejs/vite/blob/main/LICENSE), [plugin MIT](https://github.com/vitejs/vite-plugin-react/blob/main/LICENSE).
- Vitest 4.1.12: [MIT](https://github.com/vitest-dev/vitest/blob/main/LICENSE.md).
- Testing Library React 16.3.3, DOM 10.4.2, jest-dom 6.10.0: MIT ([React](https://github.com/testing-library/react-testing-library/blob/main/LICENSE), [DOM](https://github.com/testing-library/dom-testing-library/blob/main/LICENSE), [jest-dom](https://github.com/testing-library/jest-dom/blob/main/LICENSE)).
- jsdom 26.1.0: [MIT](https://github.com/jsdom/jsdom/blob/main/LICENSE.txt).
- fake-indexeddb 6.2.9: [Apache-2.0](https://github.com/dumbmatter/fakeIndexedDB/blob/master/LICENSE).
- Playwright test 1.66.0: [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE). Downloaded browser binaries have their own bundled notices.
- ESLint 10.17.0 and @eslint/js: [MIT](https://github.com/eslint/eslint/blob/main/LICENSE).
- typescript-eslint 8.75.0: [MIT](https://github.com/typescript-eslint/typescript-eslint/blob/main/LICENSE).
- eslint-plugin-react-hooks 7.1.1: [MIT](https://github.com/facebook/react/blob/main/LICENSE).
- globals 16.5.0: [MIT](https://github.com/sindresorhus/globals/blob/main/license).
- Prettier 3.10.3 and eslint-config-prettier 10.2.0: MIT (retain bundled licenses).
- Yarn 4.18.1: BSD-2-Clause, bundled project launcher; see [Yarn license](https://github.com/yarnpkg/berry/blob/master/LICENSE.md).
- React type definitions: [DefinitelyTyped MIT](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE).

## Weather data

The optional weather panel requests forecasts from [Open-Meteo](https://open-meteo.com/). Weather data is provided under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with visible source/license links in the panel. Roamlet selects departure-hour observations and formats numbers/units for display, without modifying the reported measurements. The free hosted endpoint is limited to non-commercial use and subject to [service limits and commercial licensing](https://open-meteo.com/en/pricing). Data licensing does not replace hosted-service terms. No Open-Meteo server code is bundled. See [weather behavior and privacy](./docs/planning.md#route-schedules-comparison-and-climb-analysis).

## Map data and tiles

Map data © OpenStreetMap contributors, licensed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [OSM copyright and attribution](https://www.openstreetmap.org/copyright) and [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines). The interactive map shows a visible attribution link on desktop and mobile. Derived database redistribution may trigger ODbL share-alike requirements; a software library's license does not replace the geographic data license.

Maps use MapLibre GL JS (`maplibre-gl` 6.x) with the Standard OpenStreetMap raster map (OSM Carto) by default, configured in `client/public/osm-standard.json` using `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. Follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/): use normal browser HTTP caching and a valid Referer, preserve visible attribution, and do not prefetch, bulk-download or provide offline tiles. The donation-funded public service has no SLA; choose an appropriate provider for deployments that cannot meet its policy. The alternate style is [OpenFreeMap](https://openfreemap.org/) Bright, labeled Light (`https://tiles.openfreemap.org/styles/bright`). Optionally, `VITE_THUNDERFOREST_API_KEY` enables Thunderforest's OpenCycleMap raster tiles. Thunderforest requires attribution to both Thunderforest and OpenStreetMap contributors, which is supplied by the tile style. Its [terms](https://www.thunderforest.com/terms/) allow browser/device tile caching but prohibit caching proxies and redistribution; bulk downloading requires the Small Business plan or higher. The API key is included in browser tile URLs and is not secret. `VITE_MAP_STYLE` optionally supplies an http(s) or root-relative style URL, not a `mapbox://` URL. OpenFreeMap requires OpenStreetMap and [OpenMapTiles](https://openmaptiles.org/) attribution supplied by the style sources; keep these linked credits visible on desktop and mobile. No Mapbox renderer logo is required. Retain applicable OpenMapTiles [license and attribution notices](https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md) and any custom style/source notices; the renderer's BSD-3-Clause license does not replace data or service terms.

OSM and OpenFreeMap’s public services require no routing API key and offer no SLA. Styles, fonts, sprites and tiles are browser-direct requests to OSM, OpenFreeMap or the configured style’s providers. No offline basemaps are added, and the service worker does not cache or intercept basemap resources for offline use. `ORS_API_KEY` is server-only for hosted OpenRouteService cycling/hiking routing through the same-origin Vercel proxy; a missing key disables automatic routing, not the map, manual planning, saved routes or GPX. No Google or Apple map content is used. Terrain shading starts on and requests [Mapterhorn](https://mapterhorn.com/) Terrarium WebP tiles directly from `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`, showing Mapterhorn attribution while the layer is on. Turning it off stops those requests for the current map. Those tiles are a picture of relief only. Terrain data comes from the open sources listed at [mapterhorn.com/attribution](https://mapterhorn.com/attribution). Do not prefetch, bulk-download or cache those tiles for offline use.

An explicit planner place search sends the submitted text to the same-origin proxy, which calls HeiGIT Pelias using the server-only ORS key. The optional AI chat uses the same geocoder when the user explicitly requests a named-place lookup. Neither coordinate/map editing nor the offline outline triggers geocoding. See [provider configuration](docs/providers.md) and [deployment protections](docs/deployment.md#server-key-and-public-api-protection).

## Routing and imported GPX elevations

Automatic routes use [hosted OpenRouteService Directions](https://openrouteservice.org/dev/#/api-docs/v2/directions/). See [providers](docs/providers.md#configuration-and-providers) for the supported profiles and request contract. Profiles and returned surface data do not certify gravel/trail access or conditions. Loop distance and uniqueness are approximate.

Roamlet requests elevations from ORS Directions and uses confirmed ORS heights or imported GPX heights where available. Partial coverage is labeled as such; missing heights are not invented, and no Terrain-RGB resources are requested. GPX accuracy and redistribution permissions depend on the imported data’s source.

The version 2 IndexedDB cleanup retained supported `openrouteservice`, `mixed`, legacy `mapbox`, `gpx` and `manual` sources and removed unsupported retired-provider records. New online snapshots use `source: openrouteservice`; save, duplicate and reopen preserve source and exact geometry. ORS GPX exports credit openrouteservice and OpenStreetMap contributors, linking to [openrouteservice](https://openrouteservice.org/) and [OSM copyright](https://www.openstreetmap.org/copyright). Legacy Mapbox exports retain Mapbox/OSM attribution and their original provider terms. Manual and imported GPX exports do not claim routing-provider attribution. Provider results are not relicensed as ODbL data by this application. **Before publication independently verify current [ORS terms](https://openrouteservice.org/terms-of-service/), [restrictions](https://openrouteservice.org/restrictions/), account eligibility, commercial use, permanent storage, caching, GPX export/redistribution and attribution requirements.** Retained Mapbox snapshots remain subject to [Mapbox terms](https://www.mapbox.com/legal/tos) and [product terms](https://www.mapbox.com/legal/product-terms). Local-save/export decisions and provider migration do not grant redistribution rights.

## Privacy

Routes stay in local IndexedDB. The last map center/zoom/bearing/pitch, selected language and theme stay in localStorage. Translations and Manrope fonts are bundled locally. First-visit regional views use browser time zone/language, not measured location. Optional location access occurs only when requested. User-selected routing points and explicitly submitted place searches go through the same-origin proxy to HeiGIT; the browser does not receive the key. See [ORS privacy policies](https://openrouteservice.org/privacy-policy/). Basemap providers receive style/font/sprite/tile requests and the browser’s network address, without the routing key. There is no server-side route library or analytics. Optional [connections](docs/connections.md) are user-initiated and distinct from local planning. No Mapbox routing traffic is required; legacy Mapbox snapshots remain local.

**Deployment:** Keep `ORS_API_KEY` server-only, set [Firewall limits for routing and place search](docs/deployment.md#server-key-and-public-api-protection), and monitor quotas in the [HeiGIT account dashboard](https://account.heigit.org/). Origin checks do not enforce an account-wide budget. Provider terms and attribution requirements still apply.

Review current hosted ORS quotas and restrictions before deployment. Browser request bounds and the [session response cache](docs/providers.md#provider-scope) are not account-wide usage controls. OpenFreeMap’s public basemap service has no SLA. Successful requests do not establish permanent storage, caching or GPX export/redistribution rights. Automated tests use synthetic responses and non-real keys and do not claim live provider or legal verification.
