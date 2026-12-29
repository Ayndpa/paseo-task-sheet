# Paseo Task Sheet (`paseo-task-sheet`)

An Excel-style global task table plugin for [Paseo](https://paseo.sh), built for tracking customer requirements, bug reports, feedback, and engineering tasks with completion records and automatic agent tool injection.

## Features

- **Global Sidebar Sheet**: Always-accessible table view in the Paseo sidebar with a live open-task badge.
- **Spreadsheet-Style Editing**: Inline editing for customer/source and project, one-click cycling for type, status, and priority, multi-facet filtering, sorting, and UTF-8 BOM CSV export (Excel-friendly).
- **Completion Record Timeline**: Every task keeps its full original requirement/feedback text plus an ordered timeline of progress updates, resolutions, customer notes, and timestamps.
- **Automatic Tools for Every Agent**: Injects `task_sheet_create`, `task_sheet_list`, `task_sheet_get`, `task_sheet_update`, `task_sheet_add_record`, and `task_sheet_delete` into every interactive Paseo agent via `agent.open.before`—paste customer feedback to any agent to log or update tasks.
- **Last-Touched Session Jump**: Both read and write tool calls automatically record the active conversation so you can jump back to the last session (or earlier sessions) in one click.
- **Bilingual UI**: Automatically follows Paseo's language setting (English and Simplified Chinese).

## Installation

Install directly from GitHub:

```bash
paseo plugin install github:Ayndpa/paseo-task-sheet
```

Or install from a local clone:

```bash
git clone https://github.com/Ayndpa/paseo-task-sheet.git
cd paseo-task-sheet
npm install
npm run typecheck
paseo plugin install "$PWD"
```

## Development

```bash
npm install
npm run typecheck
paseo plugin reload paseo-task-sheet
```

## License

MIT
