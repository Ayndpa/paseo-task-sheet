import {
  type PluginScreenProps,
  useRpc,
  useSubscription,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Loading,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  addRecordRpc,
  createTaskRpc,
  deleteRecordRpc,
  deleteTaskRpc,
  exportCsvRpc,
  listTasksRpc,
  updateTaskRpc,
  watchTasksSub,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
} from "../shared/schema";
import { messages } from "./i18n";
import {
  fontSizes,
  formatShortDate,
  NEXT_PRIORITY,
  NEXT_STATUS,
  NEXT_TYPE,
  priorityColor,
  statusColor,
  typeColor,
  withAlpha,
} from "./styles";
import { TaskDetailPanel } from "./TaskDetailPanel";
import { downloadCsvOnWeb } from "./web";

type StatusFilter = "all" | "open" | TaskStatus;
type TypeFilter = "all" | TaskType;
type SortKey = "seq" | "priority" | "status" | "updatedAt";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const STATUS_RANK: Record<TaskStatus, number> = {
  in_progress: 4,
  todo: 3,
  paused: 2,
  done: 1,
};

const COL = {
  seq: 56,
  type: 78,
  title: 230,
  source: 112,
  project: 96,
  status: 112,
  priority: 76,
  records: 210,
  session: 152,
  time: 112,
  actions: 44,
} as const;

const TOTAL_TABLE_WIDTH =
  COL.seq +
  COL.type +
  COL.title +
  COL.source +
  COL.project +
  COL.status +
  COL.priority +
  COL.records +
  COL.session +
  COL.time +
  COL.actions;

const EMPTY_SUB_INPUT = {};

interface InlineEditState {
  taskId: string;
  field: "title" | "source" | "project";
  value: string;
}

export function TaskSheetScreen({ theme, layout, navigation, host }: PluginScreenProps) {
  const fs = fontSizes(theme);
  const { t } = useTranslation(messages);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listTasks = useRpc(listTasksRpc);
  const createTask = useRpc(createTaskRpc);
  const updateTask = useRpc(updateTaskRpc);
  const addRecord = useRpc(addRecordRpc);
  const deleteRecord = useRpc(deleteRecordRpc);
  const deleteTask = useRpc(deleteTaskRpc);
  const exportCsv = useRpc(exportCsvRpc);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("seq");
  const [sortAsc, setSortAsc] = useState(false);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);

  // Full Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<TaskType>("feature");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newSource, setNewSource] = useState("");
  const [newProject, setNewProject] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newInitialRecord, setNewInitialRecord] = useState("");

  const queryKey = ["paseo-task-sheet", host.id, "list"] as const;

  const { data, isLoading, refetch } = useQuery({
    queryKey,
    queryFn: () => listTasks({}),
  });

  useSubscription(watchTasksSub, EMPTY_SUB_INPUT, (event) => {
    if (event.revision > 0) {
      void queryClient.invalidateQueries({ queryKey });
    }
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey });

  const createMutation = useMutation({
    mutationFn: createTask,
    onSuccess: async () => {
      await invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : t("errCreate"));
    },
  });

  const updateMutation = useMutation({
    mutationFn: updateTask,
    onSuccess: async () => {
      await invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : t("errUpdate"));
    },
  });

  const addRecordMutation = useMutation({
    mutationFn: addRecord,
    onSuccess: async () => {
      await invalidate();
      toast.show(t("toastRecordAdded"), { variant: "success" });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : t("errAddRecord"));
    },
  });

  const deleteRecordMutation = useMutation({
    mutationFn: deleteRecord,
    onSuccess: async () => {
      await invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : t("errDeleteRecord"));
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: deleteTask,
    onSuccess: async (res) => {
      if (selectedTaskId === res.deletedId) setSelectedTaskId(null);
      await invalidate();
      toast.show(t("toastDeleted"), { variant: "info" });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : t("errDelete"));
    },
  });

  const allTasks = data?.tasks ?? [];
  const counts = data?.counts ?? {
    total: 0,
    open: 0,
    todo: 0,
    in_progress: 0,
    done: 0,
    paused: 0,
  };
  const projects = data?.projects ?? [];

  const visibleTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allTasks.filter((task) => {
      if (statusFilter === "open") {
        if (task.status !== "todo" && task.status !== "in_progress") return false;
      } else if (statusFilter !== "all" && task.status !== statusFilter) {
        return false;
      }
      if (typeFilter !== "all" && task.type !== typeFilter) return false;
      if (projectFilter && task.project !== projectFilter) return false;
      if (q) {
        const recordText = task.records.map((r) => r.content).join(" ");
        const haystack = [
          `#${task.seq}`,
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

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "seq") cmp = a.seq - b.seq;
      else if (sortKey === "priority") cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      else if (sortKey === "status") cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      else cmp = a.updatedAt.localeCompare(b.updatedAt);
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [allTasks, statusFilter, typeFilter, projectFilter, searchQuery, sortKey, sortAsc]);

  const selectedTask = useMemo(
    () => allTasks.find((task) => task.id === selectedTaskId) ?? null,
    [allTasks, selectedTaskId],
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const handleModalCreate = async () => {
    const title = newTitle.trim();
    if (!title) return;
    const res = await createMutation.mutateAsync({
      title,
      type: newType,
      priority: newPriority,
      source: newSource.trim(),
      project: newProject.trim(),
      description: newDescription.trim(),
      initialRecord: newInitialRecord.trim() || undefined,
      status: "todo",
    });
    setNewTitle("");
    setNewSource("");
    setNewProject("");
    setNewDescription("");
    setNewInitialRecord("");
    setCreateOpen(false);
    setSelectedTaskId(res.task.id);
    toast.show(t("toastCreated", { seq: res.task.seq }), { variant: "success" });
  };

  const commitInlineEdit = async () => {
    if (!inlineEdit) return;
    const current = allTasks.find((task) => task.id === inlineEdit.taskId);
    const nextVal = inlineEdit.value.trim();
    const field = inlineEdit.field;
    setInlineEdit(null);
    if (!current) return;
    if (field === "title" && !nextVal) return;
    if (current[field] === nextVal) return;
    await updateMutation.mutateAsync({
      id: current.id,
      patch: { [field]: nextVal },
    });
  };

  const handleExportCsv = async () => {
    try {
      const res = await exportCsv({
        status:
          statusFilter !== "all" && statusFilter !== "open" ? statusFilter : undefined,
        type: typeFilter !== "all" ? typeFilter : undefined,
        project: projectFilter || undefined,
        query: searchQuery.trim() || undefined,
      });
      if (downloadCsvOnWeb(res.filename, res.csv)) {
        toast.show(t("toastExported", { count: res.rowCount, filename: res.filename }), {
          variant: "success",
        });
      } else {
        await copyText(res.csv);
        toast.show(t("toastCopiedCsv", { count: res.rowCount }), { variant: "success" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errExport"));
    }
  };

  const statusChips: Array<{ key: StatusFilter; label: string; count: number; color?: string }> = [
    { key: "all", label: t("filterAll"), count: counts.total },
    { key: "open", label: t("filterOpen"), count: counts.open, color: theme.colors.accent },
    { key: "todo", label: t("status_todo"), count: counts.todo, color: theme.colors.foregroundMuted },
    {
      key: "in_progress",
      label: t("status_in_progress"),
      count: counts.in_progress,
      color: theme.colors.accent,
    },
    {
      key: "done",
      label: t("status_done"),
      count: counts.done,
      color: theme.colors.statusSuccess,
    },
    {
      key: "paused",
      label: t("status_paused"),
      count: counts.paused,
      color: theme.colors.statusWarning,
    },
  ];

  const typeChips: Array<{ key: TypeFilter; label: string }> = [
    { key: "all", label: t("filterAllTypes") },
    { key: "feature", label: t("type_feature") },
    { key: "bug", label: t("type_bug") },
    { key: "feedback", label: t("type_feedback") },
    { key: "task", label: t("type_task") },
  ];

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return (
      <Icon
        name={sortAsc ? "ChevronUp" : "ChevronDown"}
        size={12}
        color={theme.colors.accent}
      />
    );
  };

  const cellBorder = {
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  } as const;

  const renderDesktopTable = () => (
    <ScrollView
      horizontal
      style={{ flex: 1 }}
      contentContainerStyle={{ minWidth: "100%" }}
    >
      <View style={{ flex: 1, minWidth: TOTAL_TABLE_WIDTH }}>
        {/* Table Header */}
        <View
          style={{
            flexDirection: "row",
            backgroundColor: theme.colors.surface1,
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Pressable
            onPress={() => toggleSort("seq")}
            style={[
              {
                width: COL.seq,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colSeq")}
            </Text>
            {renderSortIcon("seq")}
          </Pressable>

          <View
            style={[
              { width: COL.type, paddingHorizontal: 10, paddingVertical: 9, justifyContent: "center" },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colType")}
            </Text>
          </View>

          <View
            style={[
              {
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: COL.title,
                minWidth: COL.title,
                maxWidth: 360,
                paddingHorizontal: 10,
                paddingVertical: 9,
                justifyContent: "center",
                overflow: "hidden",
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colTitle")}
            </Text>
          </View>

          <View
            style={[
              { width: COL.source, paddingHorizontal: 10, paddingVertical: 9, justifyContent: "center" },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colSource")}
            </Text>
          </View>

          <View
            style={[
              { width: COL.project, paddingHorizontal: 10, paddingVertical: 9, justifyContent: "center" },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colProject")}
            </Text>
          </View>

          <Pressable
            onPress={() => toggleSort("status")}
            style={[
              {
                width: COL.status,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colStatus")}
            </Text>
            {renderSortIcon("status")}
          </Pressable>

          <Pressable
            onPress={() => toggleSort("priority")}
            style={[
              {
                width: COL.priority,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colPriority")}
            </Text>
            {renderSortIcon("priority")}
          </Pressable>

          <View
            style={[
              {
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: COL.records,
                minWidth: COL.records,
                maxWidth: 340,
                paddingHorizontal: 10,
                paddingVertical: 9,
                justifyContent: "center",
                overflow: "hidden",
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colRecords")}
            </Text>
          </View>

          <View
            style={[
              {
                width: COL.session,
                paddingHorizontal: 10,
                paddingVertical: 9,
                justifyContent: "center",
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colSession")}
            </Text>
          </View>

          <Pressable
            onPress={() => toggleSort("updatedAt")}
            style={[
              {
                width: COL.time,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              },
              cellBorder,
            ]}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colTime")}
            </Text>
            {renderSortIcon("updatedAt")}
          </Pressable>

          <View
            style={{
              width: COL.actions,
              paddingHorizontal: 6,
              paddingVertical: 9,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
              {t("colDetail")}
            </Text>
          </View>
        </View>

        {/* Table Body */}
        <ScrollView style={{ flex: 1 }}>
          {visibleTasks.length === 0 ? (
            <View
              style={{
                paddingVertical: 56,
                paddingHorizontal: 24,
                alignItems: "center",
                gap: 10,
              }}
            >
              <Icon name="Table2" size={28} color={theme.colors.foregroundMuted} />
              <Text style={{ color: theme.colors.foreground, fontSize: fs.base, fontWeight: "600" }}>
                {allTasks.length === 0 ? t("emptyTitle") : t("emptyFilteredTitle")}
              </Text>
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: fs.sm,
                  textAlign: "center",
                }}
              >
                {t("emptyHint")}
              </Text>
            </View>
          ) : (
            visibleTasks.map((task, idx) => {
              const selected = task.id === selectedTaskId;
              const tCol = typeColor(task.type, theme);
              const sCol = statusColor(task.status, theme);
              const pCol = priorityColor(task.priority, theme);
              const lastRecord = task.records[task.records.length - 1] ?? null;
              const rowBg = selected
                ? withAlpha(theme.colors.accent, 0.1)
                : idx % 2 === 1
                  ? withAlpha(theme.colors.surface1, 0.45)
                  : theme.colors.surface0;

              const isEditing = (field: "title" | "source" | "project") =>
                inlineEdit?.taskId === task.id && inlineEdit.field === field;

              return (
                <View
                  key={task.id}
                  style={{
                    flexDirection: "row",
                    backgroundColor: rowBg,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.border,
                    minHeight: 42,
                  }}
                >
                  {/* Seq */}
                  <Pressable
                    onPress={() => setSelectedTaskId(task.id)}
                    style={[
                      {
                        width: COL.seq,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        justifyContent: "center",
                      },
                      cellBorder,
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: fs.code,
                        fontWeight: "600",
                      }}
                    >
                      #{task.seq}
                    </Text>
                  </Pressable>

                  {/* Type (click to cycle) */}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void updateMutation.mutateAsync({
                        id: task.id,
                        patch: { type: NEXT_TYPE[task.type] },
                      })
                    }
                    style={[
                      {
                        width: COL.type,
                        paddingHorizontal: 8,
                        paddingVertical: 8,
                        justifyContent: "center",
                        alignItems: "flex-start",
                      },
                      cellBorder,
                    ]}
                  >
                    <View
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 5,
                        backgroundColor: withAlpha(tCol, 0.14),
                      }}
                    >
                      <Text style={{ color: tCol, fontSize: fs.xs, fontWeight: "600" }}>
                        {t(`type_${task.type}`)}
                      </Text>
                    </View>
                  </Pressable>

                  {/* Title */}
                  <View
                    style={[
                      {
                        flexGrow: 1,
                        flexShrink: 1,
                        flexBasis: COL.title,
                        minWidth: COL.title,
                        maxWidth: 360,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        justifyContent: "center",
                        overflow: "hidden",
                      },
                      cellBorder,
                    ]}
                  >
                    {isEditing("title") ? (
                      <TextInput
                        autoFocus
                        value={inlineEdit!.value}
                        onChangeText={(value) =>
                          setInlineEdit((prev) => (prev ? { ...prev, value } : null))
                        }
                        onBlur={() => void commitInlineEdit()}
                        onSubmitEditing={() => void commitInlineEdit()}
                        style={{
                          color: theme.colors.foreground,
                          fontSize: fs.sm,
                          paddingHorizontal: 6,
                          paddingVertical: 3,
                          borderRadius: 5,
                          borderWidth: 1,
                          borderColor: theme.colors.accent,
                          backgroundColor: theme.colors.surface0,
                        }}
                      />
                    ) : (
                      <Pressable
                        onPress={() => setSelectedTaskId(task.id)}
                        onLongPress={() =>
                          setInlineEdit({ taskId: task.id, field: "title", value: task.title })
                        }
                        style={{ gap: 2 }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              color:
                                task.status === "done"
                                  ? theme.colors.foregroundMuted
                                  : theme.colors.foreground,
                              fontSize: fs.sm,
                              fontWeight: "600",
                              textDecorationLine:
                                task.status === "done" ? "line-through" : "none",
                              flexShrink: 1,
                            }}
                          >
                            {task.title}
                          </Text>
                        </View>
                        {task.description ? (
                          <Text
                            numberOfLines={1}
                            style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}
                          >
                            {task.description}
                          </Text>
                        ) : null}
                      </Pressable>
                    )}
                  </View>

                  {/* Source */}
                  <View
                    style={[
                      {
                        width: COL.source,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        justifyContent: "center",
                      },
                      cellBorder,
                    ]}
                  >
                    {isEditing("source") ? (
                      <TextInput
                        autoFocus
                        value={inlineEdit!.value}
                        onChangeText={(value) =>
                          setInlineEdit((prev) => (prev ? { ...prev, value } : null))
                        }
                        onBlur={() => void commitInlineEdit()}
                        onSubmitEditing={() => void commitInlineEdit()}
                        placeholder={t("colSource")}
                        placeholderTextColor={theme.colors.foregroundMuted}
                        style={{
                          color: theme.colors.foreground,
                          fontSize: fs.sm,
                          paddingHorizontal: 6,
                          paddingVertical: 3,
                          borderRadius: 5,
                          borderWidth: 1,
                          borderColor: theme.colors.accent,
                          backgroundColor: theme.colors.surface0,
                        }}
                      />
                    ) : (
                      <Pressable
                        onPress={() =>
                          setInlineEdit({ taskId: task.id, field: "source", value: task.source })
                        }
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            color: task.source
                              ? theme.colors.foreground
                              : withAlpha(theme.colors.foregroundMuted, 0.55),
                            fontSize: fs.sm,
                          }}
                        >
                          {task.source || "—"}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {/* Project */}
                  <View
                    style={[
                      {
                        width: COL.project,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        justifyContent: "center",
                      },
                      cellBorder,
                    ]}
                  >
                    {isEditing("project") ? (
                      <TextInput
                        autoFocus
                        value={inlineEdit!.value}
                        onChangeText={(value) =>
                          setInlineEdit((prev) => (prev ? { ...prev, value } : null))
                        }
                        onBlur={() => void commitInlineEdit()}
                        onSubmitEditing={() => void commitInlineEdit()}
                        placeholder={t("colProject")}
                        placeholderTextColor={theme.colors.foregroundMuted}
                        style={{
                          color: theme.colors.foreground,
                          fontSize: fs.sm,
                          paddingHorizontal: 6,
                          paddingVertical: 3,
                          borderRadius: 5,
                          borderWidth: 1,
                          borderColor: theme.colors.accent,
                          backgroundColor: theme.colors.surface0,
                        }}
                      />
                    ) : (
                      <Pressable
                        onPress={() =>
                          setInlineEdit({ taskId: task.id, field: "project", value: task.project })
                        }
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            color: task.project
                              ? theme.colors.foreground
                              : withAlpha(theme.colors.foregroundMuted, 0.55),
                            fontSize: fs.sm,
                          }}
                        >
                          {task.project || "—"}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {/* Status (click to cycle) */}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void updateMutation.mutateAsync({
                        id: task.id,
                        patch: { status: NEXT_STATUS[task.status] },
                      })
                    }
                    style={[
                      {
                        width: COL.status,
                        paddingHorizontal: 8,
                        paddingVertical: 8,
                        justifyContent: "center",
                        alignItems: "flex-start",
                      },
                      cellBorder,
                    ]}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 999,
                        backgroundColor: withAlpha(sCol, 0.15),
                      }}
                    >
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: sCol,
                        }}
                      />
                      <Text style={{ color: sCol, fontSize: fs.xs, fontWeight: "600" }}>
                        {t(`status_${task.status}`)}
                      </Text>
                    </View>
                  </Pressable>

                  {/* Priority (click to cycle) */}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void updateMutation.mutateAsync({
                        id: task.id,
                        patch: { priority: NEXT_PRIORITY[task.priority] },
                      })
                    }
                    style={[
                      {
                        width: COL.priority,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      },
                      cellBorder,
                    ]}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: pCol,
                      }}
                    />
                    <Text style={{ color: pCol, fontSize: fs.xs, fontWeight: "600" }}>
                      {t(`priority_${task.priority}`)}
                    </Text>
                  </Pressable>

                  {/* Records preview */}
                  <Pressable
                    onPress={() => setSelectedTaskId(task.id)}
                    style={[
                      {
                        flexGrow: 1,
                        flexShrink: 1,
                        flexBasis: COL.records,
                        minWidth: COL.records,
                        maxWidth: 340,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        justifyContent: "center",
                        gap: 2,
                        overflow: "hidden",
                      },
                      cellBorder,
                    ]}
                  >
                    {lastRecord ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View
                          style={{
                            paddingHorizontal: 5,
                            paddingVertical: 1,
                            borderRadius: 4,
                            backgroundColor: theme.colors.surface2,
                          }}
                        >
                          <Text
                            style={{
                              color: theme.colors.foregroundMuted,
                              fontSize: fs.xs,
                              fontWeight: "600",
                            }}
                          >
                            {t("recordCount", { count: task.records.length })}
                          </Text>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.foreground,
                            fontSize: fs.xs,
                            flex: 1,
                          }}
                        >
                          [{t(`recordKind_${lastRecord.kind}`)}] {lastRecord.content}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        style={{
                          color: withAlpha(theme.colors.foregroundMuted, 0.6),
                          fontSize: fs.xs,
                        }}
                      >
                        {t("addRecordPlaceholder")}
                      </Text>
                    )}
                  </Pressable>

                  {/* Last touched session (one-click jump) */}
                  <View
                    style={[
                      {
                        width: COL.session,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        justifyContent: "center",
                      },
                      cellBorder,
                    ]}
                  >
                    {task.lastTouched || task.agentId ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("btnJumpSession")}
                        onPress={() => {
                          const targetAgentId = task.lastTouched?.agentId ?? task.agentId;
                          if (targetAgentId && navigation) {
                            navigation.openAgent({ agentId: targetAgentId });
                          } else {
                            setSelectedTaskId(task.id);
                          }
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 7,
                          paddingVertical: 4,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: withAlpha(theme.colors.accent, 0.28),
                          backgroundColor: withAlpha(theme.colors.accent, 0.08),
                        }}
                      >
                        <Icon name="MessageSquare" size={11} color={theme.colors.accent} />
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.foreground,
                            fontSize: fs.xs,
                            flex: 1,
                          }}
                        >
                          {task.lastTouched?.agentTitle || t("linkedSessionFallback")}
                        </Text>
                        {task.lastTouched ? (
                          <View
                            style={{
                              paddingHorizontal: 4,
                              paddingVertical: 1,
                              borderRadius: 4,
                              backgroundColor: withAlpha(theme.colors.accent, 0.16),
                            }}
                          >
                            <Text
                              style={{
                                color: theme.colors.accent,
                                fontSize: Math.max(9, fs.xs - 1),
                                fontWeight: "600",
                              }}
                            >
                              {t(`touchShort_${task.lastTouched.action}`)}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    ) : (
                      <Text
                        style={{
                          color: withAlpha(theme.colors.foregroundMuted, 0.55),
                          fontSize: fs.xs,
                        }}
                      >
                        —
                      </Text>
                    )}
                  </View>

                  {/* Timestamps */}
                  <Pressable
                    onPress={() => setSelectedTaskId(task.id)}
                    style={[
                      {
                        width: COL.time,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        justifyContent: "center",
                        gap: 1,
                      },
                      cellBorder,
                    ]}
                  >
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                      {t("timeCreatedPrefix")}
                      {formatShortDate(task.createdAt)}
                    </Text>
                    {task.completedAt ? (
                      <Text style={{ color: theme.colors.statusSuccess, fontSize: fs.xs }}>
                        {t("timeDonePrefix")}
                        {formatShortDate(task.completedAt)}
                      </Text>
                    ) : null}
                  </Pressable>

                  {/* Actions */}
                  <View
                    style={{
                      width: COL.actions,
                      paddingHorizontal: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("colDetail")}
                      onPress={() => setSelectedTaskId(task.id)}
                      style={{
                        padding: 5,
                        borderRadius: 5,
                        backgroundColor: selected ? theme.colors.accent : theme.colors.surface1,
                      }}
                    >
                      <Icon
                        name="PanelRightOpen"
                        size={13}
                        color={
                          selected
                            ? theme.colors.accentForeground
                            : theme.colors.foregroundMuted
                        }
                      />
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </ScrollView>
  );

  const renderCompactList = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 32 }}
    >
      {visibleTasks.length === 0 ? (
        <View
          style={{
            padding: 28,
            alignItems: "center",
            gap: 8,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          <Icon name="Table2" size={24} color={theme.colors.foregroundMuted} />
          <Text style={{ color: theme.colors.foreground, fontSize: fs.base, fontWeight: "600" }}>
            {allTasks.length === 0 ? t("emptyTitle") : t("emptyFilteredTitle")}
          </Text>
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: fs.sm,
              textAlign: "center",
            }}
          >
            {t("emptyHint")}
          </Text>
        </View>
      ) : (
        visibleTasks.map((task) => {
          const tCol = typeColor(task.type, theme);
          const sCol = statusColor(task.status, theme);
          const pCol = priorityColor(task.priority, theme);
          const lastRecord = task.records[task.records.length - 1] ?? null;
          return (
            <Pressable
              key={task.id}
              onPress={() => setSelectedTaskId(task.id)}
              style={{
                padding: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: fs.code,
                    fontWeight: "600",
                  }}
                >
                  #{task.seq}
                </Text>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                    backgroundColor: withAlpha(tCol, 0.15),
                  }}
                >
                  <Text style={{ color: tCol, fontSize: fs.xs, fontWeight: "600" }}>
                    {t(`type_${task.type}`)}
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    void updateMutation.mutateAsync({
                      id: task.id,
                      patch: { status: NEXT_STATUS[task.status] },
                    })
                  }
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: withAlpha(sCol, 0.15),
                  }}
                >
                  <Text style={{ color: sCol, fontSize: fs.xs, fontWeight: "600" }}>
                    {t(`status_${task.status}`)}
                  </Text>
                </Pressable>
                <Text style={{ color: pCol, fontSize: fs.xs, fontWeight: "600" }}>
                  {t(`priority_${task.priority}`)}
                </Text>
              </View>

              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: fs.base,
                  fontWeight: "600",
                  textDecorationLine: task.status === "done" ? "line-through" : "none",
                }}
              >
                {task.title}
              </Text>

              {task.source || task.project ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                  {[task.source, task.project].filter(Boolean).join(" · ")}
                </Text>
              ) : null}

              {lastRecord ? (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text numberOfLines={2} style={{ color: theme.colors.foreground, fontSize: fs.xs }}>
                    [{t(`recordKind_${lastRecord.kind}`)}] {lastRecord.content}
                  </Text>
                </View>
              ) : null}

              {(task.lastTouched || task.agentId) && navigation ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.openAgent({
                      agentId: (task.lastTouched?.agentId ?? task.agentId)!,
                    })
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    alignSelf: "flex-start",
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: withAlpha(theme.colors.accent, 0.3),
                    backgroundColor: withAlpha(theme.colors.accent, 0.08),
                  }}
                >
                  <Icon name="MessageSquare" size={11} color={theme.colors.accent} />
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foreground, fontSize: fs.xs, maxWidth: 200 }}
                  >
                    {t("lastSessionInline", {
                      title: task.lastTouched?.agentTitle || t("linkedSessionFallback"),
                    })}
                    {task.lastTouched
                      ? ` (${t(`touchShort_${task.lastTouched.action}`)})`
                      : ""}
                  </Text>
                  <Icon name="ArrowUpRight" size={11} color={theme.colors.accent} />
                </Pressable>
              ) : null}
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );

  if (isLoading && !data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <Loading />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      {/* Top Toolbar */}
      <View
        style={{
          paddingHorizontal: layout.compact ? 12 : 16,
          paddingTop: 12,
          paddingBottom: 10,
          gap: 10,
          backgroundColor: theme.colors.surface0,
        }}
      >
        {/* Row 1: Status tabs + primary actions */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, flexShrink: 1 }}>
            {statusChips.map((chip) => {
              const active = statusFilter === chip.key;
              const chipColor = chip.color ?? theme.colors.foreground;
              return (
                <Pressable
                  key={chip.key}
                  accessibilityRole="button"
                  onPress={() => setStatusFilter(chip.key)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                    backgroundColor: active
                      ? withAlpha(theme.colors.accent, 0.14)
                      : theme.colors.surface1,
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.accent : theme.colors.foreground,
                      fontSize: fs.sm,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {chip.label}
                  </Text>
                  <Text
                    style={{
                      color: active ? theme.colors.accent : chipColor,
                      fontSize: fs.xs,
                      fontWeight: "600",
                    }}
                  >
                    {chip.count}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleExportCsv()}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Icon name="Download" size={13} color={theme.colors.foregroundMuted} />
              <Text style={{ color: theme.colors.foreground, fontSize: fs.sm }}>
                {t("btnExportCsv")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => void refetch()}
              accessibilityLabel={t("btnRefresh")}
              style={{
                padding: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Icon name="RefreshCw" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setCreateOpen(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Icon name="Plus" size={14} color={theme.colors.accentForeground} />
              <Text
                style={{
                  color: theme.colors.accentForeground,
                  fontSize: fs.sm,
                  fontWeight: "600",
                }}
              >
                {t("btnNewTask")}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Row 2: Search + Type + Project filters */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              flex: 1,
              minWidth: 200,
              maxWidth: 360,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          >
            <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t("searchPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                flex: 1,
                color: theme.colors.foreground,
                fontSize: fs.sm,
                paddingVertical: 2,
              }}
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery("")}>
                <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            {typeChips.map((chip) => {
              const active = typeFilter === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  onPress={() => setTypeFilter(chip.key)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                    backgroundColor: active
                      ? withAlpha(theme.colors.accent, 0.14)
                      : theme.colors.surface1,
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                      fontSize: fs.xs,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {projects.length > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <Pressable
                onPress={() => setProjectFilter("")}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: !projectFilter ? theme.colors.accent : theme.colors.border,
                  backgroundColor: !projectFilter
                    ? withAlpha(theme.colors.accent, 0.14)
                    : theme.colors.surface1,
                }}
              >
                <Text
                  style={{
                    color: !projectFilter ? theme.colors.accent : theme.colors.foregroundMuted,
                    fontSize: fs.xs,
                  }}
                >
                  {t("filterAllProjects")}
                </Text>
              </Pressable>
              {projects.slice(0, 8).map((proj) => {
                const active = projectFilter === proj;
                return (
                  <Pressable
                    key={proj}
                    onPress={() => setProjectFilter(active ? "" : proj)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                      backgroundColor: active
                        ? withAlpha(theme.colors.accent, 0.14)
                        : theme.colors.surface1,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                        fontSize: fs.xs,
                      }}
                    >
                      {proj}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>

      {/* Main Content: Table + optional Desktop Split Drawer */}
      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {layout.compact ? renderCompactList() : renderDesktopTable()}
        </View>

        {!layout.compact && selectedTask ? (
          <View
            style={{
              width: 420,
              borderLeftWidth: 1,
              borderLeftColor: theme.colors.border,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            <TaskDetailPanel
              task={selectedTask}
              theme={theme}
              navigation={navigation}
              saving={updateMutation.isPending || addRecordMutation.isPending}
              onClose={() => setSelectedTaskId(null)}
              onUpdate={async (id, patch) => {
                await updateMutation.mutateAsync({ id, patch });
              }}
              onAddRecord={async ({ taskId, content, kind, markDone }) => {
                await addRecordMutation.mutateAsync({
                  taskId,
                  content,
                  kind,
                  markDone,
                });
              }}
              onDeleteRecord={async (taskId, recordId) => {
                await deleteRecordMutation.mutateAsync({ taskId, recordId });
              }}
              onDeleteTask={async (id) => {
                await deleteTaskMutation.mutateAsync({ id });
              }}
            />
          </View>
        ) : null}
      </View>

      {/* Compact Detail Modal */}
      {layout.compact && selectedTask ? (
        <Modal
          open={Boolean(selectedTask)}
          onOpenChange={(open) => {
            if (!open) setSelectedTaskId(null);
          }}
          title={t("detailModalTitle", { seq: selectedTask.seq })}
        >
          <Modal.Content scrollable={false} style={{ flex: 1, minHeight: 420 }}>
            <TaskDetailPanel
              task={selectedTask}
              theme={theme}
              navigation={navigation}
              saving={updateMutation.isPending || addRecordMutation.isPending}
              onClose={() => setSelectedTaskId(null)}
              onUpdate={async (id, patch) => {
                await updateMutation.mutateAsync({ id, patch });
              }}
              onAddRecord={async ({ taskId, content, kind, markDone }) => {
                await addRecordMutation.mutateAsync({
                  taskId,
                  content,
                  kind,
                  markDone,
                });
              }}
              onDeleteRecord={async (taskId, recordId) => {
                await deleteRecordMutation.mutateAsync({ taskId, recordId });
              }}
              onDeleteTask={async (id) => {
                await deleteTaskMutation.mutateAsync({ id });
              }}
            />
          </Modal.Content>
        </Modal>
      ) : null}

      {/* Full Create Task Modal */}
      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("createModalTitle")}
      >
        <Modal.Content>
          <View style={{ gap: 12 }}>
            <View style={{ gap: 5 }}>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
                {t("createTitleLabel")}
              </Text>
              <TextInput
                value={newTitle}
                onChangeText={setNewTitle}
                placeholder={t("createTitlePlaceholder")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={{
                  color: theme.colors.foreground,
                  fontSize: fs.base,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              />
            </View>

            <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 150, gap: 5 }}>
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
                >
                  {t("detailTypeLabel")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {(["feature", "bug", "feedback", "task"] as const).map((tp) => {
                    const active = newType === tp;
                    const col = typeColor(tp, theme);
                    return (
                      <Pressable
                        key={tp}
                        onPress={() => setNewType(tp)}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: active ? col : theme.colors.border,
                          backgroundColor: active ? withAlpha(col, 0.16) : theme.colors.surface1,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? col : theme.colors.foreground,
                            fontSize: fs.xs,
                            fontWeight: active ? "600" : "400",
                          }}
                        >
                          {t(`type_${tp}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ flex: 1, minWidth: 150, gap: 5 }}>
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
                >
                  {t("detailPriorityLabel")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {(["urgent", "high", "medium", "low"] as const).map((p) => {
                    const active = newPriority === p;
                    const col = priorityColor(p, theme);
                    return (
                      <Pressable
                        key={p}
                        onPress={() => setNewPriority(p)}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: active ? col : theme.colors.border,
                          backgroundColor: active ? withAlpha(col, 0.16) : theme.colors.surface1,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? col : theme.colors.foreground,
                            fontSize: fs.xs,
                            fontWeight: active ? "600" : "400",
                          }}
                        >
                          {t(`priority_${p}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1, gap: 5 }}>
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
                >
                  {t("detailSourceLabel")}
                </Text>
                <TextInput
                  value={newSource}
                  onChangeText={setNewSource}
                  placeholder={t("detailSourcePlaceholder")}
                  placeholderTextColor={theme.colors.foregroundMuted}
                  style={{
                    color: theme.colors.foreground,
                    fontSize: fs.sm,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                  }}
                />
              </View>

              <View style={{ flex: 1, gap: 5 }}>
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
                >
                  {t("detailProjectLabel")}
                </Text>
                <TextInput
                  value={newProject}
                  onChangeText={setNewProject}
                  placeholder={t("detailProjectPlaceholder")}
                  placeholderTextColor={theme.colors.foregroundMuted}
                  style={{
                    color: theme.colors.foreground,
                    fontSize: fs.sm,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                  }}
                />
              </View>
            </View>

            <View style={{ gap: 5 }}>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
                {t("createDescriptionLabel")}
              </Text>
              <TextInput
                value={newDescription}
                onChangeText={setNewDescription}
                multiline
                numberOfLines={4}
                placeholder={t("createDescriptionPlaceholder")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={{
                  color: theme.colors.foreground,
                  fontSize: fs.sm,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  minHeight: 84,
                  textAlignVertical: "top",
                }}
              />
            </View>

            <View style={{ gap: 5 }}>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
                {t("createInitialRecordLabel")}
              </Text>
              <TextInput
                value={newInitialRecord}
                onChangeText={setNewInitialRecord}
                placeholder={t("createInitialRecordPlaceholder")}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={{
                  color: theme.colors.foreground,
                  fontSize: fs.sm,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                }}
              />
            </View>

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <Pressable
                onPress={() => setCreateOpen(false)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: fs.sm }}>
                  {t("btnCancel")}
                </Text>
              </Pressable>
              <Pressable
                disabled={newTitle.trim().length === 0 || createMutation.isPending}
                onPress={() => void handleModalCreate()}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor:
                    newTitle.trim().length > 0 ? theme.colors.accent : theme.colors.surface2,
                }}
              >
                <Text
                  style={{
                    color:
                      newTitle.trim().length > 0
                        ? theme.colors.accentForeground
                        : theme.colors.foregroundMuted,
                    fontSize: fs.sm,
                    fontWeight: "600",
                  }}
                >
                  {t("btnCreate")}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal.Content>
      </Modal>
    </View>
  );
}
