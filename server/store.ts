import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  TASK_PRIORITY_META,
  TASK_RECORD_KIND_META,
  TASK_STATUS_META,
  TASK_TOUCH_ACTION_META,
  TASK_TYPE_META,
  TaskDocumentSchema,
  type TaskCounts,
  type TaskDocument,
  type TaskItem,
  type TaskPriority,
  type TaskRecord,
  type TaskRecordKind,
  type TaskStatus,
  type TaskTouch,
  type TaskTouchAction,
  type TaskType,
} from "../shared/schema";

const MAX_TOUCHED_HISTORY = 6;

export interface ChangeEvent {
  revision: number;
  counts: TaskCounts;
  reason: string;
}

export type ChangeListener = (event: ChangeEvent) => void;

export interface ListTasksFilter {
  status?: TaskStatus;
  type?: TaskType;
  project?: string;
  query?: string;
}

export interface TouchActor {
  agentId: string;
  agentTitle?: string | null;
  workspaceId?: string | null;
}

export interface CreateTaskInput {
  title: string;
  type?: TaskType;
  description?: string;
  source?: string;
  project?: string;
  workspaceId?: string | null;
  agentId?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  initialRecord?: string;
  recordAuthor?: string;
  touch?: TouchActor;
}

export interface UpdateTaskPatch {
  title?: string;
  type?: TaskType;
  description?: string;
  source?: string;
  project?: string;
  workspaceId?: string | null;
  agentId?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
}

export interface AddRecordInput {
  taskRef: string | number;
  content: string;
  kind?: TaskRecordKind;
  author?: string;
  agentId?: string | null;
  markDone?: boolean;
  nextStatus?: TaskStatus;
  touch?: TouchActor;
}

export function resolvePaseoHome(): string {
  return process.env.PASEO_HOME || path.join(homedir(), ".paseo");
}

export function resolveDataFilePath(): string {
  return path.join(resolvePaseoHome(), "plugin-data", "paseo-task-sheet", "tasks.json");
}

export function computeCounts(tasks: readonly TaskItem[]): TaskCounts {
  let todo = 0;
  let in_progress = 0;
  let done = 0;
  let paused = 0;
  for (const task of tasks) {
    if (task.status === "todo") todo += 1;
    else if (task.status === "in_progress") in_progress += 1;
    else if (task.status === "done") done += 1;
    else if (task.status === "paused") paused += 1;
  }
  return {
    total: tasks.length,
    open: todo + in_progress,
    todo,
    in_progress,
    done,
    paused,
  };
}

export function filterTasks(tasks: readonly TaskItem[], filter: ListTasksFilter): TaskItem[] {
  const q = filter.query?.trim().toLowerCase();
  const project = filter.project?.trim().toLowerCase();
  return tasks.filter((task) => {
    if (filter.status && task.status !== filter.status) return false;
    if (filter.type && task.type !== filter.type) return false;
    if (project && task.project.trim().toLowerCase() !== project) return false;
    if (q) {
      const seqStr = `#${task.seq}`;
      const recordText = task.records.map((r) => r.content).join(" ");
      const haystack = [
        seqStr,
        String(task.seq),
        task.title,
        task.description,
        task.source,
        task.project,
        task.lastTouched?.agentTitle ?? "",
        recordText,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function mergeTouch(
  existingHistory: readonly TaskTouch[],
  actor: TouchActor,
  action: TaskTouchAction,
  at: string,
): { lastTouched: TaskTouch; touchedAgents: TaskTouch[] } {
  const existingForAgent = existingHistory.find((entry) => entry.agentId === actor.agentId);
  const title = actor.agentTitle?.trim() || existingForAgent?.agentTitle || "";
  const workspaceId =
    actor.workspaceId !== undefined
      ? actor.workspaceId
      : (existingForAgent?.workspaceId ?? null);
  const touch: TaskTouch = {
    agentId: actor.agentId,
    agentTitle: title,
    workspaceId,
    action,
    at,
  };
  const rest = existingHistory.filter((entry) => entry.agentId !== actor.agentId);
  return {
    lastTouched: touch,
    touchedAgents: [touch, ...rest].slice(0, MAX_TOUCHED_HISTORY),
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatIsoLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function buildCsv(tasks: readonly TaskItem[]): string {
  const headers = [
    "编号",
    "类型",
    "标题",
    "需求/反馈详情",
    "客户/来源",
    "所属项目",
    "状态",
    "优先级",
    "完成记录",
    "上次接触对话",
    "创建时间",
    "完成时间",
    "更新时间",
  ];
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const task of tasks) {
    const recordsText = task.records
      .map(
        (r) =>
          `[${formatIsoLocal(r.createdAt)} ${TASK_RECORD_KIND_META[r.kind].label}/${r.author}] ${r.content}`,
      )
      .join("\n");
    const lastSession = task.lastTouched
      ? `${task.lastTouched.agentTitle || task.lastTouched.agentId} (${
          TASK_TOUCH_ACTION_META[task.lastTouched.action].label
        } ${formatIsoLocal(task.lastTouched.at)})`
      : "";
    const row = [
      `#${task.seq}`,
      TASK_TYPE_META[task.type].label,
      task.title,
      task.description,
      task.source,
      task.project,
      TASK_STATUS_META[task.status].label,
      TASK_PRIORITY_META[task.priority].label,
      recordsText,
      lastSession,
      formatIsoLocal(task.createdAt),
      formatIsoLocal(task.completedAt),
      formatIsoLocal(task.updatedAt),
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export class TaskSheetStore {
  private readonly filePath: string;
  private document: TaskDocument | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private revision = 0;
  private readonly listeners = new Set<ChangeListener>();

  constructor(filePath: string = resolveDataFilePath()) {
    this.filePath = filePath;
  }

  get dataPath(): string {
    return this.filePath;
  }

  get currentRevision(): number {
    return this.revision;
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(counts: TaskCounts, reason: string): void {
    this.revision += 1;
    const event: ChangeEvent = {
      revision: this.revision,
      counts,
      reason,
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("[paseo-task-sheet] listener error", error);
      }
    }
  }

  private async ensureLoaded(): Promise<TaskDocument> {
    if (this.document) return this.document;
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = TaskDocumentSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        this.document = parsed.data;
        return this.document;
      }
      console.error("[paseo-task-sheet] invalid tasks.json schema, starting fresh", parsed.error);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code !== "ENOENT") {
        console.error("[paseo-task-sheet] failed to read tasks.json", error);
      }
    }
    this.document = { version: 1, nextSeq: 1, tasks: [] };
    return this.document;
  }

  private async persist(doc: TaskDocument): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmpPath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
    await rename(tmpPath, this.filePath);
    this.document = doc;
  }

  private runSerial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private findIndex(tasks: readonly TaskItem[], ref: string | number): number {
    if (typeof ref === "number") {
      return tasks.findIndex((t) => t.seq === ref);
    }
    const trimmed = ref.trim();
    const byId = tasks.findIndex((t) => t.id === trimmed);
    if (byId !== -1) return byId;
    const seqMatch = /^#?(\d+)$/.exec(trimmed);
    if (seqMatch) {
      const seqNum = Number(seqMatch[1]);
      return tasks.findIndex((t) => t.seq === seqNum);
    }
    return -1;
  }

  async getSnapshot(): Promise<{ tasks: TaskItem[]; counts: TaskCounts; projects: string[] }> {
    const doc = await this.ensureLoaded();
    const projects = Array.from(
      new Set(doc.tasks.map((t) => t.project.trim()).filter((p) => p.length > 0)),
    ).sort((a, b) => a.localeCompare(b));
    return {
      tasks: [...doc.tasks],
      counts: computeCounts(doc.tasks),
      projects,
    };
  }

  async list(filter: ListTasksFilter = {}): Promise<{
    tasks: TaskItem[];
    counts: TaskCounts;
    projects: string[];
    dataPath: string;
  }> {
    const snapshot = await this.getSnapshot();
    return {
      tasks: filterTasks(snapshot.tasks, filter),
      counts: snapshot.counts,
      projects: snapshot.projects,
      dataPath: this.filePath,
    };
  }

  async get(ref: string | number, touch?: TouchActor): Promise<TaskItem> {
    if (!touch) {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, ref);
      if (index === -1) throw new Error(`找不到任务: ${String(ref)}`);
      return doc.tasks[index]!;
    }
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, ref);
      if (index === -1) throw new Error(`找不到任务: ${String(ref)}`);
      const current = doc.tasks[index]!;
      const now = new Date().toISOString();
      const merged = mergeTouch(current.touchedAgents, touch, "read", now);
      const updated: TaskItem = {
        ...current,
        agentId: current.agentId ?? touch.agentId,
        workspaceId: current.workspaceId ?? touch.workspaceId ?? null,
        lastTouched: merged.lastTouched,
        touchedAgents: merged.touchedAgents,
      };
      const nextTasks = [...doc.tasks];
      nextTasks[index] = updated;
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "touch");
      return updated;
    });
  }

  async touchMany(
    taskIds: readonly string[],
    touch: TouchActor,
    action: TaskTouchAction = "read",
  ): Promise<void> {
    if (taskIds.length === 0) return;
    const idSet = new Set(taskIds);
    await this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const now = new Date().toISOString();
      let changed = false;
      const nextTasks = doc.tasks.map((task) => {
        if (!idSet.has(task.id)) return task;
        changed = true;
        const merged = mergeTouch(task.touchedAgents, touch, action, now);
        return {
          ...task,
          agentId: task.agentId ?? touch.agentId,
          workspaceId: task.workspaceId ?? touch.workspaceId ?? null,
          lastTouched: merged.lastTouched,
          touchedAgents: merged.touchedAgents,
        };
      });
      if (!changed) return;
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "touch");
    });
  }

  async create(input: CreateTaskInput): Promise<TaskItem> {
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const now = new Date().toISOString();
      const status: TaskStatus = input.status ?? "todo";
      const records: TaskRecord[] = [];
      const initial = input.initialRecord?.trim();
      if (initial) {
        records.push({
          id: `rec_${randomBytes(6).toString("hex")}`,
          kind: status === "done" ? "resolution" : "note",
          content: initial,
          author: input.recordAuthor?.trim() || "人工",
          agentId: input.agentId ?? null,
          createdAt: now,
        });
      }
      const touchData = input.touch
        ? mergeTouch([], input.touch, "create", now)
        : { lastTouched: null, touchedAgents: [] };
      const task: TaskItem = {
        id: `tsk_${randomBytes(6).toString("hex")}`,
        seq: doc.nextSeq,
        type: input.type ?? "feature",
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        source: input.source?.trim() ?? "",
        project: input.project?.trim() ?? "",
        workspaceId: input.workspaceId ?? input.touch?.workspaceId ?? null,
        agentId: input.agentId ?? input.touch?.agentId ?? null,
        lastTouched: touchData.lastTouched,
        touchedAgents: touchData.touchedAgents,
        status,
        priority: input.priority ?? "medium",
        records,
        createdAt: now,
        updatedAt: now,
        completedAt: status === "done" ? now : null,
      };
      const nextDoc: TaskDocument = {
        version: 1,
        nextSeq: doc.nextSeq + 1,
        tasks: [task, ...doc.tasks],
      };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "create");
      return task;
    });
  }

  async update(
    ref: string | number,
    patch: UpdateTaskPatch,
    touch?: TouchActor,
  ): Promise<TaskItem> {
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, ref);
      if (index === -1) {
        throw new Error(`找不到任务: ${String(ref)}`);
      }
      const current = doc.tasks[index]!;
      const now = new Date().toISOString();
      const nextStatus = patch.status ?? current.status;
      let completedAt = current.completedAt;
      if (patch.status !== undefined && patch.status !== current.status) {
        completedAt = nextStatus === "done" ? now : null;
      }
      const touchData = touch
        ? mergeTouch(current.touchedAgents, touch, "update", now)
        : { lastTouched: current.lastTouched, touchedAgents: current.touchedAgents };
      const updated: TaskItem = {
        ...current,
        title: patch.title !== undefined ? patch.title.trim() : current.title,
        type: patch.type ?? current.type,
        description:
          patch.description !== undefined ? patch.description.trim() : current.description,
        source: patch.source !== undefined ? patch.source.trim() : current.source,
        project: patch.project !== undefined ? patch.project.trim() : current.project,
        workspaceId:
          patch.workspaceId !== undefined
            ? patch.workspaceId
            : (current.workspaceId ?? touch?.workspaceId ?? null),
        agentId:
          patch.agentId !== undefined ? patch.agentId : (current.agentId ?? touch?.agentId ?? null),
        lastTouched: touchData.lastTouched,
        touchedAgents: touchData.touchedAgents,
        status: nextStatus,
        priority: patch.priority ?? current.priority,
        updatedAt: now,
        completedAt,
      };
      const nextTasks = [...doc.tasks];
      nextTasks[index] = updated;
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "update");
      return updated;
    });
  }

  async addRecord(input: AddRecordInput): Promise<{ task: TaskItem; record: TaskRecord }> {
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, input.taskRef);
      if (index === -1) {
        throw new Error(`找不到任务: ${String(input.taskRef)}`);
      }
      const current = doc.tasks[index]!;
      const now = new Date().toISOString();
      const record: TaskRecord = {
        id: `rec_${randomBytes(6).toString("hex")}`,
        kind: input.kind ?? (input.markDone ? "resolution" : "progress"),
        content: input.content.trim(),
        author: input.author?.trim() || "人工",
        agentId: input.agentId ?? input.touch?.agentId ?? null,
        createdAt: now,
      };
      const targetStatus: TaskStatus =
        input.nextStatus ?? (input.markDone ? "done" : current.status);
      let completedAt = current.completedAt;
      if (targetStatus === "done" && !completedAt) {
        completedAt = now;
      } else if (targetStatus !== "done" && current.status === "done") {
        completedAt = null;
      }
      const touchData = input.touch
        ? mergeTouch(current.touchedAgents, input.touch, "record", now)
        : { lastTouched: current.lastTouched, touchedAgents: current.touchedAgents };
      const updated: TaskItem = {
        ...current,
        status: targetStatus,
        workspaceId: current.workspaceId ?? input.touch?.workspaceId ?? null,
        agentId: current.agentId ?? input.agentId ?? input.touch?.agentId ?? null,
        lastTouched: touchData.lastTouched,
        touchedAgents: touchData.touchedAgents,
        records: [...current.records, record],
        updatedAt: now,
        completedAt,
      };
      const nextTasks = [...doc.tasks];
      nextTasks[index] = updated;
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "record");
      return { task: updated, record };
    });
  }

  async deleteRecord(taskRef: string | number, recordId: string): Promise<TaskItem> {
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, taskRef);
      if (index === -1) {
        throw new Error(`找不到任务: ${String(taskRef)}`);
      }
      const current = doc.tasks[index]!;
      const nextRecords = current.records.filter((r) => r.id !== recordId);
      const updated: TaskItem = {
        ...current,
        records: nextRecords,
        updatedAt: new Date().toISOString(),
      };
      const nextTasks = [...doc.tasks];
      nextTasks[index] = updated;
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "deleteRecord");
      return updated;
    });
  }

  async delete(ref: string | number): Promise<string> {
    return this.runSerial(async () => {
      const doc = await this.ensureLoaded();
      const index = this.findIndex(doc.tasks, ref);
      if (index === -1) {
        throw new Error(`找不到任务: ${String(ref)}`);
      }
      const removed = doc.tasks[index]!;
      const nextTasks = doc.tasks.filter((_, i) => i !== index);
      const nextDoc: TaskDocument = { ...doc, tasks: nextTasks };
      await this.persist(nextDoc);
      this.emit(computeCounts(nextDoc.tasks), "delete");
      return removed.id;
    });
  }
}
