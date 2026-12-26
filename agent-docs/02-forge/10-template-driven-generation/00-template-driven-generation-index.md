# Template-driven generation

- **Scope:** Finish Structogen with every generated file produced from a template file in one template language; built-in templates ship with the product and consumers can edit, override or replace them.
- **Keywords:** templates, template language, Liquid, template set, override, eject, core engine, CLI, desktop, built-in generators
- **Status:** forge: active
- **Updated:** 2026-12-26
- **Sources:** owner brief (Discord message 1580748195875790880)
- **Sign-off:** commencement 2026-12-11, owner message 1580748195875790880 ("take over the project and finish it"; templates and a template language are the main change). Design choices confirmed 2026-12-26 (question `q-2026-12-19-structogen-01`). Acceptance pending.

## Goal

A working Structogen: JSON Schemas in, class files out for C#, TypeScript, JavaScript, Python, Java and C++, from the CLI and the desktop app, through one engine that renders template sets.

## Reading guide

1. [Template system design](10-template-system-design.md): the binding contracts every implementer follows.
2. [Delivery plan](20-delivery-plan.md): branch order, ownership and done-checks.
3. [Defaulted decisions](30-defaulted-decisions.md): the Orchestrator's design choices, all confirmed by the owner.
4. [Progress](40-progress.md): the single status source.
