---
name: schedule-automation
description: Set up a recurring automation (a prompt Comedy Harness runs on a schedule, like "every morning summarize my notes") with schedule_task, asking one thing at a time.
autoinvoke: true
---

# Scheduled automations

An automation is a prompt Comedy Harness runs by itself on a schedule while the app is open. Each run starts a **fresh chat** with no memory of earlier runs. The user sees and edits them under **Automations** in the sidebar.

## What you need (ask only for what is missing, one question at a time)

1. **How often.** `schedule_task` accepts `every`: `15`, `30`, `60` or `360` (minutes), or `daily`. Use `ask_user` with those as options.
2. **When**, only for `daily`: a time as `HH:MM` in 24-hour form (`09:00`, `17:30`). It is the computer's local time.
3. **What it should do**, in the user's words. Ask this as a plain question, it is open-ended.

Anything else (a weekly schedule, a specific weekday) is not supported: say so and offer `daily` instead.

## Writing the prompt

Each run has no memory, so write a prompt that stands on its own:
- what to look at (a folder, a website, the user's notes vault), with full paths or addresses;
- what to do with it;
- what the answer should look like ("five bullet points, newest first").

Example: *"Read the files changed in the last 24 hours in C:\Projects\shop and list them with one line each about what changed. If nothing changed, say so in one sentence."*

## Creating it

`schedule_task {"name": "Morning project summary", "prompt": "…", "every": "daily", "time": "08:30"}`

Then tell the user the name, the schedule in plain words ("every day at 8:30"), and that it only runs while Comedy Harness is open. Offer to run the prompt once now so they can see what it produces.
