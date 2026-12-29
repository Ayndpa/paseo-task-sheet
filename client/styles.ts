import type { PluginTheme } from "@getpaseo/plugin";
import type {
  TaskPriority,
  TaskRecordKind,
  TaskStatus,
  TaskType,
} from "../shared/schema";

export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const trimmed = color.trim();
  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6) {
    const raw = hex6[1]!;
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3) {
    const raw = hex3[1]!;
    const r = parseInt(raw[0]! + raw[0]!, 16);
    const g = parseInt(raw[1]! + raw[1]!, 16);
    const b = parseInt(raw[2]! + raw[2]!, 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(trimmed);
  if (rgb) {
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${clamped})`;
  }
  return color;
}

export function fontSizes(theme: PluginTheme) {
  return {
    xs: Math.max(10, (theme.fontSize?.sm ?? 12) - 1),
    sm: theme.fontSize?.sm ?? 12,
    base: theme.fontSize?.base ?? 13,
    lg: theme.fontSize?.lg ?? 15,
    xl: theme.fontSize?.xl ?? 18,
    code: theme.fontSize?.code ?? 12,
  };
}

export function statusColor(status: TaskStatus, theme: PluginTheme): string {
  switch (status) {
    case "todo":
      return theme.colors.foregroundMuted;
    case "in_progress":
      return theme.colors.accent;
    case "done":
      return theme.colors.statusSuccess;
    case "paused":
      return theme.colors.statusWarning;
  }
}

export function priorityColor(priority: TaskPriority, theme: PluginTheme): string {
  switch (priority) {
    case "urgent":
      return theme.colors.statusDanger;
    case "high":
      return theme.colors.statusWarning;
    case "medium":
      return theme.colors.accent;
    case "low":
      return theme.colors.foregroundMuted;
  }
}

export function typeColor(type: TaskType, theme: PluginTheme): string {
  switch (type) {
    case "feature":
      return theme.colors.accent;
    case "bug":
      return theme.colors.statusDanger;
    case "feedback":
      return theme.colors.statusWarning;
    case "task":
      return theme.colors.statusSuccess;
  }
}

export function recordKindColor(kind: TaskRecordKind, theme: PluginTheme): string {
  switch (kind) {
    case "resolution":
      return theme.colors.statusSuccess;
    case "progress":
      return theme.colors.accent;
    case "feedback":
      return theme.colors.statusWarning;
    case "note":
      return theme.colors.foregroundMuted;
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

export function formatFullDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: "in_progress",
  in_progress: "done",
  done: "paused",
  paused: "todo",
};

export const NEXT_PRIORITY: Record<TaskPriority, TaskPriority> = {
  medium: "high",
  high: "urgent",
  urgent: "low",
  low: "medium",
};

export const NEXT_TYPE: Record<TaskType, TaskType> = {
  feature: "bug",
  bug: "feedback",
  feedback: "task",
  task: "feature",
};
