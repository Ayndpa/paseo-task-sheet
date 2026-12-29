import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const TaskTypeSchema = z.enum(["feature", "bug", "feedback", "task"]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const TaskStatusSchema = z.enum(["todo", "in_progress", "done", "paused"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(["urgent", "high", "medium", "low"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskRecordKindSchema = z.enum([
  "progress",
  "resolution",
  "feedback",
  "note",
]);
export type TaskRecordKind = z.infer<typeof TaskRecordKindSchema>;

export const TaskTouchActionSchema = z.enum(["create", "read", "update", "record"]);
export type TaskTouchAction = z.infer<typeof TaskTouchActionSchema>;

export const TaskTouchSchema = z.object({
  agentId: z.string().min(1),
  agentTitle: z.string().default(""),
  workspaceId: z.string().nullable().default(null),
  action: TaskTouchActionSchema,
  at: z.string().min(1),
});
export type TaskTouch = z.infer<typeof TaskTouchSchema>;

export const TaskRecordSchema = z.object({
  id: z.string().min(1),
  kind: TaskRecordKindSchema,
  content: z.string().min(1),
  author: z.string().default("人工"),
  agentId: z.string().nullable().optional(),
  createdAt: z.string().min(1),
});
export type TaskRecord = z.infer<typeof TaskRecordSchema>;

export const TaskItemSchema = z.object({
  id: z.string().min(1),
  seq: z.number().int().positive(),
  type: TaskTypeSchema,
  title: z.string().min(1),
  description: z.string().default(""),
  source: z.string().default(""),
  project: z.string().default(""),
  workspaceId: z.string().nullable().default(null),
  agentId: z.string().nullable().default(null),
  lastTouched: TaskTouchSchema.nullable().default(null),
  touchedAgents: z.array(TaskTouchSchema).default([]),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  records: z.array(TaskRecordSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  completedAt: z.string().nullable().default(null),
});
export type TaskItem = z.infer<typeof TaskItemSchema>;

export const TaskCountsSchema = z.object({
  total: z.number().int().nonnegative(),
  open: z.number().int().nonnegative(),
  todo: z.number().int().nonnegative(),
  in_progress: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  paused: z.number().int().nonnegative(),
});
export type TaskCounts = z.infer<typeof TaskCountsSchema>;

export const TaskDocumentSchema = z.object({
  version: z.literal(1),
  nextSeq: z.number().int().positive(),
  tasks: z.array(TaskItemSchema),
});
export type TaskDocument = z.infer<typeof TaskDocumentSchema>;

export const TASK_TYPE_META: Record<TaskType, { label: string }> = {
  feature: { label: "需求" },
  bug: { label: "Bug" },
  feedback: { label: "反馈" },
  task: { label: "任务" },
};

export const TASK_STATUS_META: Record<TaskStatus, { label: string }> = {
  todo: { label: "待处理" },
  in_progress: { label: "进行中" },
  done: { label: "已完成" },
  paused: { label: "已搁置" },
};

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string }> = {
  urgent: { label: "紧急" },
  high: { label: "高" },
  medium: { label: "中" },
  low: { label: "低" },
};

export const TASK_RECORD_KIND_META: Record<TaskRecordKind, { label: string }> = {
  progress: { label: "处理进展" },
  resolution: { label: "完成记录" },
  feedback: { label: "客户补充" },
  note: { label: "备注" },
};

export const TASK_TOUCH_ACTION_META: Record<
  TaskTouchAction,
  { label: string; short: string }
> = {
  create: { label: "创建", short: "建" },
  read: { label: "读取", short: "读" },
  update: { label: "修改", short: "改" },
  record: { label: "记录", short: "记" },
};

export const listTasksRpc = defineRpc({
  name: "task-sheet.list",
  input: z.object({
    status: TaskStatusSchema.optional(),
    type: TaskTypeSchema.optional(),
    project: z.string().optional(),
    query: z.string().optional(),
  }),
  output: z.object({
    tasks: z.array(TaskItemSchema),
    counts: TaskCountsSchema,
    projects: z.array(z.string()),
    dataPath: z.string(),
  }),
});

export const createTaskRpc = defineRpc({
  name: "task-sheet.create",
  input: z.object({
    title: z.string().trim().min(1),
    type: TaskTypeSchema.default("feature"),
    description: z.string().optional(),
    source: z.string().optional(),
    project: z.string().optional(),
    workspaceId: z.string().nullable().optional(),
    agentId: z.string().nullable().optional(),
    status: TaskStatusSchema.default("todo"),
    priority: TaskPrioritySchema.default("medium"),
    initialRecord: z.string().optional(),
    recordAuthor: z.string().optional(),
  }),
  output: z.object({
    task: TaskItemSchema,
  }),
});

export const updateTaskRpc = defineRpc({
  name: "task-sheet.update",
  input: z.object({
    id: z.string().min(1),
    patch: z.object({
      title: z.string().trim().min(1).optional(),
      type: TaskTypeSchema.optional(),
      description: z.string().optional(),
      source: z.string().optional(),
      project: z.string().optional(),
      workspaceId: z.string().nullable().optional(),
      agentId: z.string().nullable().optional(),
      status: TaskStatusSchema.optional(),
      priority: TaskPrioritySchema.optional(),
    }),
  }),
  output: z.object({
    task: TaskItemSchema,
  }),
});

export const addRecordRpc = defineRpc({
  name: "task-sheet.add-record",
  input: z.object({
    taskId: z.string().min(1),
    content: z.string().trim().min(1),
    kind: TaskRecordKindSchema.default("progress"),
    author: z.string().optional(),
    agentId: z.string().nullable().optional(),
    markDone: z.boolean().optional(),
    nextStatus: TaskStatusSchema.optional(),
  }),
  output: z.object({
    task: TaskItemSchema,
    record: TaskRecordSchema,
  }),
});

export const deleteRecordRpc = defineRpc({
  name: "task-sheet.delete-record",
  input: z.object({
    taskId: z.string().min(1),
    recordId: z.string().min(1),
  }),
  output: z.object({
    task: TaskItemSchema,
  }),
});

export const deleteTaskRpc = defineRpc({
  name: "task-sheet.delete",
  input: z.object({
    id: z.string().min(1),
  }),
  output: z.object({
    deletedId: z.string(),
  }),
});

export const exportCsvRpc = defineRpc({
  name: "task-sheet.export-csv",
  input: z.object({
    status: TaskStatusSchema.optional(),
    type: TaskTypeSchema.optional(),
    project: z.string().optional(),
    query: z.string().optional(),
  }),
  output: z.object({
    filename: z.string(),
    csv: z.string(),
    rowCount: z.number().int().nonnegative(),
  }),
});

export const watchTasksSub = defineSubscription({
  name: "task-sheet.watch",
  input: z.object({}),
  event: z.object({
    revision: z.number().int().nonnegative(),
    counts: TaskCountsSchema,
    reason: z.string(),
  }),
});
