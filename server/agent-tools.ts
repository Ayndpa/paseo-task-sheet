import path from "node:path";
import {
  defineAgentTool,
  type AgentToolContext,
  type AgentToolDefinition,
} from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  TASK_PRIORITY_META,
  TASK_RECORD_KIND_META,
  TASK_STATUS_META,
  TASK_TYPE_META,
  TaskPrioritySchema,
  TaskRecordKindSchema,
  TaskStatusSchema,
  TaskTypeSchema,
  type TaskItem,
} from "../shared/schema";
import type { TaskSheetStore, TouchActor } from "./store";

export const AGENT_PROMPT_HINT = [
  "You have access to Paseo's global Task Sheet tools (`task_sheet_create`, `task_sheet_list`, `task_sheet_get`, `task_sheet_update`, `task_sheet_add_record`, `task_sheet_delete`).",
  "When the user pastes a customer requirement, bug report, or feedback and asks you to log/create a task, call `task_sheet_create` with a concise title, the original feedback in `description`, the customer/source if mentioned, and appropriate `type` (`feature`/`bug`/`feedback`/`task`).",
  "When looking up a specific task's details or history, call `task_sheet_get` (reading or updating a task automatically links this conversation so the user can jump back to it from the sheet).",
  "When you finish working on a tracked task or make key progress, call `task_sheet_add_record` with a clear summary of what was changed/verified (and set `markDone: true` if completed).",
].join(" ");

function inferProjectFromCwd(cwd: string): string {
  const normalized = cwd.replace(/[\\/]+$/, "");
  if (!normalized) return "";
  if (/[\\/]\.paseo[\\/]workspaces[\\/]/i.test(normalized)) {
    return "";
  }
  return path.basename(normalized);
}

function summarizeTask(task: TaskItem) {
  const lastRecord = task.records[task.records.length - 1] ?? null;
  return {
    id: task.id,
    seq: `#${task.seq}`,
    type: task.type,
    typeLabel: TASK_TYPE_META[task.type].label,
    title: task.title,
    source: task.source,
    project: task.project,
    status: task.status,
    statusLabel: TASK_STATUS_META[task.status].label,
    priority: task.priority,
    priorityLabel: TASK_PRIORITY_META[task.priority].label,
    recordCount: task.records.length,
    latestRecord: lastRecord
      ? `[${TASK_RECORD_KIND_META[lastRecord.kind].label}] ${lastRecord.content}`
      : "",
    lastTouched: task.lastTouched,
    createdAt: task.createdAt,
    completedAt: task.completedAt,
  };
}

async function resolveTouchActor(context: AgentToolContext): Promise<TouchActor> {
  let title = context.agent.title?.trim() ?? "";
  if (!title) {
    try {
      const refreshed = await context.paseo.agents.ref(context.agent.id).refresh();
      title = refreshed?.agent.title?.trim() ?? "";
    } catch {
      // Ignore refresh failures; fall back to provider label in UI
    }
  }
  return {
    agentId: context.agent.id,
    agentTitle: title || context.agent.provider,
    workspaceId: context.agent.workspaceId,
  };
}

function agentAuthorName(actor: TouchActor): string {
  if (actor.agentTitle) return `Agent (${actor.agentTitle.slice(0, 24)})`;
  return "Agent";
}

export function createTaskSheetTools(store: TaskSheetStore): AgentToolDefinition[] {
  const createTool = defineAgentTool({
    name: "task_sheet_create",
    title: "Create Task Sheet Row",
    description:
      "Create a new task row in the user's global Paseo Task Sheet (for customer requirements, bug reports, feedback, or engineering tasks). Automatically links this conversation for one-click jump.",
    input: z.object({
      title: z.string().trim().min(1).describe("Concise task title"),
      type: TaskTypeSchema.default("feature").describe(
        "Task category: feature (需求), bug (Bug), feedback (反馈), or task (任务)",
      ),
      description: z
        .string()
        .optional()
        .describe("Full customer requirement, bug report, or background context"),
      source: z
        .string()
        .optional()
        .describe("Customer name, group, or reporter who raised this item"),
      project: z
        .string()
        .optional()
        .describe("Project name; omit to infer from current workspace"),
      priority: TaskPrioritySchema.default("medium").describe(
        "Priority: urgent, high, medium, low",
      ),
      status: TaskStatusSchema.default("todo").describe(
        "Initial status: todo, in_progress, done, paused",
      ),
      initialRecord: z
        .string()
        .optional()
        .describe("Optional initial note or progress log"),
    }),
    async execute(input, context) {
      const actor = await resolveTouchActor(context);
      const project = input.project?.trim() || inferProjectFromCwd(context.agent.cwd);
      const task = await store.create({
        title: input.title,
        type: input.type,
        description: input.description,
        source: input.source,
        project,
        workspaceId: context.agent.workspaceId,
        agentId: context.agent.id,
        status: input.status,
        priority: input.priority,
        initialRecord: input.initialRecord,
        recordAuthor: agentAuthorName(actor),
        touch: actor,
      });
      return {
        text: `已创建任务 #${task.seq}（${TASK_TYPE_META[task.type].label} / ${TASK_PRIORITY_META[task.priority].label}）：${task.title}`,
        structuredContent: { task: summarizeTask(task) },
      };
    },
  });

  const getTool = defineAgentTool({
    name: "task_sheet_get",
    title: "Get Task Sheet Row Details",
    description:
      "Read a single task row's full description, metadata, and all completion records by id or sequence number (e.g. 1 or '#1'). Records this conversation as the last session that touched the task.",
    input: z.object({
      taskRef: z
        .union([z.string().min(1), z.number().int().positive()])
        .describe("Task id or sequence number such as 1 or '#1'"),
    }),
    async execute(input, context) {
      try {
        const actor = await resolveTouchActor(context);
        const task = await store.get(input.taskRef, actor);
        const recordsText =
          task.records.length > 0
            ? task.records
                .map(
                  (r) =>
                    `- [${TASK_RECORD_KIND_META[r.kind].label} · ${r.author} · ${r.createdAt}] ${r.content}`,
                )
                .join("\n")
            : "（暂无完成记录）";
        return {
          text: [
            `#${task.seq} [${TASK_STATUS_META[task.status].label}/${TASK_TYPE_META[task.type].label}/${TASK_PRIORITY_META[task.priority].label}] ${task.title}`,
            task.source ? `客户/来源: ${task.source}` : null,
            task.project ? `所属项目: ${task.project}` : null,
            task.description ? `需求/反馈详情:\n${task.description}` : null,
            `完成记录 (${task.records.length}):\n${recordsText}`,
          ]
            .filter(Boolean)
            .join("\n"),
          structuredContent: { task },
        };
      } catch (error) {
        return {
          isError: true,
          text: error instanceof Error ? error.message : String(error),
        };
      }
    },
  });

  const listTool = defineAgentTool({
    name: "task_sheet_list",
    title: "List Task Sheet Rows",
    description:
      "List or search tasks in the user's global Paseo Task Sheet. Filter by status, type, project, or keyword. Automatically records this conversation as having read the matched tasks.",
    input: z.object({
      status: TaskStatusSchema.optional().describe("Filter by status"),
      type: TaskTypeSchema.optional().describe("Filter by type"),
      project: z.string().optional().describe("Filter by exact project name"),
      query: z
        .string()
        .optional()
        .describe("Search across #seq, title, description, source, project, and records"),
      includeDone: z
        .boolean()
        .default(true)
        .describe("Include completed tasks when status is not specified"),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    async execute(input, context) {
      const result = await store.list({
        status: input.status,
        type: input.type,
        project: input.project,
        query: input.query,
      });
      const filtered =
        !input.status && !input.includeDone
          ? result.tasks.filter((t) => t.status !== "done")
          : result.tasks;
      const sliced = filtered.slice(0, input.limit);

      if (sliced.length > 0) {
        const actor = await resolveTouchActor(context);
        await store.touchMany(
          sliced.map((t) => t.id),
          actor,
          "read",
        );
      }

      const items = sliced.map(summarizeTask);
      const lines = items.map(
        (item) =>
          `${item.seq} [${item.statusLabel}/${item.typeLabel}/${item.priorityLabel}] ${item.title}${
            item.source ? ` (来源: ${item.source})` : ""
          }${item.project ? ` [${item.project}]` : ""}${
            item.latestRecord ? ` — 最新记录: ${item.latestRecord}` : ""
          }`,
      );
      return {
        text:
          items.length > 0
            ? `共 ${filtered.length} 条任务（显示前 ${items.length} 条）：\n${lines.join("\n")}`
            : "当前没有匹配的任务。",
        structuredContent: {
          total: filtered.length,
          counts: result.counts,
          tasks: items,
        },
      };
    },
  });

  const updateTool = defineAgentTool({
    name: "task_sheet_update",
    title: "Update Task Sheet Row",
    description:
      "Update fields of an existing task row by id or sequence number (e.g. '1', '#1', or 'tsk_xxx'). Records this conversation as the last session that touched the task.",
    input: z.object({
      taskRef: z
        .union([z.string().min(1), z.number().int().positive()])
        .describe("Task id or sequence number such as 1 or '#1'"),
      title: z.string().trim().min(1).optional(),
      type: TaskTypeSchema.optional(),
      description: z.string().optional(),
      source: z.string().optional(),
      project: z.string().optional(),
      status: TaskStatusSchema.optional(),
      priority: TaskPrioritySchema.optional(),
    }),
    async execute(input, context) {
      try {
        const actor = await resolveTouchActor(context);
        const task = await store.update(
          input.taskRef,
          {
            title: input.title,
            type: input.type,
            description: input.description,
            source: input.source,
            project: input.project,
            status: input.status,
            priority: input.priority,
          },
          actor,
        );
        return {
          text: `已更新任务 #${task.seq}（${TASK_STATUS_META[task.status].label}）：${task.title}`,
          structuredContent: { task: summarizeTask(task) },
        };
      } catch (error) {
        return {
          isError: true,
          text: error instanceof Error ? error.message : String(error),
        };
      }
    },
  });

  const addRecordTool = defineAgentTool({
    name: "task_sheet_add_record",
    title: "Add Task Completion or Progress Record",
    description:
      "Append a progress or completion record to a task row (e.g., root cause, changes made, verification result). Optionally mark the task as done in the same call.",
    input: z.object({
      taskRef: z
        .union([z.string().min(1), z.number().int().positive()])
        .describe("Task id or sequence number such as 1 or '#1'"),
      content: z
        .string()
        .trim()
        .min(1)
        .describe("Detailed progress or completion record"),
      kind: TaskRecordKindSchema.default("progress").describe(
        "Record type: progress (处理进展), resolution (完成记录), feedback (客户补充), note (备注)",
      ),
      markDone: z
        .boolean()
        .default(false)
        .describe("Set true to also mark the task status as done"),
      nextStatus: TaskStatusSchema.optional().describe(
        "Optional explicit status transition (overrides markDone)",
      ),
    }),
    async execute(input, context) {
      try {
        const actor = await resolveTouchActor(context);
        const { task, record } = await store.addRecord({
          taskRef: input.taskRef,
          content: input.content,
          kind: input.markDone && input.kind === "progress" ? "resolution" : input.kind,
          author: agentAuthorName(actor),
          agentId: context.agent.id,
          markDone: input.markDone,
          nextStatus: input.nextStatus,
          touch: actor,
        });
        return {
          text: `已为任务 #${task.seq} 追加${TASK_RECORD_KIND_META[record.kind].label}（当前状态：${TASK_STATUS_META[task.status].label}）。`,
          structuredContent: { task: summarizeTask(task), record },
        };
      } catch (error) {
        return {
          isError: true,
          text: error instanceof Error ? error.message : String(error),
        };
      }
    },
  });

  const deleteTool = defineAgentTool({
    name: "task_sheet_delete",
    title: "Delete Task Sheet Row",
    description: "Permanently delete a task row by id or sequence number (e.g. 1 or '#1').",
    input: z.object({
      taskRef: z
        .union([z.string().min(1), z.number().int().positive()])
        .describe("Task id or sequence number such as 1 or '#1'"),
    }),
    async execute(input) {
      try {
        const deletedId = await store.delete(input.taskRef);
        return {
          text: `已删除任务 ${String(input.taskRef)} (${deletedId})。`,
          structuredContent: { deletedId },
        };
      } catch (error) {
        return {
          isError: true,
          text: error instanceof Error ? error.message : String(error),
        };
      }
    },
  });

  return [createTool, getTool, listTool, updateTool, addRecordTool, deleteTool];
}
