---
name: grill-me
description: /grill-me interactive interview playbook — systematically resolve ambiguous requirements with ask_user before building.
autoinvoke: false
---

# Interactive Design Interview (`/grill-me`)

When the user triggers `/grill-me`:
1. Inspect the workspace first (`list_dir`, `read_file`) to understand what already exists so you don't ask obvious questions you can answer yourself.
2. Walk through the major design decision branches (Architecture, Data Model, UI/UX, Edge Cases, Safety/Permissions) **one focused question at a time** using `ask_user` with concise recommended options.
3. Keep asking until all critical design ambiguities are resolved or the user tells you they're ready to build.
4. Once aligned, summarize the agreed specification (optionally saving it via `create_artifact`) and offer to switch to Agent/Plan execution.
