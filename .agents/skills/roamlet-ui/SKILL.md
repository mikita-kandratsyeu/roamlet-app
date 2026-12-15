---
name: roamlet-ui
description: >-
  Implements or refines Roamlet React/TypeScript UI: components, planner layout,
  dialogs, map controls, accessibility, responsive behavior, and English/Russian
  copy. Use when adding or changing interface behavior, localization, styles, or
  when the user asks to поправить интерфейс, вёрстку, диалог, или тексты.
---

# Implement a UI change

1. State the requested behavior and the acceptance criteria. Ask only when the interaction or the scope is ambiguous. Do not invent a product requirement.
2. Read the affected component, the hook or domain module it uses, and the nearby tests. Read [frontend instructions](../../../.github/instructions/frontend.instructions.md). Search `client/src/components/ui`, existing locale keys, and nearby layout before adding a control or a class.
3. Put the change at the smallest ownership boundary. Calculations and network calls stay out of JSX. Do not duplicate state that a hook or domain module already owns. Do not add workflow logic to `App.tsx`. Keep manual planning, the library, and GPX usable offline.
4. Implement the whole interaction. Include the loading, empty, error, success, disabled, and retry states that this flow can reach. Preserve cancellation, keyboard operation, and dialog focus. Replacing saved or imported geometry still goes through the existing confirmation.
5. Add copy as the English string passed to `t('...')`, then add that same key to `client/src/locales/en.json` and `client/src/locales/ru.json`. Match every `{{placeholder}}`. Check long text, accessible names, desktop and mobile layout, and light and dark theme with the existing tokens.
6. Add a focused behavior test. When the change adds or edits locale keys, include `src/i18n.test.ts`. For layout or map controls, also select the relevant browser or standalone layout check from the [verification skill](../roamlet-verification/SKILL.md). Use browser tools when they are available. Do not claim a visual check that was not performed.
7. Review the diff for unrelated edits, a new dependency, a production fixture fallback, and dropped map or routing attribution. Report the result, the checks that actually ran, and any unverified state in Russian.
