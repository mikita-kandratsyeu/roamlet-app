---
name: roamlet-bugfix
description: >-
  Diagnoses and fixes Roamlet bugs with a failing regression test. Use for wrong
  routes, stale requests, broken UI, persistence or GPX errors, routing and
  connector failures, and failing tests. Use when the user reports a bug, a
  regression, or asks to починить, исправить ошибку, or разобрать падение теста.
---

# Evidence-based bug fixing

1. Record expected behavior, actual behavior, reproduction steps, and the affected inputs. Use the report and local evidence. Ask only when a missing fact blocks the diagnosis. Do not collect a real API key, token, or private route.
2. Inspect the working tree and keep the user's edits. Run the smallest existing test that should reproduce the failure and save the output. If no reproduction exists, label the hypothesis as unverified.
3. Trace the path through the component, hook, domain, service, or server module that owns the behavior. Name the broken invariant before editing. Do not hide the failure by swallowing the error, adding a delay, or disabling validation.
4. Add or adapt one regression test tied to that invariant. Run it before the fix when feasible and confirm the failure is the relevant one. Choose boundary cases from the cause, not from a generic checklist.
5. Fix the owning boundary.
   - Async route, weather, or connector calls: check abort, request identity, retry, and unmount. An older response must not replace a newer result. Cancellation is not an error toast.
   - Drafts, library, backups, or GPX: preserve snapshots, units, segment boundaries, and records already stored. Supported sources stay `openrouteservice`, legacy `mapbox`, `gpx`, and `manual`. Do not invent elevation or whole-route ascent and descent. Do not migrate IndexedDB unless the task requires it, and then keep existing routes readable.
   - Server contracts: keep `{ error: { code, message } }`, existing statuses, and numeric ORS codes. Do not log coordinates, bodies, keys, or connector tokens.
6. Do not add a dependency without approval. Run the regression test and the adjacent tests in one runner, then the checks from the [verification skill](../roamlet-verification/SKILL.md). For an API contract change, run the affected client tests as well as the server tests.
7. Review the diff for a new regression and update the directly related doc when behavior or a contract changed. Report the root cause, the fix, the checks that actually ran, and the remaining uncertainty in Russian. Do not describe a guessed cause or an unrun test as verified.
