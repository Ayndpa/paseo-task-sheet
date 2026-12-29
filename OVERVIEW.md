Task Sheet adds an Excel-style global task table to Paseo for tracking customer requirements, bug reports, feedback, and engineering tasks alongside their completion records.

## How it works

All tasks, completion records, and session links are stored locally on the daemon host at `$PASEO_HOME/plugin-data/paseo-task-sheet/tasks.json`. A sidebar entry shows the live open task count and opens the full-screen table view with inline editing, status and priority cycling, search and filtering, a split detail panel with a completion-record timeline, and UTF-8 CSV export.

Through the `agent.open.before` lifecycle hook, the plugin automatically attaches six tools (`task_sheet_create`, `task_sheet_list`, `task_sheet_get`, `task_sheet_update`, `task_sheet_add_record`, and `task_sheet_delete`) and a short usage hint to every interactive Paseo agent. You can paste a customer request or bug report into any agent chat and ask it to log or update tasks directly. Whenever an agent reads, creates, updates, or appends a record to a task, the plugin records that session so you can jump back to the last conversation in one click from the table or detail panel.

## Setup

- Paseo 0.22.4 or later with plugins enabled on macOS, Linux, or Windows.
- Agent tool injection enabled in Paseo (`daemon.tools.enabled`, on by default) for agents to call `task_sheet_*` tools.
- No accounts, API keys, external runtimes, or additional packages are required.

## Capabilities, data access, and limitations

- Adds a global sidebar item, full-screen table view, Command Center entry, and `/task` workspace slash command.
- Reads and writes only its own JSON file inside `$PASEO_HOME/plugin-data/paseo-task-sheet/` and queries agent titles through the Paseo SDK to label linked conversations.
- Makes no direct network requests. However, task content passed through `task_sheet_*` tool inputs, tool results, and the appended system prompt hint is sent by Paseo to the agent provider you select for each session.
- Does not modify repository files or run shell commands.
