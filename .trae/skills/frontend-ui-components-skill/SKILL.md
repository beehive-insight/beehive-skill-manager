---
name: "frontend-ui-components-skill"
description: "Enforces simple UI component rules (Ant Design etc.) in packages/client-ui and generates patches to fix violations. Invoke when implementing/refactoring UI or when user asks to enforce frontend rules."
---

# Frontend UI Components Skill

## Scope

- Target codebase: `packages/client-ui`
- Target problems: simple, mechanical rule violations around UI components (Ant Design or other UI libs used in this repo)

## Source Of Truth

- Rules document: `.trae/skills/frontend-ui-components-skill/frontend-rules.md`
- If the user states a new UI rule, append it to the rules document first (keep it short and actionable), then apply it to code.

## What To Do When Invoked

1. Confirm target scope
   - Default to scanning `packages/client-ui/src/**/*.{ts,tsx}` unless user provides file paths.
2. Load the current rules
   - Read `.trae/skills/frontend-ui-components-skill/frontend-rules.md` and treat it as authoritative.
3. Find violations
   - Prefer repo-wide search for patterns that match the rules.
4. Produce a patch
   - Output a minimal patch that fixes violations while preserving behavior.
   - Do not introduce new dependencies.
   - Do not add code comments.
5. Validate
   - Run diagnostics after changes and ensure no new TypeScript/ESLint issues are introduced.

## Initial Rules (Built-in)

- Components: use named export (`export function ComponentName`), avoid `export default`
- Modal: use `destroyOnHidden` (avoid `destroyOnClose`)
- Alert: use `title` (avoid `message`)

## Output Expectations

- A short findings list (file + rule violated)
- A single consolidated patch (or a set of patches) to fix all violations
- A brief note if any case is ambiguous and needs user confirmation

## Examples

- “Scan client-ui and fix UI rule violations”
- “In this file, make Modal/Alert usage match our rules”
- “Add a new antd rule: X, then apply it across the project”
