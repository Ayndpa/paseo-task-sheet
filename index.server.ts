import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  addRecordRpc,
  createTaskRpc,
  deleteRecordRpc,
  deleteTaskRpc,
  exportCsvRpc,
  listTasksRpc,
  updateTaskRpc,
  watchTasksSub,
} from "./shared/schema";
import { AGENT_PROMPT_HINT, createTaskSheetTools } from "./server/agent-tools";
import { buildCsv, TaskSheetStore } from "./server/store";

export default function contribute(server: PluginServerContext) {
  const store = new TaskSheetStore();
  const agentTools = createTaskSheetTools(store);

  server.handle(listTasksRpc, async (input) => store.list(input));

  server.handle(createTaskRpc, async (input) => {
    const task = await store.create(input);
    return { task };
  });

  server.handle(updateTaskRpc, async (input) => {
    const task = await store.update(input.id, input.patch);
    return { task };
  });

  server.handle(addRecordRpc, async (input) =>
    store.addRecord({
      taskRef: input.taskId,
      content: input.content,
      kind: input.kind,
      author: input.author,
      agentId: input.agentId,
      markDone: input.markDone,
      nextStatus: input.nextStatus,
    }),
  );

  server.handle(deleteRecordRpc, async (input) => {
    const task = await store.deleteRecord(input.taskId, input.recordId);
    return { task };
  });

  server.handle(deleteTaskRpc, async (input) => {
    const deletedId = await store.delete(input.id);
    return { deletedId };
  });

  server.handle(exportCsvRpc, async (input) => {
    const { tasks } = await store.list(input);
    const today = new Date().toISOString().slice(0, 10);
    return {
      filename: `paseo-tasks-${today}.csv`,
      csv: buildCsv(tasks),
      rowCount: tasks.length,
    };
  });

  server.handle(watchTasksSub, async (_input, context) => {
    const snapshot = await store.getSnapshot();
    await context.push({
      revision: store.currentRevision,
      counts: snapshot.counts,
      reason: "init",
    });
    const unsubscribe = store.subscribe((event) => {
      void context.push(event);
    });
    return () => {
      unsubscribe();
    };
  });

  const stopOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || request.purpose === "history") return;

    const existingNames = new Set(request.tools.map((t) => t.name));
    const injectedTools = request.capabilities.tools
      ? agentTools.filter((t) => !existingNames.has(t.name))
      : [];

    const nextPrompt = request.capabilities.appendSystemPrompt
      ? [...(request.appendSystemPrompt ?? []), AGENT_PROMPT_HINT]
      : request.appendSystemPrompt;

    if (injectedTools.length === 0 && !request.capabilities.appendSystemPrompt) {
      return;
    }

    return {
      ...request,
      ...(nextPrompt ? { appendSystemPrompt: nextPrompt } : {}),
      tools: [...request.tools, ...injectedTools],
    };
  });

  console.log(`[paseo-task-sheet] ready, data file: ${store.dataPath}`);

  return () => {
    stopOpenHook();
  };
}
