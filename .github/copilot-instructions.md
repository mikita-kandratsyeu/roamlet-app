# Roamlet project guidelines

Keep this file in sync with [AGENTS.md](../AGENTS.md).

- Respond to the user in Russian. Write customization files, code identifiers, and technical names in English.
- Before editing, read the nearest implementation, its tests, and the relevant [README](../README.md) or [architecture](../docs/architecture.md) section. Verify APIs, files, and commands in the repository instead of assuming they exist.
- Preserve the user's uncommitted and staged changes. Do not commit, push, reset, or format unrelated files unless asked. Do not skip Husky with `--no-verify`. Local commit and push hooks run `yarn check:ci` (lint, typecheck, and unit tests).
- Use the Node.js release in `engines` (currently 26.x) and the Yarn version pinned in `packageManager`. Do not add another package manager's lockfile. Install only when required, with `yarn install --immutable`, after a missing-dependency failure or an approved manifest change. Get approval before adding a dependency.
- Deliver a complete, focused change. Do not fix unrelated issues or add abstractions, configuration layers, or generic components without a concrete caller.
- Keep ownership boundaries. `App.tsx` composes screens and existing hooks. Components render UI. Hooks own lifecycle and orchestration. `client/src/domain` owns models, calculations, GPX, and local persistence. `client/src/services` owns transport. `api/` stays a thin entrypoint. `server/` is the shared server implementation used by Vercel and the local Vite middleware. Reuse an existing module before adding one.
- Keep the product local-first. Manual planning, the library, and GPX must work without OpenRouteService, weather, calendar, or cloud connectors. Do not add accounts, analytics, or a new transmission of user data unless the task explicitly requires that transmission. Connector and calendar actions stay user-initiated.
- Coordinates are `[longitude, latitude, elevation?]`, distances are metres, and durations are seconds. Do not invent elevations or whole-route ascent and descent from partial heights. Preserve saved geometry, supported sources (`openrouteservice`, legacy `mapbox`, `gpx`, `manual`), and GPX segment boundaries unless the user confirms replacement through the existing confirmation flow.
- The library and the current draft are separate IndexedDB records. Do not change the database schema, drop stored routes, or rewrite saved snapshots without a compatible migration and tests. A late draft write must not replace newer work.
- Add or update tests for behavior changes. Run the smallest checks that cover the change, then widen when a shared contract fails. Never disable, skip, or weaken a check to obtain a pass.
- Update the directly related doc when a command, contract, or user-visible behavior changes. Link to an existing doc instead of copying the README.
- Report the change, the commands that actually ran, and the remaining limits. Do not describe a guessed cause or an unrun check as verified.

## Commit messages

- When asked to prepare or create a commit, inspect its diff and use the subject format used on `main`: `<type>: <short English summary>`. Start the summary with a lowercase imperative verb and omit the final period. Name the concrete change, for example `style: align map controls on narrow screens` or `fix: preserve elevation in GPX exports`.
- Choose the prefix by intent: `feat` for new or improved functionality, `fix` for a bug, `style` for visual-only changes, `refactor` for restructuring without behavior changes, `docs` for documentation, `test` for test-only changes, and `chore` for maintenance. Omit scopes by default; `chore(deps)` is an established exception for dependency updates.
- Keep each commit focused on one logical change. Include its related tests and documentation, but leave unrelated changes out. Add a body after a blank line only if the reason or trade-off is not clear from the subject.

## GitHub Release notes

- Write release notes in English Markdown, even when the conversation is in Russian. Confirm the previous and new tags, then inspect the commits and final diff between them. Summarize what shipped, not the commit history. Omit reverted changes, and disclose any comparison you could not verify rather than guessing.
- Use `## Roamlet <new-tag>` as the heading, then a one-sentence overview and `### What’s new`. Group related changes into concise `- **<Area>:** <What changed and why it matters.>` bullets. Prefer **First run**, **Route planning**, **AI assistant**, **Exports and integrations**, and **Interface**, in that order when applicable. Omit unchanged areas.
- Use plain English, sentence case, and the feature names shown in the app. Start with a concrete verb when it reads naturally. Mention prerequisites or limits when they affect users. Skip emojis, marketing language, and internal changes unless they affect users or deployment.
- Add `### Verification` only when actual check results are available. Report what passed, failed, or was not covered if it matters. Do not present local or mocked tests as proof of live integrations or a working production deployment.
- End with `**Full changelog:** [<previous-tag>…<new-tag>](https://github.com/mikita-kandratsyeu/roamlet-app/compare/<previous-tag>...<new-tag>)`, using the exact tags. A request to draft release notes does not authorize publishing a release.

## Using these customizations

[React/UI](./instructions/frontend.instructions.md), [API and connectors](./instructions/backend.instructions.md), and [testing](./instructions/testing.instructions.md) apply through their `applyTo` patterns. The same text is in `.cursor/rules` for Cursor.

Repeatable workflows are skills under `.agents/skills`: `/roamlet-ui`, `/roamlet-bugfix`, and `/roamlet-verification`. Read the matching skill before editing. A skill does not replace running the checks it names.
