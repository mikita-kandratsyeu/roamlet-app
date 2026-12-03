# Third-party dependencies and geographic data

Dependency versions were verified against the installed direct packages on 28 October 2026, except the agreed replacement of Mapbox GL JS by maplibre-gl 5.x documented here. `yarn.lock` pins exact versions; this documentation-only update does not verify installation of the replacement. This document identifies dependencies and upstream notices; retain the license/NOTICE files supplied in packages when distributing bundled builds. Dependencies are not relicensed by this application. Check transitive notices too before distribution.

## Runtime libraries

| Dependency                     | Version                | License and upstream notice                                                                          |
| ------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------- |
| React / React DOM              | 19.3.1                 | [MIT](https://github.com/facebook/react/blob/main/LICENSE)                                           |
| MapLibre GL JS (`maplibre-gl`) | 5.x (agreed migration) | [BSD-3-Clause and bundled notices](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) |
| Dexie                          | 4.4.7                  | [Apache-2.0](https://github.com/dexie/Dexie.js/blob/master/LICENSE)                                  |
| Turf distance                  | 7.4.0                  | [MIT](https://github.com/Turfjs/turf/blob/master/LICENSE)                                            |
| fast-xml-parser                | 5.11.2                 | [MIT](https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/LICENSE)                    |
| Lucide React icons             | 0.468.0                | [ISC, with included derived-icon notices](https://github.com/lucide-icons/lucide/blob/main/LICENSE)  |

The wordmark and winding-path app icon follow the user-supplied Roamlet brand reference. Typography uses self-hosted [Manrope from Google Fonts](https://fonts.google.com/specimen/Manrope), supplied by Fontsource Variable 5.3.0 and licensed under [SIL Open Font License 1.1](https://openfontlicense.org/); its license is retained in `client/public/manrope-license.txt` and shipped with the production build. The bundled metadata confirms Latin/Cyrillic subsets and variable weights 200–800. Manrope is used throughout the interface for consistent multilingual readability. No externally hosted fonts are requested.

Internationalization uses i18next 25.10.10 and react-i18next 16.6.6, both MIT-licensed; retain their bundled license notices.

UI components are generated from [shadcn/ui](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md) under MIT; its copyright and license are retained in `client/src/components/ui/LICENSE`. Accessible primitives use [Radix UI](https://github.com/radix-ui/primitives/blob/main/LICENSE), and elevation charts use [Recharts](https://github.com/recharts/recharts/blob/main/LICENSE), both MIT-licensed. Class composition uses class-variance-authority (Apache-2.0), clsx (MIT), and tailwind-merge (MIT); retain the notices shipped in those packages. Styling uses Tailwind CSS and its Vite plugin (MIT). Exact dependency versions are pinned in `yarn.lock`.

## GitHub connector brand asset

The connector uses the unmodified [official GitHub Mark](https://github.githubassets.com/assets/GitHub-Mark-ea2971cee799.png), bundled locally as `client/public/github-mark.png`, to identify GitHub integration. GitHub and its mark are trademarks of GitHub, Inc., not Roamlet artwork or ISC-licensed Lucide icons. Follow [GitHub's logo usage guidelines](https://github.com/logos). This integration is not endorsed by GitHub. The mark is loaded from the app origin at runtime, not from GitHub's CDN.

## Connector sign-in brand assets

The Google sign-in buttons for Drive and Calendar use the [official color Google G](https://developers.google.com/static/identity/images/g-logo.png) from Google's [sign-in branding guidelines](https://developers.google.com/identity/branding-guidelines). The GitHub sign-in button uses the white Invertocat from the [official GitHub logo kit](https://brand.github.com/GitHub_Logos.zip). Both assets are bundled locally in `client/src/assets`; they are provider trademarks, not Roamlet artwork.

## Google Drive connector brand asset

The connector identifies Google Drive using the unmodified [official 2026 Google Drive product icon](https://www.gstatic.com/images/branding/productlogos/drive_2026/v2/web-64dp/logo_drive_2026_color_2x_web_64dp.png), bundled as `client/public/google-drive-2026.png` and served only from the application origin at runtime. Google Drive and its icon are Google trademarks, not Roamlet artwork or Lucide icons. Follow [Google's brand guidance](https://about.google/brand-resource-center/) and applicable [Drive branding guidance](https://developers.google.com/workspace/drive/api/guides/branding). This integration is not endorsed by Google.

## Google Calendar connector brand asset

The connector uses the unmodified [official 2026 Google Calendar product icon](https://storage.googleapis.com/gweb-workspace-assets/uploads/7uffzv9dk4sn-5uz5aNoFbGRSZAKesuq7ux-a3ed8ba53797f125e822bdf4e5c945ab-calendar_2026-192px.svg), referenced by the [official Calendar product page](https://workspace.google.com/intl/en/products/calendar/) when checked on 4 November 2026. It is bundled as `client/public/google-calendar-2026.svg` and served from the application origin, without runtime Google CDN requests. Google Calendar and its icon are Google trademarks, not Roamlet artwork or Lucide icons. Follow [Google's brand guidance](https://about.google/brand-resource-center/). This integration is not endorsed by Google.

## Development libraries

- TypeScript 5.9.3: [Apache-2.0](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt).
- Vite 7.3.7 / React plugin 5.2.0: [MIT](https://github.com/vitejs/vite/blob/main/LICENSE), [plugin MIT](https://github.com/vitejs/vite-plugin-react/blob/main/LICENSE).
- Vitest 3.2.7: [MIT](https://github.com/vitest-dev/vitest/blob/main/LICENSE.md).
- Testing Library React 16.3.3, DOM 10.4.2, jest-dom 6.9.1: MIT ([React](https://github.com/testing-library/react-testing-library/blob/main/LICENSE), [DOM](https://github.com/testing-library/dom-testing-library/blob/main/LICENSE), [jest-dom](https://github.com/testing-library/jest-dom/blob/main/LICENSE)).
- jsdom 26.1.0: [MIT](https://github.com/jsdom/jsdom/blob/main/LICENSE.txt).
- fake-indexeddb 6.2.6: [Apache-2.0](https://github.com/dumbmatter/fakeIndexedDB/blob/master/LICENSE).
- Playwright test 1.64.1: [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE). Downloaded browser binaries have their own bundled notices.
- ESLint 9.39.5 and @eslint/js: [MIT](https://github.com/eslint/eslint/blob/main/LICENSE).
- typescript-eslint 8.72.1: [MIT](https://github.com/typescript-eslint/typescript-eslint/blob/main/LICENSE).
- eslint-plugin-react-hooks 5.2.0: [MIT](https://github.com/facebook/react/blob/main/LICENSE).
- globals 16.5.0: [MIT](https://github.com/sindresorhus/globals/blob/main/license).
- Prettier 3.9.10 and eslint-config-prettier 10.1.8: MIT (retain bundled licenses).
- Yarn 4.18.1: BSD-2-Clause, bundled project launcher; see [Yarn license](https://github.com/yarnpkg/berry/blob/master/LICENSE.md).
- React type definitions: [DefinitelyTyped MIT](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE).

## Weather data

The optional weather panel requests forecasts from [Open-Meteo](https://open-meteo.com/). Weather data is provided under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with visible source/license links in the panel. Roamlet selects departure-hour observations and formats numbers/units for display, without modifying the reported measurements. The free hosted endpoint is limited to non-commercial use and subject to [service limits and commercial licensing](https://open-meteo.com/en/pricing). Data licensing does not replace hosted-service terms. No Open-Meteo server code is bundled. See [weather behavior and privacy](./docs/planning.md#route-schedules-comparison-and-climb-analysis).

## Map data and tiles

Map data © OpenStreetMap contributors, licensed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [OSM copyright and attribution](https://www.openstreetmap.org/copyright) and [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines). The interactive map shows a visible attribution link on desktop and mobile. Derived database redistribution may trigger ODbL share-alike requirements; a software library's license does not replace the geographic data license.

Maps use MapLibre GL JS (`maplibre-gl` 5.x) with the Standard OpenStreetMap raster map (OSM Carto) by default, configured in `client/public/osm-standard.json` using `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. Follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/): use normal browser HTTP caching and a valid Referer, preserve visible attribution, and do not prefetch, bulk-download or provide offline tiles. The donation-funded public service has no SLA; choose an appropriate provider for deployments that cannot meet its policy. The alternate style is [OpenFreeMap](https://openfreemap.org/) Bright, labeled Light (`https://tiles.openfreemap.org/styles/bright`). `VITE_MAP_STYLE` optionally supplies an http(s) or root-relative style URL, not a `mapbox://` URL. OpenFreeMap requires OpenStreetMap and [OpenMapTiles](https://openmaptiles.org/) attribution supplied by the style sources; keep these linked credits visible on desktop and mobile. No Mapbox renderer logo is required. Retain applicable OpenMapTiles [license and attribution notices](https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md) and any custom style/source notices; the renderer's BSD-3-Clause license does not replace data or service terms.

OSM and OpenFreeMap’s public services require no routing API key and offer no SLA. Styles, fonts, sprites and tiles are browser-direct requests to OSM, OpenFreeMap or the configured style’s providers. No offline basemaps are added, and the service worker does not cache or intercept basemap resources for offline use. `ORS_API_KEY` is server-only for hosted OpenRouteService cycling/hiking routing through the same-origin Vercel proxy; a missing key disables automatic routing, not the map, manual planning, saved routes or GPX. No Google or Apple map content is used.

The documented mode uses coordinates or map clicks/draggable pins only; address/place search APIs, paid geocoding and terrain services are not used. There is no replacement search provider; the server proxy is limited to routing.

## Routing and imported GPX elevations

New routes use [hosted OpenRouteService directions](https://openrouteservice.org/dev/#/api-docs/v2/directions/) profiles `cycling-regular` and `foot-hiking`, with the application’s unchanged 2–25 input-point limit. Requests are POST `https://api.heigit.org/openrouteservice/v2/directions/{profile}/geojson`, using `Accept: application/geo+json`, `Content-Type: application/json`, `Authorization: <API key>` and body `{ "coordinates": [[longitude, latitude], ...], "instructions": false, "elevation": false }`. The endpoint requires the GeoJSON response media type; `Accept: application/json` can return HTTP 406 (ORS code 2007). Responses are GeoJSON FeatureCollections containing LineStrings and distance/duration summaries. Geometry-derived statistics remain unchanged. Profiles are not certified gravel/trail access recommendations. The app routes triangular intermediate-point candidates, adjusts radius, and makes at most six calls across two orientations. Length and uniqueness are approximate; surface/access suitability is not guaranteed.

Terrain-RGB fetching, decoding, sampling and caching are entirely excluded. ORS directions request `elevation: false`; no route elevation enrichment is performed. ORS and legacy Mapbox routes hide ascent/descent statistics and the elevation chart, including old snapshots with sampled heights. Only imported GPX with complete heights at every track/route point and at least two samples retains elevation statistics/chart, including saved GPX snapshots. GPX with missing or partial heights hides these controls; existing heights are preserved for export, never filled or treated as zero. GPX height accuracy and redistribution permissions depend on the imported data’s source. Surface breakdown is unavailable.

IndexedDB version 2 cleanup retains supported `openrouteservice`, legacy `mapbox`, `gpx` and `manual` sources and removes unsupported retired-provider records. New online snapshots use `source: openrouteservice`; save, duplicate and reopen preserve source and exact geometry. ORS GPX exports credit openrouteservice and OpenStreetMap contributors, linking to [openrouteservice](https://openrouteservice.org/) and [OSM copyright](https://www.openstreetmap.org/copyright). Legacy Mapbox exports retain Mapbox/OSM attribution and their original provider terms. Manual and imported GPX exports do not claim routing-provider attribution. Provider results are not relicensed as ODbL data by this application. **Before publication independently verify current [ORS terms](https://openrouteservice.org/terms-of-service/), [restrictions](https://openrouteservice.org/restrictions/), account eligibility, commercial use, permanent storage, caching, GPX export/redistribution and attribution requirements.** Retained Mapbox snapshots remain subject to [Mapbox terms](https://www.mapbox.com/legal/tos) and [product terms](https://www.mapbox.com/legal/product-terms). Local-save/export decisions and provider migration do not grant redistribution rights.

## Privacy

Routes stay in local IndexedDB. The last map center/zoom/bearing/pitch, selected language and theme stay in localStorage. Translations and Manrope fonts are bundled locally; no translation services or font CDNs are contacted. First-visit starting regions use browser timezone/language without IP lookup, external inference services or automatic geolocation permission requests; they are not measured user locations. User-selected routing points go to the same-origin `/api/route` function, then to `https://api.heigit.org/openrouteservice` with the server-only key in the Authorization header. The browser does not receive the key. OpenRouteService receives routing coordinates and the proxy server’s network address; [ORS privacy policies](https://openrouteservice.org/privacy-policy/) apply. Basemap providers receive style/font/sprite/tile requests and the browser’s network address under their respective policies, without the routing key. No address/place searches or terrain requests are sent. Vercel Functions process routing coordinates transiently; the application adds no server-side route storage. Hosting access logs/privacy policies are the deployer’s responsibility. Optional location access occurs only when requested. No analytics, authentication, OAuth or cloud route synchronization are added. No Mapbox routing traffic is required; legacy Mapbox snapshots remain local.

**Deployment:** The server proxy keeps `ORS_API_KEY` out of browser requests and assets. Never commit actual keys; rotate keys previously published in builds. Configure Vercel Firewall rate limits for POST `/api/route` before public deployment and monitor daily/per-minute quotas in the [HeiGIT account dashboard](https://account.heigit.org/). Origin checks do not enforce an account-wide budget. Provider terms and attribution requirements still apply.

Review current hosted ORS quotas and restrictions before deployment; successful routing is not a production availability, future eligibility or unlimited-free-use guarantee. Browser request bounds and the five-minute/20-entry in-memory response cache are not account-wide usage controls. OpenFreeMap’s public basemap service has no SLA. No quota-management UI is provided. Successful requests and provider migration do not establish permanent storage, caching or GPX export/redistribution rights. Automated tests use synthetic responses and non-real keys and do not claim live provider or legal verification.
