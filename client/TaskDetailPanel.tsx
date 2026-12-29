import {
  type PluginHostNavigationActions,
  useTranslation,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  TaskItem,
  TaskPriority,
  TaskRecordKind,
  TaskStatus,
  TaskType,
} from "../shared/schema";
import { messages } from "./i18n";
import {
  fontSizes,
  formatFullDate,
  priorityColor,
  recordKindColor,
  statusColor,
  typeColor,
  withAlpha,
} from "./styles";

const ALL_STATUSES: readonly TaskStatus[] = ["todo", "in_progress", "done", "paused"];
const ALL_PRIORITIES: readonly TaskPriority[] = ["urgent", "high", "medium", "low"];
const ALL_TYPES: readonly TaskType[] = ["feature", "bug", "feedback", "task"];
const ALL_RECORD_KINDS: readonly TaskRecordKind[] = [
  "progress",
  "resolution",
  "feedback",
  "note",
];

export interface TaskDetailPanelProps {
  task: TaskItem;
  theme: PluginTheme;
  navigation?: PluginHostNavigationActions;
  saving?: boolean;
  onClose(): void;
  onUpdate(
    id: string,
    patch: {
      title?: string;
      type?: TaskType;
      description?: string;
      source?: string;
      project?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
    },
  ): Promise<void>;
  onAddRecord(input: {
    taskId: string;
    content: string;
    kind: TaskRecordKind;
    markDone: boolean;
  }): Promise<void>;
  onDeleteRecord(taskId: string, recordId: string): Promise<void>;
  onDeleteTask(id: string): Promise<void>;
}

export function TaskDetailPanel({
  task,
  theme,
  navigation,
  saving,
  onClose,
  onUpdate,
  onAddRecord,
  onDeleteRecord,
  onDeleteTask,
}: TaskDetailPanelProps) {
  const fs = fontSizes(theme);
  const { t } = useTranslation(messages);
  const [title, setTitle] = useState(task.title);
  const [source, setSource] = useState(task.source);
  const [project, setProject] = useState(task.project);
  const [description, setDescription] = useState(task.description);
  const [recordContent, setRecordContent] = useState("");
  const [recordKind, setRecordKind] = useState<TaskRecordKind>("resolution");
  const [markDone, setMarkDone] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setSource(task.source);
    setProject(task.project);
    setDescription(task.description);
    setConfirmDelete(false);
  }, [task.id, task.title, task.source, task.project, task.description]);

  const dirty =
    title.trim() !== task.title ||
    source.trim() !== task.source ||
    project.trim() !== task.project ||
    description.trim() !== task.description;

  const handleSaveFields = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !dirty) return;
    await onUpdate(task.id, {
      title: trimmedTitle,
      source: source.trim(),
      project: project.trim(),
      description: description.trim(),
    });
  };

  const handleSubmitRecord = async () => {
    const content = recordContent.trim();
    if (!content) return;
    await onAddRecord({
      taskId: task.id,
      content,
      kind: recordKind,
      markDone,
    });
    setRecordContent("");
    setMarkDone(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      {/* Header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                color: theme.colors.foreground,
                fontSize: fs.code,
                fontWeight: "600",
              }}
            >
              #{task.seq}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, flexShrink: 1 }}
          >
            {t("detailCreatedAt", { time: formatFullDate(task.createdAt) })}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmDelete ? t("btnConfirmDelete") : t("btnDelete")}
            onPress={() => {
              if (confirmDelete) {
                void onDeleteTask(task.id);
              } else {
                setConfirmDelete(true);
              }
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              backgroundColor: confirmDelete
                ? withAlpha(theme.colors.statusDanger, 0.16)
                : "transparent",
              borderWidth: 1,
              borderColor: confirmDelete ? theme.colors.statusDanger : theme.colors.border,
            }}
          >
            <Icon name="Trash2" size={13} color={theme.colors.statusDanger} />
            {confirmDelete ? (
              <Text
                style={{
                  color: theme.colors.statusDanger,
                  fontSize: fs.xs,
                  fontWeight: "600",
                }}
              >
                {t("btnConfirmDelete")}
              </Text>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("btnClose")}
            onPress={onClose}
            style={{
              padding: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}
      >
        {/* Title */}
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
            {t("detailTitleLabel")}
          </Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            onBlur={() => void handleSaveFields()}
            placeholder={t("detailTitlePlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              color: theme.colors.foreground,
              fontSize: fs.lg,
              fontWeight: "600",
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
            }}
          />
        </View>

        {/* Status selector */}
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}>
            {t("detailStatusLabel")}
            {task.completedAt
              ? t("detailCompletedSuffix", { time: formatFullDate(task.completedAt) })
              : ""}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {ALL_STATUSES.map((st) => {
              const active = task.status === st;
              const col = statusColor(st, theme);
              return (
                <Pressable
                  key={st}
                  accessibilityRole="button"
                  onPress={() => void onUpdate(task.id, { status: st })}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? col : theme.colors.border,
                    backgroundColor: active ? withAlpha(col, 0.16) : theme.colors.surface1,
                  }}
                >
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: col,
                    }}
                  />
                  <Text
                    style={{
                      color: active ? col : theme.colors.foreground,
                      fontSize: fs.sm,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {t(`status_${st}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Type & Priority */}
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          <View style={{ flex: 1, minWidth: 160, gap: 6 }}>
            <Text
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
            >
              {t("detailTypeLabel")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {ALL_TYPES.map((tp) => {
                const active = task.type === tp;
                const col = typeColor(tp, theme);
                return (
                  <Pressable
                    key={tp}
                    accessibilityRole="button"
                    onPress={() => void onUpdate(task.id, { type: tp })}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: active ? col : theme.colors.border,
                      backgroundColor: active ? withAlpha(col, 0.15) : theme.colors.surface1,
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

          <View style={{ flex: 1, minWidth: 160, gap: 6 }}>
            <Text
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
            >
              {t("detailPriorityLabel")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {ALL_PRIORITIES.map((p) => {
                const active = task.priority === p;
                const col = priorityColor(p, theme);
                return (
                  <Pressable
                    key={p}
                    accessibilityRole="button"
                    onPress={() => void onUpdate(task.id, { priority: p })}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: active ? col : theme.colors.border,
                      backgroundColor: active ? withAlpha(col, 0.15) : theme.colors.surface1,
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

        {/* Source & Project */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
            >
              {t("detailSourceLabel")}
            </Text>
            <TextInput
              value={source}
              onChangeText={setSource}
              onBlur={() => void handleSaveFields()}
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
              value={project}
              onChangeText={setProject}
              onBlur={() => void handleSaveFields()}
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

        {/* Linked Paseo sessions (last touched + history) */}
        {navigation &&
        (task.lastTouched || task.touchedAgents.length > 0 || task.agentId || task.workspaceId) ? (
          <View
            style={{
              padding: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
              gap: 8,
            }}
          >
            <Text
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
            >
              {t("detailLastSessionTitle")}
            </Text>

            {task.lastTouched ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: withAlpha(theme.colors.accent, 0.35),
                  backgroundColor: withAlpha(theme.colors.accent, 0.08),
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon name="MessageSquare" size={13} color={theme.colors.accent} />
                    <Text
                      numberOfLines={1}
                      style={{
                        color: theme.colors.foreground,
                        fontSize: fs.sm,
                        fontWeight: "600",
                        flexShrink: 1,
                      }}
                    >
                      {task.lastTouched.agentTitle || t("linkedSessionFallback")}
                    </Text>
                  </View>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                    {t(`touchAction_${task.lastTouched.action}`)} ·{" "}
                    {formatFullDate(task.lastTouched.at)}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.openAgent({ agentId: task.lastTouched!.agentId })}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 7,
                    backgroundColor: theme.colors.accent,
                  }}
                >
                  <Text
                    style={{
                      color: theme.colors.accentForeground,
                      fontSize: fs.xs,
                      fontWeight: "600",
                    }}
                  >
                    {t("btnJumpSession")}
                  </Text>
                  <Icon name="ArrowUpRight" size={12} color={theme.colors.accentForeground} />
                </Pressable>
              </View>
            ) : task.agentId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.openAgent({ agentId: task.agentId! })}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface0,
                  alignSelf: "flex-start",
                }}
              >
                <Icon name="MessageSquare" size={13} color={theme.colors.accent} />
                <Text style={{ color: theme.colors.foreground, fontSize: fs.sm }}>
                  {t("btnOpenLinkedChat")}
                </Text>
              </Pressable>
            ) : null}

            {task.touchedAgents.length > 1 ? (
              <View style={{ gap: 4 }}>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                  {t("detailEarlierSessions")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {task.touchedAgents.slice(1).map((entry) => (
                    <Pressable
                      key={`${entry.agentId}-${entry.at}`}
                      accessibilityRole="button"
                      onPress={() => navigation.openAgent({ agentId: entry.agentId })}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface0,
                        maxWidth: "100%",
                      }}
                    >
                      <Icon name="MessageSquare" size={11} color={theme.colors.foregroundMuted} />
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.colors.foreground, fontSize: fs.xs, maxWidth: 160 }}
                      >
                        {entry.agentTitle || t("sessionFallback")}
                      </Text>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                        ({t(`touchShort_${entry.action}`)})
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {task.lastTouched?.workspaceId || task.workspaceId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  navigation.openWorkspace({
                    workspaceId: (task.lastTouched?.workspaceId ?? task.workspaceId)!,
                  })
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  alignSelf: "flex-start",
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface0,
                }}
              >
                <Icon name="FolderOpen" size={12} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}>
                  {t("btnOpenWorkspace")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Original description / customer feedback */}
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs, fontWeight: "600" }}
            >
              {t("detailDescriptionLabel")}
            </Text>
            {dirty ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSaveFields()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: theme.colors.accent,
                }}
              >
                <Text
                  style={{
                    color: theme.colors.accentForeground,
                    fontSize: fs.xs,
                    fontWeight: "600",
                  }}
                >
                  {t("btnSaveChanges")}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <TextInput
            value={description}
            onChangeText={setDescription}
            onBlur={() => void handleSaveFields()}
            multiline
            numberOfLines={4}
            placeholder={t("detailDescriptionPlaceholder")}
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

        {/* Completion & progress records timeline */}
        <View
          style={{
            gap: 10,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: fs.base, fontWeight: "600" }}>
              {t("detailRecordsHeading", { count: task.records.length })}
            </Text>
          </View>

          {task.records.length === 0 ? (
            <View
              style={{
                padding: 14,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                {t("detailRecordsEmpty")}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {[...task.records].reverse().map((record) => {
                const col = recordKindColor(record.kind, theme);
                return (
                  <View
                    key={record.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      borderLeftWidth: 3,
                      borderLeftColor: col,
                      backgroundColor: theme.colors.surface1,
                      gap: 6,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                          flex: 1,
                        }}
                      >
                        <View
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 4,
                            backgroundColor: withAlpha(col, 0.16),
                          }}
                        >
                          <Text
                            style={{
                              color: col,
                              fontSize: fs.xs,
                              fontWeight: "600",
                            }}
                          >
                            {t(`recordKind_${record.kind}`)}
                          </Text>
                        </View>
                        <Text
                          style={{ color: theme.colors.foregroundMuted, fontSize: fs.xs }}
                          numberOfLines={1}
                        >
                          {record.author} · {formatFullDate(record.createdAt)}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("btnDelete")}
                        onPress={() => void onDeleteRecord(task.id, record.id)}
                        style={{ padding: 4 }}
                      >
                        <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
                      </Pressable>
                    </View>
                    <Text
                      style={{
                        color: theme.colors.foreground,
                        fontSize: fs.sm,
                        lineHeight: fs.sm * 1.5,
                      }}
                    >
                      {record.content}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Add new record box */}
          <View
            style={{
              padding: 12,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {ALL_RECORD_KINDS.map((k) => {
                const active = recordKind === k;
                const col = recordKindColor(k, theme);
                return (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    onPress={() => setRecordKind(k)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: active ? col : theme.colors.border,
                      backgroundColor: active ? withAlpha(col, 0.16) : theme.colors.surface0,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? col : theme.colors.foregroundMuted,
                        fontSize: fs.xs,
                        fontWeight: active ? "600" : "400",
                      }}
                    >
                      {t(`recordKind_${k}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={recordContent}
              onChangeText={setRecordContent}
              multiline
              numberOfLines={3}
              placeholder={t("detailRecordInputPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                color: theme.colors.foreground,
                fontSize: fs.sm,
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 8,
                minHeight: 70,
                textAlignVertical: "top",
              }}
            />

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: markDone }}
                onPress={() => setMarkDone((prev) => !prev)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <View
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: markDone ? theme.colors.statusSuccess : theme.colors.border,
                    backgroundColor: markDone ? theme.colors.statusSuccess : theme.colors.surface0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {markDone ? (
                    <Icon name="Check" size={11} color={theme.colors.accentForeground} />
                  ) : null}
                </View>
                <Text style={{ color: theme.colors.foreground, fontSize: fs.xs }}>
                  {t("detailMarkDone")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={saving || recordContent.trim().length === 0}
                onPress={() => void handleSubmitRecord()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 7,
                  backgroundColor:
                    recordContent.trim().length > 0
                      ? theme.colors.accent
                      : theme.colors.surface2,
                  opacity: saving ? 0.6 : 1,
                }}
              >
                <Icon
                  name="Plus"
                  size={13}
                  color={
                    recordContent.trim().length > 0
                      ? theme.colors.accentForeground
                      : theme.colors.foregroundMuted
                  }
                />
                <Text
                  style={{
                    color:
                      recordContent.trim().length > 0
                        ? theme.colors.accentForeground
                        : theme.colors.foregroundMuted,
                    fontSize: fs.sm,
                    fontWeight: "600",
                  }}
                >
                  {t("btnAddRecord")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
