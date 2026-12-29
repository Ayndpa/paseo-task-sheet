任务表（Task Sheet）在 Paseo 中提供一个类 Excel 的全局任务管理表格，用于统一记录客户需求、Bug 反馈和开发任务，并附带完整的完成记录时间线。

## 工作方式

所有任务、完成记录与关联会话信息保存在 daemon 宿主机的 `$PASEO_HOME/plugin-data/paseo-task-sheet/tasks.json`。插件在侧边栏提供全局入口和实时未完成数量徽标，点击即可打开表格界面，支持状态/类型/优先级点击切换、单元格内联编辑、筛选排序、右侧详情与完成记录时间线，以及 UTF-8 CSV 导出。

插件通过 `agent.open.before` 生命周期 hook 自动向每个交互式 Agent 注入六个工具（`task_sheet_create`、`task_sheet_list`、`task_sheet_get`、`task_sheet_update`、`task_sheet_add_record`、`task_sheet_delete`）及简短使用提示。收到客户需求或问题反馈时，直接粘贴给任意 Agent 即可录入或更新任务。无论 Agent 是读取、创建、修改还是追加完成记录，插件都会记录该会话，方便你在表格或详情面板中一键跳回上次接触该任务的对话。

## 环境要求

- Paseo 0.22.4 或更高版本，已启用插件功能（支持 macOS、Linux、Windows）。
- 如需 Agent 调用 `task_sheet_*` 工具，需保持 Paseo 的工具注入开启（`daemon.tools.enabled`，默认开启）。
- 无需账号、API Key、额外运行时或第三方依赖。

## 能力、数据访问与限制

- 提供侧边栏全局入口、全局表格界面、Command Center 入口以及工作区 `/task` 斜杠命令。
- 仅读写 `$PASEO_HOME/plugin-data/paseo-task-sheet/` 下的本地 JSON 文件，并通过 Paseo SDK 读取对话标题以展示关联会话。
- 插件自身不发起外部网络请求；但 Agent 调用 `task_sheet_*` 工具时的参数、返回内容以及附加的系统提示词会经由 Paseo 发送给你当前所选的 Agent Provider。
- 不修改代码仓库文件，不执行终端命令。
