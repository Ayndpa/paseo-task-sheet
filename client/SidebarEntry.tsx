import {
  type PluginSidebarItemProps,
  useRpc,
  useSubscription,
  useTranslation,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { listTasksRpc, watchTasksSub } from "../shared/schema";
import { messages } from "./i18n";
import { fontSizes, withAlpha } from "./styles";

const EMPTY_SUB_INPUT = {};

export function TaskSheetSidebarEntry({
  theme,
  host,
  currentScreen,
  openScreen,
}: PluginSidebarItemProps) {
  const fs = fontSizes(theme);
  const { t } = useTranslation(messages);
  const queryClient = useQueryClient();
  const listTasks = useRpc(listTasksRpc);
  const [liveOpenCount, setLiveOpenCount] = useState<number | null>(null);

  const queryKey = ["paseo-task-sheet", host.id, "sidebar-counts"] as const;
  const { data } = useQuery({
    queryKey,
    queryFn: () => listTasks({}),
  });

  useSubscription(watchTasksSub, EMPTY_SUB_INPUT, (event) => {
    setLiveOpenCount(event.counts.open);
    if (event.revision > 0) {
      void queryClient.invalidateQueries({ queryKey });
    }
  });

  const openCount = liveOpenCount ?? data?.counts.open ?? 0;

  return (
    <SidebarRow
      icon="Table2"
      label={t("pluginTitle")}
      active={currentScreen?.screenId === "sheet"}
      onPress={() => openScreen({ screenId: "sheet" })}
      trailing={
        openCount > 0 ? (
          <View
            style={{
              minWidth: 20,
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: 999,
              backgroundColor: withAlpha(theme.colors.accent, 0.16),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                color: theme.colors.accent,
                fontSize: fs.xs,
                fontWeight: "600",
              }}
            >
              {openCount}
            </Text>
          </View>
        ) : undefined
      }
    />
  );
}
