---
description: 'Use when creating or changing Roamlet React/TypeScript UI, components, hooks, styles, localization, or route editor behavior.'
applyTo: 'client/src/**/*.ts,client/src/**/*.tsx,client/src/**/*.css,client/src/locales/*.json'
---

# React, TypeScript, and UI

Synced with `.cursor/rules/frontend.mdc`.

- Reuse [UI primitives](../../client/src/components/ui/) and `cn` from [lib/utils](../../client/src/lib/utils.ts). Style with the existing Tailwind v4 tokens. Do not add another component library or a parallel theme.
- Keep JSX declarative. Do not copy derived values into state. Put routing, GPX, and calculations in domain or services. New editor or workflow state belongs in an existing or new hook. Do not grow `App.tsx` with logic that a hook should own.
- Keep TypeScript strict. Validate unknown data at the boundary. Do not hide errors with `any`, an unjustified non-null assertion, or a double cast. Reuse domain types and represent mutually exclusive states explicitly.
- Use effects to synchronize with an external system. Clean up listeners, timers, and subscriptions. Keep effect dependencies honest; do not suppress `react-hooks` lint. Add `useMemo` or `useCallback` for a measured need, not by default.
- An older request must not overwrite a newer route, loading or error state, or toast. Cancellation and unmount are not user-visible errors. Retry stays explicit.
- User-visible copy goes through [i18n](../../client/src/i18n.ts). The `t('...')` argument is the English source string and the locale key. Add that key to both [en.json](../../client/src/locales/en.json) and [ru.json](../../client/src/locales/ru.json), including accessible names and errors. Keep `{{placeholders}}` identical in both values. Reuse the existing number and unit formatters. Do not inject HTML from translations or external data.
- Use semantic elements, accessible names, keyboard operation, visible focus, and the existing dialog focus management. Do not replace a button with a clickable `div`.
- Check the states the change can reach: mobile and desktop, light and dark, English and Russian, long copy, loading, empty, error, success, and disabled. Do not hide an essential action or map attribution to fix layout.
- Treat MapLibre as an external resource with its own lifecycle. Do not recreate the map on each render. Keep the existing worker setup, layer cleanup, and WebGL or network failure handling.
- Manual drawing must not call online routing. Imported and saved routes are snapshots. Replacing their geometry requires the existing confirmation flow. Automatic routes allow 100 stops, sent as Directions requests of at most 50 coordinates; manual drawing allows 2,000 points.
