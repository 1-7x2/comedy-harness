---
name: obsidian-notes
description: Create, extend, search and link notes in the user's Obsidian vault with the note_* tools, in real Obsidian Markdown (frontmatter tags and created date, [[wikilinks]], callouts).
autoinvoke: false
---

# Obsidian notes

The user's Obsidian vault is a folder of Markdown files. Comedy Harness knows which folder it is (Settings → Obsidian, or the project's own vault), so you never pass a vault path. Every path is checked to stay inside the vault, names are made safe for Windows and for links, and an existing note is never replaced unless the user chose that.

When no vault is connected, Comedy Harness looks up the vaults the Obsidian app has on the user's PC by itself: Obsidian's own vault list, whatever the folders are called and on any drive. A folder that merely has a `.obsidian` folder in it is not a vault Obsidian knows, so it is never offered. If the list is empty, it asks REA to read the installed Obsidian app to learn where it keeps that list now, and looks again. A note tool's error then says what was found:
- vaults found: ask the user which one to use (only those);
- Obsidian not installed: ask the user to install it first (obsidian.md). You may offer to install it with `winget install --id Obsidian.Obsidian -e` (about 340 MB), only after they say yes; the Download Guard asks them too;
- Obsidian installed but no vault: ask the user to create one first (in Obsidian, "Create new vault"), then try again.

## Tools

| Tool | Use it to | Main arguments |
|---|---|---|
| `note_folders` | see the folders, how many notes each holds, and where new notes go | none |
| `note_search` | find notes by words in the name or text, or by tag | `query` (`"basil"` or `"#garden"`) |
| `note_read` | read one note | `note` (name or path) |
| `note_create` | make a new note | `title`, `content`, optional `folder`, `tags`, `links`, `if_exists` |
| `note_append` | add text to the end of a note, or under one of its headings | `note`, `content`, optional `heading` |
| `note_edit` | change a note that is there: correct a text in it, set a property, rename, move or delete it (links in other notes follow a new name) | `action`, `note`, and `old_text` + `new_text`, `property` + `value`, `to`, or `folder` |
| `note_link` | link two existing notes (both ways by default) under `## Related` | `from`, `to`, optional `both` |

Never use `write_file`, `edit_file` or `create_artifact` for notes.

## Obsidian conventions

- **Frontmatter and title are added for you.** `note_create` writes the YAML block (`tags`, `created: YYYY-MM-DD`) and the `# Title` line. Pass only the body in `content`.
- **Body:** `##` headings for sections, short paragraphs, `-` lists, `- [ ]` for tasks. Keep it scannable.
- **Callouts** for the key point:
  ```
  > [!tip] Ready to bake
  > It doubles within 4 to 8 hours.
  ```
  Types: `note`, `tip`, `info`, `warning`, `example`, `question`, `quote`.
- **Links:** `[[Note name]]`, or `[[Note name|shown text]]`. Link only notes that exist (check with `note_search`); `note_create` drops `links` it can't find.
- **Tags:** 2 to 5, lowercase, words joined with hyphens, no `#` in the `tags` list (`#tag` inside the text also works).
- **Names:** 2 to 6 plain words. The characters `\ / : * ? " < > | # ^ [ ]` are removed.

## Rules

1. If the request has no topic ("make a note"), ask what it should be about in one short question.
2. If it is unclear which note is meant, run `note_search` and ask the user to pick.
3. To add to a note use `note_append`; to correct, rename, move or delete one use `note_edit`. Never recreate a note to edit it.
4. If `note_create` answers that the name is taken, ask the user: add to it, save a new note next to it, or replace it. Then call `note_create` again with `if_exists` set to `append`, `new` or `replace`.
5. Write real, accurate content. Don't invent facts, numbers, quotes or sources.
6. Afterwards say in one or two sentences what was saved and where. Don't paste the note again; the app shows a card with Open in Obsidian.
7. A project's own notes (`<Name> - Project Context`, `Log YYYY-MM-DD`, `Working With Me` in its folder) are kept by Comedy Harness after every job. Don't write those logs yourself; read them when you need more than the brief in your prompt.
8. Never touch a folder named "DO NOT READ" (or similar). The tools refuse it anyway.

## Worked example

User: *Make a note about sourdough starters and link it to my Baking note.*

1. `note_search {"query": "Baking"}` finds `Recipes/Baking.md`.
2. `note_create`:
   ```json
   {
     "title": "Sourdough Starter",
     "folder": "Recipes",
     "tags": ["baking", "sourdough"],
     "links": ["Baking"],
     "content": "## Feeding\n- Feed equal weights of flour, water and starter once a day.\n- Keep it at room temperature, loosely covered.\n\n## Signs it is ready\n- Bubbles all through, a mild sour smell.\n\n> [!tip] Ready to bake\n> It doubles within 4 to 8 hours of a feed."
   }
   ```
3. The saved file `Recipes/Sourdough Starter.md`:
   ```markdown
   ---
   tags:
     - baking
     - sourdough
   created: 2026-11-17
   ---

   # Sourdough Starter

   ## Feeding
   - Feed equal weights of flour, water and starter once a day.
   ...

   ## Related

   - [[Baking]]
   ```
4. Reply: "Saved **Sourdough Starter** in Recipes, tagged #baking and #sourdough, linked to Baking."

## Slash command

`/note topic` makes a note; `/note add "text" to Note name`, `/note link A and B`, `/note search word` do the rest. `/vault` opens Settings → Obsidian.
