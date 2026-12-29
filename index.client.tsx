import type { PluginClientContext } from "@getpaseo/plugin/client";
import { createTaskRpc } from "./shared/schema";
import { messages } from "./client/i18n";
import { TaskSheetSidebarEntry } from "./client/SidebarEntry";
import { TaskSheetScreen } from "./client/TaskSheetScreen";

export default function contribute(client: PluginClientContext) {
  const stopScreen = client.addScreen({
    id: "sheet",
    title: messages.message("pluginTitle"),
    Component: TaskSheetScreen,
  });

  const stopSidebar = client.addSidebarHeaderItem({
    id: "sheet",
    title: messages.message("pluginTitle"),
    Component: TaskSheetSidebarEntry,
  });

  const stopCommand = client.addCommandCenterItem({
    id: "open-task-sheet",
    title: messages.message("commandOpen"),
    icon: "Table2",
    keywords: ["task", "sheet", "excel", "todo", "任务", "需求", "反馈"],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "sheet" });
    },
  });

  const stopSlash = client.addSlashCommand({
    name: "task",
    description: messages.message("slashDescription"),
    argumentHint: messages.message("slashHint"),
    context: "workspace",
    async onSubmit({ args, rpc, workspace, openScreen }) {
      const title = args.trim();
      if (!title) {
        openScreen({ screenId: "sheet" });
        return;
      }
      await rpc(createTaskRpc, {
        title,
        type: "feature",
        status: "todo",
        priority: "medium",
        project: workspace.projectDisplayName ?? workspace.name ?? "",
        workspaceId: workspace.id,
      });
      openScreen({ screenId: "sheet" });
    },
  });

  return () => {
    stopSlash();
    stopCommand();
    stopSidebar();
    stopScreen();
  };
}
