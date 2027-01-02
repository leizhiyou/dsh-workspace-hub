# 工作区任务中心 · 实现说明

## 1. 定位

本插件是本地 DSH bundle：Host 端提供工作区级任务中心的数据、状态机、派发与清理、Agent 工具和 UI 的 HTTP 接口；Client 端通过 DSH 已有扩展槽位加入界面，不替换宿主界面。

> 本文档第 2–7 节是 v0.3 基线实现说明；v0.4 新增的 schema v3、工作区纳管、会话桥、会话/任务/项目记忆协同、Fork 与 UI 变更以第 8 节为准；v0.4.2 的需求归档联动以第 9 节为准；v0.5 的可读性、批量操作、会话台账补全与会话摘要以第 10 节为准；v0.6 的会话私有记忆标题、结构化摘要、卡片折叠与可编辑提议以第 11 节为准；v0.7.0 的 AI 协同、层级记忆、共享审核与界面收敛（R-05），v0.7.1/v0.7.2 的记忆文本版式调整，v0.7.3 的协同进度点、等待与自动唤醒，v0.7.4 的需求协调者与收件箱汇报消息，v0.8.0 的会话队列与三档派发，v0.8.1 的协同读取路径脱敏修复，v0.8.2 的邀请记录与编号显示补全，以及 v0.8.3 的邀请人会话标题显示以第 12 节为准。

- 包名：`@local/dsh-workspace-hub`，版本 `0.8.3`（bundle，`cordis.patch.yml` 同时启用 `@deepseek-ai/dsh-experimental-worktree` 行）
- Host 入口：`host/index.js`（`inject = tools, webServer, workspaceRegistry, sessionController, agents, systemPrompt`；worktree 与 sessionSearch 等能力通过 `ctx.get` 可选获取）
- Client 入口：`client.js`（`window.__ModuleLoader__.load`，只 `require('react')`）
- 协议：`GET /workspace-hub-6b1e/state[?workspaceId=...]`；`POST /workspace-hub-6b1e/action`、`POST /search`、`POST /backup`、`POST /export`（POST 必须带 `x-workspace-hub: 1` 且为同源请求；路由默认复用 DSH 认证）

## 2. Host 文件

| 文件 | 职责 |
|---|---|
| `host/constants.js` | 路由、任务类型与默认节点模板、状态标签、错误类型、`STORE_VERSION = 1` |
| `host/store.js` | `%DSH_HOME%\workspace-hub` 下的存储：SQLite `hub.sqlite`（`node:sqlite`，schema v3，v2→v3 自动迁移）、`settings.json`、旧 JSON 迁移、在线备份、JSON 导出、工作区模式；v0.7.4 追加 `inbox_messages` 表（首次打开自动建表，不改既有表结构） |
| `host/service.js` | `HubService` 读侧与调度：工作区解析、串行写锁、`getFullState`（含存储信息、`state.routing` 与归一化的需求验收顺序）、需求任务排序 `requirementTaskOrder`、看板筛选、事件过滤、历史检索、路由建议、通知队列 |
| `host/actions-shared.js` | 节点推进、记忆生成/引用、交接包、Agent 会话工具、worktree 绑定/清理/恢复、`createTaskWorktree`（分支名避让）与 `enterTaskWorktree`（复用既有 worktree）、任务清理 |
| `host/actions-requirements.js` | 模块与需求 CRUD 及需求状态机、收口检查、五节总结候选记忆、需求级 `acceptanceGuide` / `acceptanceOrder` 校验与保存、v0.4.2 需求归档联动与恢复；v0.7.4 协调者默认/改派、里程碑消息、协调汇报与收件箱已读/关闭 |
| `host/actions-tasks.js` | 任务 CRUD、认领/指派/独立会话/子代理/并入、缺陷回归 `reportRegression`、节点、提交/验收/退回、重开/取消/失败/重试、单个与批量归档/恢复、清理、检查项、验收步骤（`setAcceptance` / `toggleAcceptanceStep`）与锁定/清空规则 |
| `host/actions-memory.js` | 记忆的记住/提议/确认/编辑/替代/归档/恢复与设置更新 |
| `host/actions-sessions.js` | v4：会话台账与关联、会话私有记忆、任务共享笔记、协作者、C 登记工作段与窄 B 内部动作、Fork 前缀识别与继承；v0.5：Hub 派发会话记录、Fork 人工确认来源、会话摘要候选；v0.6：记忆标题、按任务聚焦的摘要与手动会话摘要；v0.7.3：任务进度点、等待登记、唤醒投递与人工重试/取消 |
| `host/session-bridge.js` | v4 Host 事件接线：`agent/created` 注册 per-agent 记忆简报；`agent/pre-step` 记录用户轮次并刷新简报；`tools/result` 窄 B 兜底；镜像归档/恢复状态 |
| `host/http.js` | 上述 HTTP 路由，接收 UI 请求并负责统一错误响应 |
| `host/tools.js` | Agent 工具：`hub_board`、`hub_requirement`、`hub_task`、`hub_session`、`hub_memory`、`hub_module`、`hub_timeline`、`hub_history`、`hub_route`；`hub_task` / `hub_requirement` 暴露验收指引字段与面向人的写作约束，`hub_task` 支持任务笔记、协作者和批量 `archive_many` / `restore_many`，`hub_session` 处理私有记忆/共享/提议/摘要并暴露标题与写作规范 |
| `host/index.js` | 插件组合：安装各动作、路由、工具和系统提示补充（提示中引导先 `hub_board`，派发建议用 `hub_route`） |
| `tests/acceptance.test.mjs` | 验收指引 Host 回归（临时隔离 `DSH_HOME`，不读写真实数据）；`node tests/acceptance.test.mjs` 可复跑 |
| `tests/v4.test.mjs` | v4 Host、会话桥、记忆权限、协作者、Fork 与事件接线回归；`node tests/v4.test.mjs` 可复跑 |
| `tests/archive.test.mjs` | v0.4.2 需求归档联动、恢复边界、验收前提与独立归档隔离回归；`node tests/archive.test.mjs` 可复跑 |
| `tests/v05.test.mjs` | v0.5 批量归档、Fork 手动父会话、Hub 派发会话台账、会话摘要候选、工具和系统提示回归；`node tests/v05.test.mjs` 可复跑 |
| `tests/v06.test.mjs` | v0.6 会话私有记忆标题、自动/手动摘要结构、当前工作范围、旧记忆不改写与工具写作规范回归；`node tests/v06.test.mjs` 可复跑 |
| `tests/v07.test.mjs` | v0.7.2 需求收口总结五节结构、可选“本轮范围”、决策/任务逐点拆分、引用背景一行结论、旧总结与旧纯文本不改写回归；`node tests/v07.test.mjs` 可复跑 |
| `tests/collab.test.mjs` | v0.7/v0.8.1 AI 协同候选、邀请、待协同自动补发、接受/拒绝/撤回/退出/直接加入、共享内容可见性、任务/需求/摘要/事件/任务记忆视图与时间线脱敏、审计事件回归；`node tests/collab.test.mjs` 可复跑 |
| `tests/notes.test.mjs` | v0.7.2 共享笔记来源与审核状态、待确认可见性、提交兜底、任务记忆分节与「协作笔记」汇总、私有记忆按需共享回归；`node tests/notes.test.mjs` 可复跑 |
| `tests/coordination.test.mjs` | v0.7.3 协同进度点、等待登记、all/any 条件、单次唤醒、合并投递、失败重试、人工取消、权限与任务状态边界回归；`node tests/coordination.test.mjs` 可复跑 |
| `tests/inbox.test.mjs` | v0.7.4 需求协调者默认/改派、任务里程碑汇报、收件箱消息已读/关闭/去重与持久化、协调者通知权限回归；`node tests/inbox.test.mjs` 可复跑 |
| `tests/dispatch.test.mjs` | v0.8.0 三档派发模式、会话队列排序/暂停/恢复/清空/改派、自动路由排除与原因、自动新建会话、手动锁定、子代理显式委派与并发上限回归；`node tests/dispatch.test.mjs` 可复跑 |
| `tests/client.test.mjs` | 客户端纯函数/组件回归：执行关系标签、编号展开、描述小节与多级层级解析、项目记忆模板与折叠渲染、记忆标题/预览/折叠判断、批量可选状态、共享顶部 toast 的 overlay 注册与位置、会话关联当前/历史分组、协作等待筛选与进度/等待界面控件、收件箱消息类型与协调会话改派入口、派发模式/队列筛选与界面控件；`node tests/client.test.mjs` 可复跑 |

### 工作区解析

1. `workspaceRegistry.resolveBySession(agent.id)`；
2. 子代理/子会话通过 `parentId` 或父会话 `parentSession` 归属；
3. 会话 `cwd` 匹配唯一主目录/路径；
4. 多个工作区共享同一目录时抛出 `workspace/ambiguous`，不会擅自选择第一个；
5. 无法确定时提示从工作区会话调用或在任务中心界面操作。

### 数据模型与分层持久化

业务对象存 SQLite；`state` 的逻辑形状保持 v1 兼容，供动作、工具与 Client 继续使用：

```
{ version: 1, workspaceId, createdAt, updatedAt, revision, counters,
  modules[], requirements[], tasks[], memories[], taskMemories[], events[] }
```

- 计数器生成 `R-xx / T-xx / W-xx / TM-xx / M-xx / E-xxxx`；不重用编号。
- 事件只追加，每个工作区保留最近 3000 条；`events` 同时驱动时间线、任务/需求/记忆的活动记录与收口检查。`getFullState` 只下发最近 800 条。
- **SQLite schema v2**（v0.3 基线；v0.4 已升到 schema v3，新增内容见第 8 节）：
  - `hub_meta(key, value)`：`schema_version`、`legacy_migrated_at`。
  - `workspaces(workspace_id PK, revision, counters_json, created_at, updated_at)`。
  - `modules`、`requirements`、`tasks`、`memories`、`task_memories`、`events`：每表 `workspace_id` + `id` 复合主键、`data_json` 完整实体，并冗余常用查询列：
    - `requirements`：`status, priority, module_id, source_session_id, updated_at, archived_at`
    - `tasks`：`status, type, priority, size, module_id, requirement_id, source_session_id, executor_session_id, related_to, updated_at, archived_at`
    - `memories`：`status, kind, scope, module_id, source_task_id, source_requirement_id, source_session_id, updated_at, archived_at`
    - `task_memories`：`task_id, updated_at`
    - `events`：`type, action, level, at, task_id, requirement_id, memory_id, module_id, session_id`
    - `modules`：`archived_at, updated_at`
  - 为工作区+状态/模块/需求/来源/执行会话/更新时间/关联回归等建立索引。
- 连接打开时设置 `journal_mode=WAL`、`synchronous=FULL`、`busy_timeout=5000`、`foreign_keys=ON`，并校验 schema 版本（v0.4 可自动把 v2 升到 v3；其他不支持的版本拒绝启动，不自动降级/破坏数据）。
- 写入流程：按工作区加锁 → 读取状态 → 执行动作 → `saveState`（`revision + 1`、事件裁剪；在一个 `BEGIN IMMEDIATE` 事务中按快照做增量的 UPSERT/删除）→ 刷新待发通知。失败时抛出 `HubError`，事务回滚，不落半截状态。
- **旧 JSON 迁移**：`ensureLegacyMigrated` 在首次打开数据库且未记录迁移时运行。若 `workspaces/*.json` 非空：先复制到 `backups/legacy-json-<stamp>/`（连同 `settings.json`），再事务导入每个文件并按实体数组、计数器、`revision` 逐项校验；全部一致才写入 `schema_version` / `legacy_migrated_at` 并删除旧 JSON。任一文件坏 JSON、缺少 `workspaceId` 或校验不一致都会回滚，且原文件保留。若数据库已有工作区数据而旧 JSON 仍在，则拒绝猜测并报错。
- **仍不全量入库**：DSH 会话与消息、工作区注册表、worktree 实体与 Git 仓库、附件与文件、模型设置保持原归属；Hub 的 `settings.json`、备份（`backups/`）与导出（`exports/`）仍是文件。`storageInfo()` 暴露 `backend:'sqlite'`、`file`、`schemaVersion`、`legacyMigratedAt`，随 `GET /state` 返回并显示在设置弹窗。
- **备份/导出**：`backupDatabase()` 用 `node:sqlite` 的在线备份 API 写 `backups/hub-<stamp>.sqlite`；`exportWorkspaceJson(workspaceId)` 写 `exports/workspace-<hash>-<stamp>.json`（内容即该工作区完整 `state`）。二者不改变运行状态。
- **验收指引字段（v0.3，存入现有 `data_json`，不新增 SQLite 表/列，schema 仍为 v2）**：
  - `task.acceptanceSteps[]`：`{ id, action, expect, note, done, doneAt, doneBy }`；`task.acceptanceNote`。`id` 在保存步骤时按 `s1…sn` 重新分配。
  - `requirement.acceptanceGuide`（整体说明）与 `requirement.acceptanceOrder`（任务 id 验收顺序）。归档任务不参与顺序与手册。
  - `requirementTaskOrder(state, req)` 按 `acceptanceOrder` 中已知任务排序，缺失的任务按创建顺序追加，忽略已归档任务/未知 id；`getFullState` 输出归一化后的 `acceptanceOrder`，`compactRequirement` 同样返回归一化顺序。

## 3. 生命周期与规则

### 任务

- 状态：`unclaimed` / `assigned` / `in_progress` / `blocked` / `review` / `done` / `failed` / `cancelled`；归档为 `archivedAt` 独立标记。
- 节点：按类型带默认节点；`claim`（认领）与 `accept`（验收）始终固定，中间节点允许推进；提交后等待验收，退回修改保留上次结果与提交记录（`submissions[]`）。
- 可派发方式：指派给已有会话；派给子代理；新建独立会话（可选 worktree）；并入已有任务的活跃会话（宿主可为 assigned / in_progress / blocked / review）。并入任务有独立生命周期和结果；宿主验收前必须完成/转出/取消所有未完成并入任务。
- 允许一个会话承担多个任务；不自动接取，不自动负载均衡。
- 重开：已完成任务重新打开回到 `in_progress` 并尝试恢复归档会话与缺失 worktree；取消/失败任务重新打开回到待认领并保留 worktree 绑定；所属需求若已 `done` 会自动恢复为 `active`，若已取消/归档会要求先处理需求。
- 失败任务可重试或直接重新派发（`assign`）。
- **缺陷回归**：`task.report_regression`（payload `id` 为原任务，另有可选 `title/description/priority/size/tags`）。原任务必须未归档且状态为 `done`；新任务类型固定 `bug`、默认标题 `[回归] <原标题>`、默认优先级继承原任务/大小默认 S、自动追加 `regression` 标签、`relatedTo = 原任务 id`，并继承原需求/模块（原需求需处于可关联状态；原需求为 `done` 时自动恢复为 `active`，`cancelled / archived / on_hold / draft` 明确报错）。描述未提供时带回归模板（现象/复现/期望/实际/环境/影响范围）。新任务进入 `unclaimed`。日志记录 `regression`（新任务）与 `regression_reported`（原任务）两条事件。同一原任务可被多个缺陷引用。`compactTask` 输出 `relatedTo`、`relatedSource`、`relatedDefects`；交接包含回归来源；原任务不改变状态/结果/历史。
- **验收步骤（v0.3）**：任务创建/更新可带 `acceptance_steps` / `acceptance_note`；`task.set_acceptance` 单独替换步骤与注意事项。步骤支持数组或 JSON 字符串，每步必须含非空 `action` 与 `expect`，`note` 可选，最多 50 条；保存时分别截断到 4000/4000/2000 字符，`id` 重新分配为 `s1…sn`，并重置 `done=false`、`doneAt=null`、`doneBy=null`。仅当任务未归档且状态不是 `review` / `done` 时允许编辑，否则抛 `task/acceptance-locked`。`task.toggle_acceptance_step` 仅在 `review` 状态可用，翻转 `done` 并记录 `doneAt` 与操作者 `doneBy`；未知步骤抛 `task/acceptance-step-not-found`；产生 `acceptance_step` 明细事件。`task.accept` 不强制所有步骤已确认（UI 用黄色警告提示未确认项），验收后步骤与勾选保留；`task.return` 与 `task.reopen`（含 done→in_progress、failed/cancelled→unclaimed）清空勾选但保留步骤内容。`compactTask` 输出 `acceptanceSteps` 与 `acceptanceNote`。
- **执行结果与自动化证据（R-07 / T-46）**：`task.submit` 新增可选 `result_key_points`，写入 `result.keyPoints`；`result.submissionVersion` 按当前提交递增（重提前将旧结果写入 `task.submissions`，旧记录缺少版本时在提交链上补编号），`result.lateEvidence` 初始为空数组。`result.tests` 仍是本次提交绑定证据文本；`task.add_evidence`（payload `id`、`content`）由当前执行者或用户追加一条 `lateEvidence`（`id`、`content`、`addedAt`、`addedBySessionId`、`addedByLabel`、`addedByRole`），不改写 `result.tests`、`submittedAt` 或提交版本；已归档或无结果的 task 分别拒绝（`task/archived`、`task/result-required`），非执行者代理拒绝（`task/not-executor`）。`compactTask` 额外输出 `evidenceHistory`（最近 20 次历史提交的版本、时间、提交人、`tests` 与 `lateEvidence` 元数据；页面仅展示有证据的条目），不暴露完整旧结果给无关页面；旧任务无新字段时按原字段展示，不批量改写。`hub_task` 说明和参数包含 `result_key_points` / `add_evidence`。
- **共享笔记事件权限（R-07 / T-47）**：`filterEvents` 在传入 `sessionId` 时按笔记级权限过滤共享笔记事件（`note-added` / `note-confirmed` / `note-hidden`）。事件日志补充 `noteId`；旧事件缺失 `noteId` 时从标题中的 `TN-xx` 回退识别。`canViewTaskNoteContent` 规则：执行者、作者本人和用户可见全部状态；其他已接受协作者只能看到 `visible` / `confirmed` 笔记；无权会话与待回复邀请方看不到正文。未授权视图保留事件类型/状态/时间，但把 `description` 替换为“共享笔记状态：<可见状态>；正文对当前会话不可见。”；任务、需求、摘要、事件与时间线视图共用 `filterEvents`，其中 `board view=task` 也传入 `sessionId`。任务记忆与 `hub_memory search` 仍只含可见/已确认笔记；`getFullState` 返回给用户 UI 的快照保留全部笔记供审核，不泄露给无权协作者。

### 需求

- 状态：`draft` → `confirmed` → `active` → `done`；旁路 `on_hold` / `cancelled`；归档独立。
- 只有 `confirmed` / `active` 可关联或新建任务；草案不可关联任务。
- `complete` 要求需求下所有任务为已完成或已取消；完成后写入候选总结记忆，并对已完成任务触发安全清理（开启 `autoCleanup` 时先清理再生成总结，以便把未清理项写入遗留项）。
- **收口总结模板（v0.7.1/v0.7.2）**：候选记忆以 `需求 R-xx「标题」已收口。` 开头，随后按五节组织：
  1. **目标达成情况**：先写目标，再保留需求描述中的背景描述、任务目标、完成后的样子，以及可选的“本轮范围”“不在本轮范围”（描述里的小节名归一成 `###` 标题；“本轮范围”只写本次实际纳入并交付的能力或改动边界，不是任务流水、测试步骤或长期规划，没有明确范围或与任务目标/任务重复时省略）；
  2. **关键决策**：每个决策一个 `### 决策 N：标题` 小节，按决定 / 原因 / 影响与边界分行；只使用已完成任务引用/产出的决策、约定、架构、踩坑类记忆，没有则写明没有单独记录；
  3. **任务**：每个已完成任务一个 `### T-xx「标题」` 小节，结果按句拆成编号要点；
  4. **关联背景**：被引用/产出的总结类记忆只留一行结论，不复制整篇正文；
  5. **遗留**：已取消任务、清理 warnings、风险/下一步、待确认候选、保留 worktree 与清理提示，每条一行，最多 6 条；没有则写「无已知遗留项」。
  W-04、W-05 经用户确认按新模板分别重排并保持候选；其他旧总结候选保持原文，不批量改写。模板细节见 12.7、12.8。
- 自动激活：已确认需求下的首个任务进入执行/进行中时自动切到 `active`；对已完成需求报告回归也会重新激活。
- 取消需求前必须处理掉未完成任务；取消时把该需求/任务产生的候选记忆标为待复核（仅候选记忆，不修改生效中记忆）。
- 归档/恢复（v0.4.2）：已完成需求的归档要求其未归档任务全部为 `done`，否则抛 `requirement/unaccepted-tasks`；已取消需求要求其未归档任务全部为 `done` 或 `cancelled`，否则抛 `requirement/open-tasks`。归档需求会在同一动作中归档其下未归档任务并设置 `archivedWithRequirementId`；恢复需求只恢复带该标记的任务。详见第 9 节。
- **验收指引（v0.3）**：`requirement.acceptanceGuide` 与 `acceptanceOrder` 由创建/更新需求保存；`acceptance_order` 必须是任务 id 数组，每一项都属于该需求且未归档、不能重复，否则抛 `requirement/acceptance-order-invalid`；更新时若未列全，按当前顺序把剩余任务追加到末尾。需求详情的「验收」页签读取归一化后的顺序，把整体说明与各任务验收步骤聚合展示；步骤与勾选仍只存在任务上，在总览中只读，验收/勾选通过「打开任务验收」回到任务完成。需求归档后只读，不参与顺序与手册的任务会被忽略。

### 记忆

- 项目记忆：`candidate`（候选等待确认）→ `active`（生效，可被派发引用）→ `superseded`（已替代）/ `archived`（已归档）；`remember` 直接 active，`propose` 产生 candidate。不自动删除。
- 任务记忆：每个任务一份，随任务提交自动生成/更新，可在任务详情与记忆清单/图谱查看。
- 派发/创建任务时按范围与相关度引用生效中的项目记忆；提交结果可带一组 `memory_candidates`（JSON），重复提交时相同来源+标题+内容的候选不会重复生成；需求收口总结候选同样去重。
- 需求/任务来源取消时的「待复核」仅作用于候选项。

### 路由建议

- `HubService.routingSuggestions(state, task)` 是 Host 侧唯一实现，返回按分数排序的建议项（至少包含独立会话 / 子代理 / 待认领池；有候选宿主时含并入项），首项 `recommended: true`，并带理由、候选 `hostTaskId`、推荐 worktree 等字段。只读，不派发、不改任务。
- `getFullState` 为每个未归档、无执行者且状态为 `unclaimed` / `failed` 的任务预计算 `state.routing[taskId]`；`compactTask` 同样附带 `routing`。工具 `hub_route` 对已有任务或草稿调用同一函数并返回 `{ workspace, target, suggestions }`。
- Client 的 `routingSuggestions` 优先使用服务端 `state.routing`，自己只作为兜底/草稿预览。

### 清理（默认开启，可在设置关闭）

触发：任务验收通过、需求关闭（完成/取消）。自动清理只处理：

1. **Worktree**：只有当共享同一路径的其他任务都已关闭，工作区干净，且分支未超前基线（或已合并到基线分支）时移除 checkout，保留分支/提交；共享任务的所有副本同步清理标记。保留项会在任务清理结果/收件箱里提示。
2. **任务专属会话**：必须是任务中心为该会话创建的（通过该会话承担过的任一任务判断 `createdByHub`），当前没有其他未关闭任务，且没有保留中的 worktree，才归档（不删除消息）。用户自己的会话不自动归档。

取消/失败不触发自动清理，但允许显式 `task.cleanup` 手动清理安全项。重开任务时，即使副本缺少 `cleanedAt` 但目录已缺失，也会尝试通过 worktree 服务恢复并同步共享任务副本。

### worktree 生命周期

- 新建：`createTaskWorktree(ws, task, agent)` 通过真实 `worktrees.create(agent, { name })` 创建；`name` 基于任务编号（小写），若对应本地分支已存在则依次尝试 `<name>-2` … `<name>-50`，避免重名。记录 `{ path, branch, baseCommit, repositoryRoot, baseBranch, createdAt, cleanedAt }`。
- 复用：`enterTaskWorktree(task, agent)` 对未清理的 worktree 先确认目录存在，再以 `worktrees.enter(agent, { name: path.basename(wt.path) })` 让目标会话进入。
  - `dispatch_session`：任务已有保留 worktree 时，无论是否传 `worktree` 都进入并复用，不新建；失败则归档刚创建的空白会话并抛 `task/worktree-reuse-failed`。只有没有保留 worktree 且 `p.worktree` 为真时才新建；非 Git 工作区新建失败仍按 v1 记录 warning 并降级为原工作目录执行。
  - `claim` / `assign`：目标会话会尝试进入任务保留中的 worktree；失败抛 `task/worktree-reuse-failed`，不改变任务执行者。
  - 既有 worktree 被复用时保留原 `path/branch` 绑定，不重写 `worktree` 元数据。

### 独立会话与子代理

- 独立会话：`sessionController.create({ workspaceId })`，尝试用 `sessionTitle.rename` 命名为 `T-xx · 任务标题`（回退 `sessionController.rename`）；可选通过 `worktrees.create` 创建 worktree；通过 `agent.followup` 发送交接包后进入 `assigned`，执行者认领后转 `in_progress`。
- 子代理：`subagents.startActivation({provider:'spawn', ...})`，启动即视为接取，直接进入 `in_progress`；父会话为调用会话或 `parent_session`。
- 通知：所有通知在状态保存后 flush；来源为 `{ kind: 'workspace-hub' }`（若为任务结果卡片则附 `hub.cards` 元数据）。通知失败转为 warnings，不回滚已完成的状态变更。去重目标：同名发起会话与需求发起会话只发一次。
- 会话不可达/不存在时通知失败不影响任务状态；结果与记忆照常保留。

## 4. Agent 工具

| 工具 | 用途 |
|---|---|
| `hub_board` | 看板视图：`summary` / `tasks` / `requirements` / `memories` / `modules` / `events` / `task` / `requirement` / `memory`，支持状态、类型、模块、需求、级别、limit 过滤 |
| `hub_requirement` | 需求动作：create / update / confirm / start / complete / hold / resume / cancel / reopen / archive / restore；字段新增 `acceptance_guide`（整体验收说明，空字符串清空）与 `acceptance_order`（任务 id 数组）；v0.4.2 起 `archive` 校验归档前提并联动归档其下任务，`restore` 只恢复随需求自动归档的任务 |
| `hub_task` | 任务动作：create / update / claim / assign / dispatch_session / dispatch_subagent / attach / release / block / unblock / update_node / submit / accept / return / reopen / cancel / fail / retry / archive / restore / archive_many / restore_many / cleanup / checklist_add / checklist_toggle / checklist_remove / report_regression / set_acceptance / toggle_acceptance_step；字段新增 `acceptance_steps`（`{action, expect, note?}` 数组）、`acceptance_note`、`step_id`、`ids`（批量归档/恢复的任务 id 数组） |
| `hub_session` | 会话私有记忆与协同：note / share / propose / summarize / task_note / add_collaborator / remove_collaborator；`note` 支持 `title`，工具描述要求私有笔记有短标题、按类型使用短小节和编号要点；`summarize` 生成或复用会话私有的摘要候选，不自动共享或提议 |
| `hub_memory` | remember / propose / confirm / edit / supersede / archive / restore / search |
| `hub_module` | list / create / update / archive / restore |
| `hub_timeline` | 读取事件时间线（级别、类型、模块、任务/需求/记忆过滤） |
| `hub_history` | 会话检索（关键词、limit、模块、时间范围、是否含归档会话、搜索字段） |
| `hub_route` | 只读路由建议；可传 `task_id`，或草稿 `title/type/priority/size/module_id/requirement_id/tags`；返回 `workspace`、`target`、`suggestions`；不自动派发 |

工具层 `compactPayload` 保留显式传入的空字符串，使文档中的“空字符串清空/解除关联”生效。`report_regression` 的 `task_id` 表示原任务；`set_acceptance` 使用 `task_id` + `acceptance_steps` / `acceptance_note`，`toggle_acceptance_step` 使用 `task_id` + `step_id`；`archive_many` / `restore_many` 使用 `ids`。`hub_task`/`hub_requirement` 描述与系统提示同步说明了验收指引字段、动作与锁定规则，v0.5 起还要求标题与说明面向没看过前文的读者、引用编号带对象标题或解释、多要点使用小节标题和编号列表。v0.6 起 `hub_session` 的 `title` 字段既用于私有笔记标题也用于项目候选标题，`content` 说明要求短小节与编号要点，`SESSION_MEMORY_GUIDE` 给出各类型的结构。

## 5. HTTP 接口

- `GET /state`：返回 `{ ok, version: '0.8.3', workspaces: [{id,title,path,mode}] }`（仅已纳入；另带 `allWorkspaces`）；`GET /state?workspaceId=...` 返回完整状态（工作区、需求/任务/记忆/事件后 800 条、`state.routing`、`state.dispatchMode`、归一化后的需求 `acceptanceOrder`、会话方向/会话摘要、Agent 状态、收件箱（待处理 items + 汇报 messages）、设置（含 `dispatchModes`）、`storage`、服务器时间；另带 `allWorkspaces`）。
- `POST /action`：`{ workspaceId, action, payload }`；需要请求头 `x-workspace-hub: 1`；返回完整状态加 `result`；动作名以 `module.`、`requirement.`、`task.`、`memory.`、`session.`、`settings.` 开头，对应 Host 方法（v0.3 的验收动作/字段保留；v0.4 新增 `task.add_note/add_collaborator/remove_collaborator` 与 `session.turn/ignore/add_memory/propose_memory/share_memory/register_task/auto_task/set_archived/resolve_fork`）。
- `POST /search`：`{ workspaceId, query, limit?, fields?, module_id?, time_range?, from?, to?, include_archived? }`；需要请求头 `x-workspace-hub: 1`；`time_range` 为 `24h / 7d / 30d`（或 `all`）；若给出数值 `from` / `to`（毫秒时间戳，均为闭区间边界）则优先按 `eventTime` 范围过滤；`include_archived` 默认包含归档会话（传 `false` 排除），`fields` 限 `title / prompt / response / thinking / tool-call / tool-result`。返回命中条目（标题、cwd、时间、归档标记、`match` 的片段/字段/序号/高亮、`relations`：关联任务/需求/模块/记忆、`hasMore`、`complete`、`available`）。
- `POST /backup`：需要 `x-workspace-hub: 1`；忽略请求体；返回 `{ ok: true, backup: { file, at, size } }`。
- `POST /export`：需要 `x-workspace-hub: 1`；请求体 `{ workspaceId }`（必填且工作区必须存在）；返回 `{ ok: true, export: { file, at, size, workspaceId } }`。
- 请求体上限 2 MB；错误统一返回 `{ok:false,error}` 与 4xx/5xx。UI 的 POST 均带自定义头；认证/同源由 DSH 路由层承担。

## 6. Client 结构

- 顶层 `CSS`（DSH 主题 token，浅/深色自动跟随）；样式通过 `ctx.effect` 注入与清理，不替换 DSH 根界面。v2 将次要文字 `--wh-muted` 调整为与主文字混合，主按钮 `--wh-accent-fill`、危险实心按钮 `--wh-danger-fill` 使用固定可读填充色（避免深色 token 下白字白底），徽标红改为 `#c53030`。
- `sidebar.panellist`：`id=workspace-hub` 的「任务中心」入口；`HubIcon` 订阅模块级 `hubBadge` 计数并显示待处理徽标；`apply` 启动 6 秒轮询汇总所有工作区收件箱数量，作为侧栏徽标。
- `main` key `workspace-hub`：`HubPage` 全局面板（任务/需求/记忆/历史四页签、收件箱弹层、设置、新建/编辑/回归弹窗、3 秒状态轮询；页面隐藏时暂停）。任务视图含树形/看板、状态/类型/优先级/执行者/归档筛选、路由建议区；收件箱含待办聚合。
- `Dialog`：Escape 关闭；Tab / Shift+Tab 焦点捕获在弹窗内可聚焦元素间循环；关闭后恢复打开前的焦点；自动聚焦第一个输入或主按钮（`data-autofocus` 优先）。
- `sidebar.right.pane.tab` key `workspace-hub-tasks`：`SessionTasksTab` 会话右侧任务页签；引导卡由 `sidebarRightTabs.register` 注册；接收 `sessionId`，解析工作区并轮询状态。显示本会话发起/负责的任务、可认领池、当前需求、并入任务；待验收卡片可查看结果、验收并归集、退回修改；已完成卡片新增「报告回归」。流程内「＋ 新建任务」会把当前会话作为来源传给全局面板（新建的任务/需求记录 `sourceSessionId`）。
- `conversation.chat.user.before`（chain，`select=taskResultSelector`）：当 `workspace-hub` 通知消息的 `source.hub.cards` 含 `task-result` 时，在消息气泡上方渲染「任务结果」卡片（任务编号、状态、标题、摘要、可展开的改动/测试/风险/下一步，按钮：查看结果 / 验收并归集 / 在任务中心查看）。验收调用 `POST /action` 的 `task.accept`，成功后本地状态改为已完成。
- `conversation.input.dock`（id `workspace-hub-req`，order 15）：`SessionRequirementDock` 在输入框上方显示当前会话关联需求的上下文条（需求编号、标题、任务数与任务状态摘要），点击通过 `sidebarRight.openTabIn(sessionId, 'workspace-hub-tasks')` 打开右侧任务面板；无法打开右栏时回退到任务中心页。v0.4.1 起该条不再使用固定 `840px` 宽度，而是与 DSH 的 GoalBar、TodoPanel 使用同一套 composer 几何变量（`--dsh-composer-card-max-width`、`--dsh-composer-side-clearance`、`--dsh-composer-dock-inset`，`max-width = 卡片最大宽度 - 4 × inset`），采用 36px 浮动卡片、单行省略、右侧「任务面板」入口；视口 ≤760px 时隐藏任务计数与入口文字，仅保留图标、标题与箭头。
- **缺陷回归 UI**：`RegressionModal` 在新任务/右侧任务页签中共用；原任务详情有「回归自 T-xx」/「关联的回归缺陷」提示条与可跳转标签；`TaskDetail` 通过 `openTask` 在回归缺陷间跳转；创建成功后自动打开新缺陷。
- **验收步骤 UI（v0.3）**：`TaskDetail` 在「验收标准」后渲染「验收步骤」区：每步含圆形确认按钮、序号、操作、`应看到` 预期与可选注意；仅 `review` 状态下可点击（`task.toggle_acceptance_step`），其他状态禁用并在 `done` 状态保留记录。`非 review/done 且未归档` 状态显示「填写/编辑验收步骤」，打开 `AcceptanceStepsModal`（`Dialog`，每行操作/应看到/注意，可添加/移除；保存调用 `task.set_acceptance`）。任务级 `acceptanceNote` 显示在步骤下方。任务头部的验收进度、列表/右侧任务卡片的小进度均由 `acceptanceSteps` 计算；任务详情侧栏新增「验收进度」卡片。`AcceptanceStepsNote` 在验收弹窗中提示未确认步骤（黄色）或全部确认（绿色）；`task.accept` 后端不强制所有步骤勾选。`退回修改`/`重新打开` 的说明文字明确勾选将清空；对应 Host 规则见第 3 节。
- **任务验收与结果可读性 UI（R-07 / T-46）**：`acceptanceReminderInfo(task)` 统一计算人工验收步骤的 `done/total/remaining` 与阶段文案：`review` 且仍有未确认时显示“还有 N 项人工验收步骤未确认”，全部确认时显示“人工步骤已全部确认，待用户验收”，`done` 状态才写“验收已完成”；任务详情横幅、侧栏「验收进度」、验收弹窗 `AcceptanceStepsNote`（任务详情与右侧任务面板共用）都使用该 helper。对话内 `TaskResultCardItem` 不直接持有实时步骤状态，只显示“人工验收步骤状态请前往任务中心核对”，主按钮改为「前往验收」，不再从卡片直接 `task.accept`。`ResultFields` 改为纵向摘要、关键要点、风险与限制（始终显示）、改动、后续建议、折叠的技术追溯；自动化证据从原「测试」结果字段拆出，`AutomationEvidenceSection` 展示绑定当前提交的 `tests` 与稿次、`lateEvidence` 补录（标注未绑定本次提交及时间/操作者）、可折叠的历史验证记录，并标注证据只读、不进入人工步骤计数；`TaskDetail` 提供「补录验证证据…」弹窗（`task.add_evidence`）。`SubmitResultModal` 增加关键要点与自动化验证证据字段；`TaskMemoryModal` 结果弹窗复用 `ResultFields` 并保留测试文本。旧结果/旧步骤文本仅展示层分层，不改写；技术追溯只展示当前稿次、提交时间/人及证据入口，旧历史版本只列证据摘要。
- **记忆页与共享笔记 UI（R-07 / T-47）**：`MemoryView` 列表卡片改用 `memoryCardPreviewText(content, 150)` 只显示纯文本预览（3 行截断），不再嵌入可展开的 `MemoryStructuredText`；完整结构化阅读在右侧 `MemoryDetailPanel`。窄屏（≤860px）列表与详情通过 `.wh-mem-body` / `.mobile-detail` 切换：`openListMemory` 在窄屏选中卡片后显示详情，详情顶部出现 `memoryBack`「← 返回记忆列表」，点击恢复列表。项目记忆详情的来源会话显示会话标题或“未命名会话”，不再显示短会话 ID。任务详情共享笔记使用 `sharedNoteTitleOf` 从正文首标题/首句生成笔记名称，作者经 `sessionNameOf` 显示会话标题、缺失回退“未命名会话”；正文使用 `MemoryStructuredText`（可折叠长文），并传入 `sentenceReading`。`splitReadableSentences` 在不修改原文的前提下把长段按换行和句末标点（`。！？；;` 及英文句末）拆成句子/要点，括号与行内代码内的分号不拆；`ReadableLines` 以列表逐句渲染，用于共享笔记正文、任务结果的摘要/关键要点/风险与限制/改动/后续建议/验证记录、自动化证据（当前绑定、提交后补录、历史记录）以及对话结果卡；`StructuredDescription` 在 `sentenceReading` 下将段落和列表项内多句分别换行显示。Host 侧 `splitReadableItems` 把提交结果字段拆成条目，保留括号/方括号/行内代码内的分号，并在条目开头剥离“改动：/验证：/风险：/下一步：”这类重复标签。`buildFallbackSharedNoteContent` 生成的兜底笔记以 `## 结果` 编号列表和 `## 交接` 分组嵌套列表组织（顶层“改动/验证/风险/下一步”，各文件组与验证项为 `1.1`、`1.2` 子项）；`finalizeTaskMemory` 同样使用 `splitReadableItems` 生成逐条编号的结果、改动、验证、风险与下一步。提交结果字段建议每个独立要点单独一行；旧历史笔记不批量改写。待确认/不共享提示与“确认共享”“不共享…”按钮保留，原因仍可选。
- **需求验收页（v0.3）**：`RequirementDetail` 新增「概览 / 验收」子页签（`subView` 状态）。验收页包含：需求级说明文本域（本地 `guideDraft`，有未保存标记与「保存说明」按钮，`requirement.update` 提交 `acceptance_guide`）；按 `acceptanceOrder` 排序的任务列表（每项显示任务状态、步骤数与已确认数，可上移/下移，`requirement.update` 提交 `acceptance_order`）；选中任务的只读验收步骤总览、任务级注意事项与「打开任务验收 →」（调用 `openTask`）。验收页不渲染原有概览栏。`requirement.update` 后 `getFullState` 返回的归一化顺序立即生效。
- **设置弹窗**：显示持久化后端、数据库文件、schema 版本；「备份数据库」「导出当前工作区 JSON」调用 `/backup`、`/export` 并展示返回文件路径；保留自动清理开关与保存。
- **历史时间线/搜索**：时间线支持 `all / 24h / 7d / 30d / custom`，自定义起止日期按本地日界换算并含结束日全天；搜索支持同样范围和自定义日期（发送毫秒 `from/to`），开始日期晚于结束日期或自定义未填任一端时在客户端给出提示，重置筛选同时清空日期。搜索结果在 `match.seq != null && match.snippet` 时显示「定位消息」。
- **定位消息**：`locateSearchHit` 先通过 `tryOpenSession` 打开命中会话，随后轮询会话 DOM（`[data-chat-node-key]` / `[data-chat-turn]`）查找规范化后的片段文本（按 `…`/换行拆分，至少 3 个字符），命中则 `scrollIntoView` 并用 Web Animations 高亮，约 7.6 秒未命中则注入全局 toast 降级提示；不修改消息、不调用 DSH 内部定位 API。
- 全局 `hubNav` 小桥接：右侧面板跳转到任务/需求/记忆/历史时传递 `{ workspaceId, tab, taskId?, reqId?, memKey?, histMode?, sourceSessionId? }`；`sourceSessionId` 作为 HubPage 中新对象的来源会话，来源只保留短时间（1.5 秒内重挂载不丢，避免 StrictMode 双执行误清）。
- `requestHubNav` 的 `sourceSessionId` 也被对话卡片与需求条用于跳转到全局面板。

### 任务结果通知载荷

`HubService.sendToSession` 对任务提交结果通知追加：

```json
{
  "kind": "workspace-hub",
  "hub": {
    "cards": [{
      "type": "task-result",
      "workspaceId": "…", "taskId": "T-xx", "title": "…",
      "requirementId": null, "status": "review",
      "summary": "…", "changes": "…", "tests": "…", "risks": "…", "nextSteps": "…",
      "submittedAt": "ISO 时间", "submittedByLabel": "…"
    }]
  }
}
```

普通通知（验收通过、退回、重开、需求收口等）保持 `{ kind: 'workspace-hub' }`。

## 7. 当前已知边界与验证

- 验收指引 Host 回归：`node tests/acceptance.test.mjs` 56/56 通过（Node 24+，使用临时隔离 `DSH_HOME`）；覆盖创建/编辑/校验、提交后锁定、勾选/取消、退回与重开清空、验收保留勾选、需求说明与顺序、持久化/事件/导出以及工具字段。界面人工走查见 README 验证说明。
- 验收指引仍需人工填写，不自动生成步骤；未确认验收步骤时仅黄色强提示，仍可验收（与已确认原型一致）；不提供“不适用”标记。
- 验收步骤的“锁定”按任务状态实现（`review` / `done` 只读，退回或重开清空），任务中心没有按用户身份的权限模型；“谁可以点验收”沿用现有任务中心的能力边界。
- 需求「验收」页签只读聚合步骤，勾选与验收需在任务中完成；归档任务不参与验收顺序与手册。
- 不提供自动接取/邀请空闲会话、任务删除、自定义类型；验收/归档/完成需求属于人工或发起会话收口动作。
- 需求/任务/记忆的「删除」均未提供；归档/替代保留恢复能力。
- 非 Git 工作区不能真实创建 worktree（会 warnings 并回退为工作区目录执行）；保留中的 worktree 目录缺失/不可进入时，复用（派发/认领/指派）明确失败，需要先恢复或清理。worktree 相关逻辑由临时 git 仓库与真实 DSH 服务探针分别验证；派发路径的 Hub 接线有 mock 用例，认领/指派复用同一 `enterTaskWorktree` 但没有单独用例；本次也未在真实 Git 工作区的 UI 中完整跑一遍 `dispatch_session(worktree=true)` 成功路径。
- 未启用 SQLite FTS（可选后续：trigram 分词 + 短查询回退 LIKE）；历史搜索仍依赖 DSH 索引覆盖，索引未完整时以 `complete:false` 提示。
- 「定位消息」为 DOM 启发式，依赖消息已渲染且片段文本仍匹配；未命中会降级提示。未用真实命中条目做端到端点击验证。
- 自定义日期筛选的日期输入与响应式布局已实机检查；搜索自定义范围发送 `from/to` 与后端过滤有测试覆盖，但未在 UI 中写入日期执行完整查询。
- 右侧「任务」页签的“本会话发起”依赖任务/需求的 `sourceSessionId`；从全局面板直接新建且未经右侧面板进入时不归属某个会话。
- 缺陷回归弹窗在 UI 上未用真实已完成任务实机走完（后端/工具/持久化测试通过）。
- Host 写锁与 SQLite 连接按单个 DSH Host 进程设计，不支持多个 DSH Host 进程并发写同一个 `hub.sqlite`。
- 插件卸载不会自动删除 `%DSH_HOME%\workspace-hub` 下的数据库、备份与导出；如需重置请先备份。旧的 v1 JSON 文件若曾被手动保留在别处，插件不会再次自动导入（迁移标记已写入 `hub_meta`）。

## 8. v0.4 工作区纳管、会话桥与记忆协同

### 8.1 工作区纳管与 HTTP

- `workspace_modes` 是全局表：`workspace_id`、`mode(manual|auto)`、`updated_at`。没有记录即“未纳入”。`schema v2→v3` 自动迁移时，只为已有 `workspaces` 行补 `manual`；后续新建的 DSH 工作区没有记录。
- `GET /state`（不带 `workspaceId`）返回 `workspaces`（仅已纳入）和 `allWorkspaces`（全部 DSH 工作区及模式，用于管理弹窗）。`GET /state?workspaceId=...` 也带 `allWorkspaces` 和 `workspace.mode`。
- `POST /workspace-modes`，body `{ modes: { [workspaceId]: 'manual'|'auto'|null } }`；`null` 表示移出管理。返回 `workspaces`/`allWorkspaces`。移出只删模式行，不删任何任务中心数据。
- `HubService.handleAction`、`getFullState`、`boardForWorkspace`、`searchHistory` 都先要求工作区已纳入；Agent 对未纳入工作区调用工具时会得到 `workspace/not-managed`。UI 的工作区选择器只显示已纳入项。
- 管理弹窗单页完成「已纳入列表 + 新增工作区」：只列出未纳入项，可多选纳入，新增默认 `manual`；保存一次性提交变更；没有批量设置按钮。

### 8.2 会话台账、关联与任务产生

- 新增表：`session_records`（`id=sessionId`，标题/最后消息/轮次/模式/跟踪/归档/Fork 信息）、`session_links`（每个目标一条，`sessionId|targetType:targetId`，关系 `reference/created/executing/collaborator/inherited`，轮次锚点/轮次集合）、`session_memories`（`SM-xx`）、`task_notes`（`TN-xx`）；`tasks` 的 data_json 新增 `sourceTurn/sourceSessionTitle/collaborators` 等字段（按需）。
- `session-bridge.js`：
  - `agent/created`：对已纳入工作区中的顶层普通会话（非 subagent/side/rewind）注册 agent 级 systemPrompt 记忆简报；Fork/普通会话均可；Hub 派发任务会话在派发时由任务动作写入台账（`source = dispatch`），也可得到简报。
  - `agent/pre-step`：只取 `source.kind==='user'` 且带文本的消息，调用 `session.turn` 去重逐条记入台账；解析 `T-xx`/`R-xx` 为只读引用。每轮 step 前都刷新简报，手输普通询问不会创建任务。
  - `tools/result`：仅对无执行/创建类任务关联、模型未登记、会话尚无工作链接的顶层普通非 Fork 会话，在成功的 `write`/`edit`/`apply_patch`/`str_replace_editor`（非 view）调用后，延迟调用 `session.auto_task`（窄 B）。`bridgeAutoTask` 再次校验 auto 模式、会话存在且未忽略/归档、非 Fork、非 Hub 派发、无工作关联；成功后调用登记逻辑，只创建第一项任务。之后由台账链接阻止再次触发。
  - `workspace/session-archived` / `workspace/session-unarchiving` 异步同步台账归档状态；归档后不再追加。
  - `session.turn` 对 auto 工作区首轮建台账；手动工作区不自动建台账，但显式认领/登记/写私有记忆已建立台账后，后续用户消息继续记录。Hub 派发任务会话在派发时写入台账（见第 10 节）；子代理仍不自动新建台账。
- A：`task.create` 在模型从会话调用时绑定 `sourceSessionId`/`sourceTurn` 并写 `created` 关联；`task.claim` 升级为 `executing` 并转移唯一执行者。系统提示要求实际工作请求时 create 后立即 claim；确认/询问不得创建或认领。
- C：`session.register_task` 为一段当前工作建立任务并认领给该会话；可关联已确认/进行中需求或显式新建需求（新建需求自动确认并开始，以满足现有任务归属状态机）；`task.add_collaborator` 由用户或执行者添加协作者。
- `recordTaskLink` 在任务执行者变化时把旧执行者的 `executing` 关联降为 `reference`；`collaborators` 与执行者互斥；协作者不获得提交权（沿用 `assertExecutor`）。初始化时为旧库中“普通会话作为执行者”的任务补台账/执行关联（包括 Hub 派发会话；不补子代理）。

### 8.3 记忆分层与权限

- 会话私有记忆（SM）：`session.add_memory` / `session.propose_memory` / `session.share_memory` / `session.ignore`。Agent 只能操作自己的会话；普通用户可从 UI 以会话身份操作。私有笔记默认不注入其他会话。
- 任务共享笔记（TN）：历史协作者笔记仍可读；现行权限以 T-60 为准，`task.add_note` 仅由执行者或用户直接补充，协作者获准后用 `deliver_report`。提交任务时沿用 `finalizeTaskMemory` 生成正式 TM；交接包 `buildHandoff` 会带上最近共享笔记和已有 TM，会话记忆简报也会带上关联任务的 TM/共享笔记。
- 项目记忆（W）：会话/任务笔记提议产生 `candidate`（记录 `sourceSessionId/sourceTurn/sourceSessionMemoryId`）；`memory.confirm` 后 `active`。`sessionMemoryBrief` 只取 `active` 且范围匹配项目记忆，并带当前会话自己的私有记忆与关联任务 TM/笔记；候选与其他会话私有记忆不注入。`memory.propose` 支持 `source_session_id/source_turn/source_session_memory_id`。
- 权限：会话/任务私有与协作者规则在动作层按 `sessionId` 校验；没有独立用户账户/角色系统，本地能访问 `hub.sqlite` 或调用 UI HTTP 的人视为管理员。任务协同权限沿用现有 `assertExecutor`，协作者不能提交/改状态。

### 8.4 Fork 继承

- 普通 Fork 的 header 不保留来源会话 ID（0.4.0-rc.2 实测契约）。子会话进入时 `session.resolve_fork` 用其 `inheritedEventCount` 对应的前缀事件哈希，与当前在线、已有台账的会话逐一比较，唯一匹配时才继承；找不到/多个匹配时保留“来源待识别”，不做猜测。
- 继承时把父会话未归档私有记忆复制成子会话的新 SM（`inheritedFrom/inheritedFromMemoryId`，重置共享/候选引用），任务与需求关联以 `inherited` 只读复制（保留来源关系 `inheritedFromRelation`），不改变任务执行者，也不会复制任务笔记或项目记忆（它们按实时共享范围读取）。
- 子会话自己的私有笔记/后续变更不会回写父会话；父会话后续私有笔记也不会自动进入已存在的 Fork 快照。`resolve_fork` 也接受 `parent_session_id` 作为显式来源；v0.5 起右侧会话面板为“来源待识别”的 Fork 提供手动选择父会话入口，确认后记录 `forkResolvedBy = manual` 并显示“人工确认”。

### 8.5 客户端界面

- HubPage 增加 `allWorkspaces` 与「管理工作区」弹窗；只是纳入/模式/移出，不创建/删除 DSH 工作区。没有已纳入工作区时显示引导与管理入口。
- 新增「会话记录」页签：显示会话、最后消息、模式、Fork/归档状态、全部关联（可跳任务/需求）和私有记忆；搜索覆盖这些文本。
- 会话右侧「任务」页签新增「会话台账与关联 / 会话私有记忆」：进入时持续轮询当前工作区 state；可登记当前工作段、添加私有笔记、共享到有权限的关联任务、提议项目候选、不跟踪。登记弹窗支持已确认/进行中需求或显式新建需求。
- 任务详情新增「协同与共享笔记」：显示执行者/协作者、添加/移出协作者、共享笔记历史与用户补充输入；来源轮次展示在产物区。任务执行/提交按钮仍按既有执行者状态机控制。
- 工具/协议：新增 `hub_session` 工具、`hub_task` 的 `add_note`/`add_collaborator`/`remove_collaborator`；系统提示已改为 v4 工作流。

### 8.6 v0.4 验证与边界

- `node tests/v4.test.mjs`：58/58 通过（隔离 `DSH_HOME`，含会话桥真实事件处理器接线、窄 B 与排除条件、Hub 派发会话台账、私有/共享/项目记忆注入、协作者、Fork 前缀识别、工具 schema）；`node tests/acceptance.test.mjs`：56/56 通过。
- 隔离库 v2→v3 与真实库快照验证：既有 R-01（验收步骤/说明）、T-01..T-06、W-01、任务记忆、事件保留；新增集合可持久化并重开读回。真实库迁移前备份见 README。
- **Fork 限制**：自动继承依赖父会话仍在线且继承前缀能唯一匹配；冷父会话/不唯一时显示“来源待识别”，可在右侧会话面板手动选择父会话补来源，也可用服务层 `session.resolve_fork`（要求子会话在线、父会话已在台账中）。不是所有 DSH 原生 Fork 都能自动识别父会话。
- **窄 B 限制**：只覆盖文件写入/编辑类工具，不因 bash/终端命令建任务；不处理已有执行/创建类关联后的归属；不替代 A 或 C。
- **UI 限制**：工作区管理的实机只打开/核对并取消，没有在真实库保存模式变更；私有笔记/共享/候选确认的核心逻辑及 API 由自动化覆盖，实机只读核对页面与弹窗。v0.5 增加客户端纯函数回归（`tests/client.test.mjs`），但完整浏览器级 UI 自动化尚未建立。

## 9. v0.4.2 需求归档联动

### 9.1 归档前提

- 仍只有 `done` 或 `cancelled` 的需求可以归档；未完成/进行中需求仍抛 `requirement/invalid-state`。
- **已完成需求**：其下未归档任务必须全部为 `done`（已验收通过）。仍有未归档的 `cancelled` / `failed` 等任务时抛 `requirement/unaccepted-tasks`，并在错误信息中列出任务编号与状态。已取消或失败的任务可先单独归档（`task.archive` 允许终态任务）；之后需求归档只处理其余未归档任务。
- **已取消需求**：其下未归档任务必须全部为 `done` 或 `cancelled`，否则抛 `requirement/open-tasks`。取消需求本身已要求全部任务关闭，因此正常取消的需求可以直接归档其下任务。
- 已经单独归档的任务不参与上述阻塞判断，也不会被需求归档再次改写。

### 9.2 联动归档与恢复

- 需求归档在同一动作、同一写事务中给所有未归档的关联任务写入 `archivedAt` 和 `archivedWithRequirementId = 需求 id`；不改变任务状态、结果、验收、记忆或执行者。
- 需求归档返回 `archivedTaskIds`，并在需求归档事件的描述中列出本次一起归档的任务；每项任务另记一条 `detail` 级 `task/archived` 事件（描述含「随需求 R-xx 一并归档」）。此前已经单独归档的任务不重复产生事件。
- 需求恢复只恢复 `archivedWithRequirementId === 当前需求 id` 且仍处于归档状态的任务；同时清除这些任务的 `archivedAt` / `archivedWithRequirementId`，返回 `restoredTaskIds`，并记录需求与任务的恢复事件。
- 单独归档的任务没有该标记，保持归档；单独恢复某个随需求归档的任务（`task.restore`）会清除该任务的标记，之后恢复需求不会再动它。
- `task.archive` / `task.restore` 单独操作时都会清空 `archivedWithRequirementId`。`compactTask` 暴露该字段，任务详情在归档提示中显示「随需求 R-xx 一并归档」及恢复规则。
- v0.4.2 之前已经归档的需求没有这些任务标记；恢复它们时只恢复需求本身，不会猜测或批量恢复此前已经单独归档的任务。

### 9.3 UI 与工具

- 需求详情：归档按钮在前提不满足时禁用；已完成需求下存在未归档的未验收任务时，顶部显示黄色提示与任务列表跳转；提示明确「已取消/失败任务可先单独归档」。
- 归档确认弹窗显示将一起归档的未归档任务数量，并说明恢复需求时会带回随需求归档的任务、之前单独归档的任务保持归档；操作成功提示带任务数量。
- 恢复需求按钮/提示说明会同时恢复随需求自动归档的任务；归档任务的详情提示显示来源需求。
- 需求归档后，需求详情中仍展示其全部关联任务（含随需求归档的任务），便于归档回看；未归档需求的详情仍只展示未归档任务。
- `hub_requirement` 工具描述与系统提示同步说明归档前提、任务联动与恢复边界；`archive` / `restore` 结果分别返回 `archivedTaskIds` / `restoredTaskIds`。

### 9.4 验证与边界

- 新增 `node tests/archive.test.mjs`：27/27 通过（隔离 `DSH_HOME`）。覆盖已完成需求联动归档、跳过已单独归档任务、标记与 `compactTask`、需求/任务事件、恢复只带回随需求归档的任务、单独恢复解除联动、未归档取消任务阻塞、单独归档后解锁、已取消需求联动、未完成需求拒绝、无任务需求归档，以及工具描述。
- 原有回归：`node tests/acceptance.test.mjs` 56/56、`node tests/v4.test.mjs` 58/58。
- 本次为隔离 Host 验证，未在真实库中执行需求归档或改动既有 R-01/R-02 数据；在运行中的 DSH Desktop 打开 R-02 需求详情的归档确认弹窗核对文案后取消，真实库核对 R-02 与 T-07..T-11 均未归档。
- **批量范围**：v0.4.2 的联动归档只覆盖需求下的任务；v0.5 增加的批量归档/恢复可处理任务列表中的独立任务或已结束任务。已完成需求下未归档的已取消/失败任务仍需先单独或批量归档；此规则用于保证归档后需求下不再留有未验收的未归档任务。

## 10. v0.5 说明可读性、批量操作与会话关系补全

### 10.1 会话台账：按任务状态显示执行关系

- 存储层仍保留历史关联类型 `executing`；不为了显示效果改写关联类型，以免影响历史审计和权限语义。
- 客户端 `sessionLinkDisplay`（同时用于“会话记录”页签和会话右侧任务面板）按目标任务状态派生显示：目标任务未归档且状态不是 `done` / `cancelled` / `failed` 时为“执行中”；任务已结束或已归档时为“曾任执行者”，使用弱化样式并排在当前关联之后。非任务关联仍按原关系显示“只读引用 / 新建 / 协作者 / 只读继承”。
- 记忆简报同步使用“执行者 / 曾任执行者 / 只读引用 / 创建 / 协作者 / 只读继承”等角色名；只有仍处于进行中的任务才提示执行者提交结果，已结束或已归档任务不再被提示再次提交。

### 10.2 Hub 派发会话进入会话台账

- `task.dispatch_session` 在设置执行者后调用 `recordTaskLink`：创建或补全会话记录，标题取 `任务编号 · 任务标题`，`source = dispatch`，并建立 `executing` 任务关联（`source = dispatch`）。随后 `session.turn` 可以继续记录普通用户消息，`agent/created` 也可注入记忆简报。
- 旧数据在 `backfillSessionLedger` 中补记录/关联；之前已经是因为 Hub 派发而复用的会话也不会丢失关联。子代理（`executor.kind = subagent`）仍不进入普通会话台账。
- 窄 B 仍通过 `isHubDispatchedSession` 跳过 Hub 派发的会话；派发会话只执行被派发的任务，不会因首次写文件再创建新任务。
- `GET /state` 的会话记录中 `source = dispatch` 在“会话记录”卡片上显示“Hub 派发”；普通会话仍按手动/自动会话来源显示。

### 10.3 独立任务批量归档与恢复

- Host 新增 `task.archive_many` / `task.restore_many`，payload 为 `{ ids: string[] }`；`ids` 也加入 `hub_task` 工具字段，最多 200 个，重复 id 会去重。空数组分别抛 `task/ids-required`。
- 批量归档先整体校验：每个任务必须存在，未归档任务必须处于 `done` / `cancelled` / `failed` 之一；只要有一个不合格就抛 `task/invalid-state`，不会部分归档。已经归档的 id 记入 `skippedTaskIds`。批量恢复只恢复 `archivedAt` 非空的任务，未归档的 id 记入 `skippedTaskIds`。两者都清空 `archivedWithRequirementId`，不改变任务状态或结果。
- 每次批量动作生成一条 `bulk_archived` / `bulk_restored` 关键事件，并为每项实际变化的任务写 `archived` / `restored` 明细事件。返回 `archivedTaskIds` / `restoredTaskIds` 与 `skippedTaskIds`。
- 任务列表的树视图和看板都支持“批量操作”：已结束且未归档的任务、已归档任务显示复选框；其余任务只显示占位。顶部批量栏显示可归档/可恢复/已选数量、全选可操作、清空、归档所选、恢复所选；只有当前筛选下的可见任务参与操作，筛选变化会自动剔除不可见或不可操作的选择。归档/恢复前有确认弹窗（最多列出 12 项，其余显示数量），成功后退出批量模式；单条归档/恢复入口保留。

### 10.4 Fork 手动选择父会话

- 仅在 `sessionRecord.isFork === true` 且 `forkOf` 为空时显示“Fork 来源待识别”选择器；候选为同一工作区中非 Fork、未归档的会话记录。选择后打开确认弹窗，说明只复制父会话当前私有笔记、只继承只读任务/需求关联、不继承执行权。
- 走既有 `session.resolve_fork`，显式 `parent_session_id` 会把 `forkResolvedBy` 记为 `manual`；自动前缀匹配记为 `auto`。确认要求子会话在线且父会话已经有台账记录；父会话之后新增的私有笔记不会同步到子会话。
- 一旦完成确认，`forkOf` 不再为空；再次调用 `resolve_fork` 返回 `already: true`，不会换父或重复复制私有记忆。会话记录卡片显示“人工确认来源”，右侧面板显示 `Fork 来源：<父会话> · 人工确认 / 自动识别`。

### 10.5 会话私有摘要候选

- v0.5 首次加入 `summary` 类型、任务提交时自动生成摘要、手动 `summarize` 与相同内容复用。初版会把本会话全部未归档私有笔记（最多 8 条、每条截断 280 字）和关联任务（最多 8 个、各带结果摘要）拼成一段纯文本，总长最多 7800 字；卡片直接输出原始文本，换行没有保留。这套内容与展示方式已由 v0.6 第 11 节替代。
- 仍然保留的规则：`SESSION_MEMORY_KINDS` 包含 `summary: 摘要`；`createSessionSummaryCandidate` 只在已有会话记录时工作；没有私有笔记也没有关联任务时，手动调用抛 `session/summary-empty`，自动调用安静跳过；相同会话、相同内容的未归档 `summary` 复用并返回 `already: true`；摘要不自动共享到任务或创建项目候选，仍走原有共享、提议与用户确认流程。
- `task.submit` 成功后对执行者会话调用自动摘要，失败只追加 warning，不阻塞提交，返回 `sessionSummary`。`session.summarize` / `hub_session action=summarize` 供手动生成或刷新。

### 10.6 任务与需求说明：面向人、编号解释与编号列表

- 工具层的 `READABLE_GUIDE` 要求标题、说明、验收标准写给没看过前文的人；多要点使用小节标题并用 `1. / 2. / 3.` 逐行编号；引用编号时写出对象标题或一句解释，不能用裸编号代替。`hub_requirement` / `hub_task` 的字段说明与描述、系统提示同步该要求。表单描述字段增加同样的提示。
- 客户端 `collectMentionedObjects` 从描述里提取 `R-xx` / `T-xx` / `W-xx` / `TM-xx` / `SM-xx` / `M-xx`，按出现顺序去重，并解析为编号、类型、标题和状态；缺失对象显示“未找到对应对象”而不是消失。`MentionedObjects` 渲染“文中提到的对象”清单，支持跳转需求、任务、项目记忆、任务记忆和会话；模块只显示状态。
- `parseDescriptionBlocks` 与 `StructuredDescription` 把普通段落、小节标题、编号列表和项目符号列表分段渲染。识别 Markdown 标题、整行粗体、以冒号结尾的短标题，以及“任务目标 / 背景描述 / 功能描述”等常见小节名；`1.` / `1、` / `1)` 保留起始编号，`-` / `*` 列表统一按编号列表展示。支持粗体和行内代码，不解析表格、图片或嵌套列表。
- 新任务、编辑任务、新需求和会话内“登记当前工作段”的描述字段共用同一提示；已归档旧记录不批量改写，但旧描述中的编号会得到“文中提到的对象”解释。

### 10.7 验证与边界

- `node tests/acceptance.test.mjs`：56/56；`node tests/v4.test.mjs`：58/58（Hub 派发会话台账断言已更新）；`node tests/archive.test.mjs`：27/27；`node tests/v05.test.mjs`：31/31；`node tests/v06.test.mjs`：26/26；`node tests/v07.test.mjs`：12/12；`node tests/collab.test.mjs`：52/52；`node tests/notes.test.mjs`：33/33；`node tests/coordination.test.mjs`：53/53；`node tests/inbox.test.mjs`：31/31；`node tests/dispatch.test.mjs`：36/36；`node tests/client.test.mjs`：66/66（含 v0.7 的 4 项 toast、4 项关联分组、10 项层级解析/记忆模板/折叠检查、3 项协同候选/状态检查、3 项共享笔记辅助/审核检查、邀请历史与邀请记录渲染检查、邀请人/登记人显示会话标题检查、共享笔记与记忆编号徽标检查、5 项进度点/等待界面检查、4 项收件箱/协调者界面检查与 5 项派发/队列界面检查）；全部在隔离 `DSH_HOME` 或纯函数环境中运行。
- `tests/v05.test.mjs` 覆盖批量归档/恢复的原子校验、幂等与标记清理；Fork 人工确认与之后不同步；Hub 派发会话台账与窄 B 跳过；提交自动摘要、手动复用、空会话拒绝；工具 schema、可读性说明和系统提示。
- `tests/client.test.mjs` 通过 `vm` 加载 `client.js` 的插件工厂，访问纯函数/组件测试钩子；覆盖执行关系标签、对象清单解析与去重、小节/编号列表与多级层级解析及边界、项目记忆类型模板与折叠渲染、会话记忆标题/预览/折叠判断、批量可选状态，以及 v0.7 的 toast overlay、关联分组组件、协同候选/邀请状态辅助函数、共享笔记来源/状态辅助函数，v0.7.3 的等待状态/按会话筛选/任务详情和会话面板控件存在性，v0.7.4 的收件箱消息类型、待处理/汇报 Tab、未读计数、已读/关闭动作与需求协调会话改派入口，以及 v0.8.0 的派发模式标签、队列筛选/排序、设置模式选择、任务详情派发状态与加入队列入口、会话面板队列控件。这个测试钩子只是内部纯函数导出，DSH 加载器会忽略它。
- 实机观察：运行中的 DSH 会话右侧任务面板已显示新的执行关系标签（“曾任执行者”“执行中”）和“生成摘要候选”按钮；为避免影响正在运行的会话，未在该面板点击或改变任务。批量归档界面、说明渲染与 Fork/摘要面板的完整点击仍以客户端纯函数测试、Host 测试和代码检查为主。
- **明确边界**：摘要候选是确定性整理，不是模型改写；批量操作只作用于当前筛选下已勾选的任务，页面刷新后选择不保留；Fork 手动来源只能做一次，不能更换已确认的父会话；Hub 派发子代理不进入普通会话台账；说明解析不是完整 Markdown 渲染器，历史记录不会被批量改写。

## 11. v0.6 会话私有记忆规范化

### 11.1 标题与写作格式

- 会话私有记忆新增可选 `title`，只保存在 `sessionMemories` 的记录中，不改变 SQLite schema。`session.add_memory` 接受 `title`（最多 120 字）；没有标题时由 Host 推导后写入：已关联任务的 `summary` 用“任务摘要：<任务标题>”，其他记忆取内容第一个有意义短句（最多 48 字）。旧记录不回填、不重写。
- `HubService.sessionMemoryTitle(state, memory)` 为旧记录在读取时推导标题；记忆简报会显示“编号 + 类型 + 标题 + 内容摘要”。Fork 复制时沿用原有浅拷贝，标题随记忆一起成为子会话的可写副本。项目记忆提议的兜底标题改用该推导结果，而不是原内容的 32 字截断。
- 类型与推荐结构：`finding` 写结论 / 依据 / 影响；`decision` 写决定 / 原因 / 影响；`todo` 写要做 / 条件 / 下一步；`question` 写问题 / 已知 / 待确认；`note` 写短标题和 2–3 个要点；`summary` 固定用“本轮概要 / 关键点 / 下一步”。工具描述 `SESSION_MEMORY_GUIDE`、`hub_session` 的 `title/content` 字段说明和系统提示都要求使用短标题、短小节、编号要点，避免用一大段文字堆事实。

### 11.2 自动摘要聚焦本次任务，手动摘要聚焦当前工作

- `sessionSummaryContent(state, sessionId, opts)` 返回 `{ title, content, targetTaskId }`，正文统一为：
  - `本轮概要`：任务或会话当前状态、最近结果与改动。
  - `关键点`：验证信息、非待办类私有笔记（标题 + 类型 + 内容摘要）等。
  - `下一步`：任务结果里的下一步、风险/待确认、待办类笔记或当前任务的状态动作。
  - 三个小节各自使用 `1. 2. 3.` 编号行，总长度不超过 2000 字。
- **任务提交摘要**（`targetTaskId` 由 `task.submit` 传入）：标题为“任务摘要：<任务标题>”。只纳入目标任务；关键点最多包含验证信息和两条笔记，来源优先是与本次任务关联的笔记，不足时补“任务开始之后写下”的未归属任务笔记（避免带入更早的旧笔记）；不纳入其他任务的结果或笔记。下一步来自任务结果的 `nextSteps`、`risks` 和本次选中的待办笔记。
- **手动会话摘要**：优先取未归档且未结束（非 `done` / `cancelled` / `failed`）的关联任务，按更新时间最多三个；没有未结束任务时取最近未归档任务（最多两个），再没有则取最近任务。摘要注意点只取属于这些任务或未归属任务的近期笔记（最多三条）。标题为“会话摘要：<主任务标题>”，没有主任务时使用有意义的会话标题，最后退回“当前工作”。
- `createSessionSummaryCandidate` 仍只在已有会话记录时工作；内容相同且未归档的 `summary` 复用，返回 `already: true`。没有可总结内容时，手动调用抛 `session/summary-empty`，自动调用安静跳过。自动摘要和手动摘要因为覆盖范围不同，通常会是两条不同候选；同一手动模式重复生成仍复用。摘要仍不自动共享或提议，`targetTaskId` 指向主任务或本次提交任务。
- 自动摘要在 `task.submit` 成功后生成，失败只追加 warning，不阻塞提交；`session.summarize` / `hub_session action=summarize` 生成手动会话摘要。`v0.5` 的任务提交时自动生成规则保留，只替换了内容和范围。

### 11.3 卡片、折叠与项目记忆提议弹窗

- 客户端新增共享的 `SessionMemoryCard`，会话记录页签和右侧会话任务面板都用它。卡片顺序是：标题 → 类型/编号/自动摘要/关联/共享/候选标签 → 重点预览或展开后的正文 → 共享、提议、只读提示和展开按钮。
- 标题优先使用保存的 `title`；没有时 `sessionMemoryTitle(memory, task)` 按“关联任务标题 → 内容首句 → 会话摘要/会话记忆”推导。预览 `sessionMemoryPreview` 跳过小节标题，拼接第一段和编号条目，并限制长度。
- 内容超过 260 字或解析出多于两个内容块时默认折叠，只显示最多三行预览和“展开全文”；展开后使用 `StructuredDescription`，因此换行、编号列表和加粗能正确显示。短笔记直接显示全文，不出现折叠按钮。“自动摘要”是标签，不改变记忆的私有性。
- 右侧“提议为项目记忆”不再直接提交：点击先打开可编辑弹窗，预填标题（推导或保存的标题）、类型、范围、模块和内容。用户可修改标题、类型、内容、选择工作区/模块范围后再提交；`session.propose_memory` 仍只创建 `candidate`，必须在记忆页确认才生效。弹窗中的修改只用于项目候选，不反写原始私有记忆。
- 新增私有笔记弹窗增加标题输入、类型选择和各类型写作提示；保存时把 `title` 与 `kind` 传给 `session.add_memory`。共享到任务、项目候选确认和私有性规则不变。
- `parseDescriptionBlocks` 的已知小节词扩展了“本轮概要、关键点、下一步、结论、依据、影响、决定、原因、待办、条件、问题、已知、待确认”；这些词只作为小节标题识别，不引入新的富文本格式。

### 11.4 验证与边界

- `tests/v06.test.mjs`：26/26 通过。覆盖手动笔记标题与首句推导、会话简报展示标题、任务提交摘要的标题/三段结构/任务与结果/验证与待办/排除旧任务与旧笔记/排除更早的未归属笔记/长度上限/私有性、手动摘要的当前任务范围/排除归档历史/同内容复用、旧记忆不改写与读取时推导标题，以及 `hub_session` 工具描述、字段说明和系统提示的新规范。
- `tests/client.test.mjs`：48/48 通过。覆盖摘要小节和编号列表解析、旧摘要按关联任务推导标题、手动记忆按首句推导、保存标题优先、预览跳过小标题和旧摘要的泛化开头、长内容和多小节触发折叠；并用轻量 React 替身实际调用 `SessionMemoryCard`，验证折叠态只出现标题/预览/展开按钮，点击后出现结构化正文和收起按钮；另有 v0.7 的共享 toast overlay 注册、固定顶部居中、调用区域与旧底部 toast 移除，会话关联历史判定、当前标题、历史折叠/展开和空分支文案移除，三层嵌套的显式编号/缩进层级解析与渲染、项目记忆五类模板、长记忆折叠与展开及旧纯文本可读检查，协同候选原因与 invited/watching/available 状态、待回复邀请/待协同按会话筛选及状态标签，共享笔记旧记录默认可见、来源推导、可见/待确认/已确认/不共享状态标签与审核/收件箱入口检查。
- `tests/v05.test.mjs`：31/31 通过。v0.6 后，任务提交摘要和手动会话摘要是不同范围；该测试改为验证手动摘要会创建独立的会话摘要并在再次手动生成时复用，仍验证空会话报错和摘要私有性。其余回归：`tests/acceptance.test.mjs` 56/56、`tests/v4.test.mjs` 58/58、`tests/archive.test.mjs` 27/27。
- **真实库核对**：重载插件后提交 T-19、T-20，真实库为当前会话新生成 SM-05（949 字，关联 T-19）和 SM-06（836 字，关联 T-20），两条都保存了“任务摘要：…”标题、按“本轮概要 / 关键点 / 下一步”编号，且不包含旧任务或旧笔记；旧 SM-03（1911 字）、SM-04（2069 字）仍没有存储标题，内容与长度保持不变。该核对只读查询 SQLite，没有改写旧记录。
- **边界**：摘要仍是确定性整理而非模型改写；自动摘要最多选两条笔记，手动摘要最多选三条，篇幅有上限，重要细节可能仍需看任务结果或私有笔记原文。旧自动摘要的长内容不会被改写，只是默认折叠并通过推导标题显示；没有一键自动归档旧摘要。提议弹窗中的修改不会回写私有记忆，也不会自动确认候选。`SessionMemoryCard` 的组件替身测试能验证折叠/展开渲染，但完整浏览器级 E2E 尚未建立；运行中的 DSH 窗口当时停在另一个工作区的会话上，未在实机逐项点击新卡片与提议弹窗，因此本轮实机侧只完成了真实库摘要结果核对与代码检查。

## 12. v0.7 AI 协同、层级记忆与界面收敛（R-05）

> v0.7.0 已发布，包含 T-22～T-27：顶部居中悬浮提示、会话关联分组、层级解析与项目记忆规范、AI 协同邀请、共享笔记自动化与审核，以及全量回归、真实库备份核对、版本与文档收口。v0.7.1（T-28）按用户确认的完整样例调整了记忆文本版式：收口总结、任务记忆与决策写法改为“一个信息点一行、一个决策/任务一个小节”，并更新了 W-04 示例。v0.7.2（T-29）把“本轮范围”明确为可选小节，并按新格式重排保留该小节的 W-05。v0.7.3（T-30）增加协同进度点、等待登记与自动唤醒。v0.7.4（T-31）增加需求协调者、里程碑汇报与收件箱消息 Tab。v0.8.0（T-32）增加会话队列与三档派发路由。v0.8.1（T-37）修复待回复邀请会话通过任务读取路径看到共享内容的漏洞。以下记录实现、验证与已知边界。

### 12.1 共享顶部居中悬浮提示

- **DSH 能力确认**：用 `cordis_inspect` 查询客户端 `Slots` 的 `listSubTree(root=\"shell.overlay\")`，确认 `shell.overlay` 是 `list` slot、root scope，用途是“框架级浮层，在所有栏之上、不在滚动容器内”，并且该层默认点击穿透；注册参数为 `id`（必需）、`order`、`label`。插件现注册 occupant `workspace-hub-toast`（`order: 500`），重载后在实时占用列表中可见且 `active: true`。因此不需要退回“只在当前栏顶部”的降级方案；原有原型中的 fallback 保留为未使用备选。
- **实现**：`client.js` 新增共享 `whToastState` 与 `showWhToast(text, isError, area)`；`WhToastOverlay` 通过 `shell.overlay` 常驻订阅。`HubPage` 调用 `area='hub'`，`SessionTasksTab` 调用 `area='session'`；两侧都移除了本地 toast state/timer 和 DOM 节点。
- **样式与位置**：`.wh-toast-layer` 为 `position: fixed; left: 50%; transform: translateX(-50%)`，宽 `min(760px, 100vw - 32px)`，`pointer-events: none`；`.wh-toast-layer.session { top: 64px; }`（聊天标题下方），`.wh-toast-layer.hub { top: 112px; }`（任务中心页签下方）。提示为白色胶囊卡片，成功提示 3 秒、错误提示 4.5 秒后自动消失；无关闭按钮，点击穿透。`--wh-*` 变量作用域已加入 `.wh-toast-layer`。
- **移除旧实现**：`.wh-toast` 不再使用 `position: absolute; right: 20px; bottom: 18px`；右侧面板的 `.wh-tab-toast` 与本地 toast 计时器已删除，不会在底部遮住操作条。
- **测试**：`tests/client.test.mjs` 在 T-22 时从 24 项增至 28 项，新增检查：`shell.overlay` 注册与 `WhToastOverlay` 存在；toast 层为 fixed、顶部居中、`pointer-events: none` 且 Hub 锚点为 112px/会话锚点为 64px；任务页与会话面板分别用 `hub`/`session` 区域调用；旧的 `.wh-tab-toast` 与底部 `.wh-toast` 定位已移除。T-26 后总数为 48/48（见 12.2–12.5）。
- **验证边界**：实时 slot 占用来确认注册已生效；尚未在用户当前活跃窗口手动触发 toast 做像素级视觉核对（避免切走正在使用的另一个会话）。Top offset（112/64）基于原型布局和当前 DSH 页头高度；正式验收时仍应在真实会话右栏与任务中心各触发一次，若页头高度有偏差再调整这两个常量。

### 12.2 会话关联分组、标题化与空分支收敛

- **当前 / 历史判定**：`sessionLinkHistory(link, target)` 对任务使用 `done` / `cancelled` / `failed` 或已归档；对需求使用 `done` / `cancelled` 或已归档；找不到对象时也归入历史，避免未知对象挤占当前区。`sessionLinkDisplay` 仍负责角色与“曾任执行者”的派生显示，不改写存储的关联类型。
- **共享组件**：新增 `SessionLinks`，会话右侧任务面板和「会话记录」页签共用。每条当前关联显示标题、角色、状态、类型和编号；当前关联按创建时间列出。历史关联默认折叠为“历史关联 N 项”，展开后每条同样显示标题，列表可滚动。`SessionLinks` 是普通组件状态，按会话/卡片各自维护展开状态。
- **搜索**：会话页签搜索现在同时匹配目标标题，而不只是编号与关系；对象缺失时行仍保留，显示“（对象未找到）”且不可点击。
- **空分支隐藏**：任务详情的产物区仅在 `task.worktree` 存在时显示“分支”和“Worktree”行；未绑定时显示“执行位置：主工作区”。任务头部元信息条同样用“执行位置 / 主工作区”替代“Worktree / 分支 / 未绑定 worktree”。客户端源码中不再出现“未绑定分支”或“未绑定 worktree”的占位文本。
- **测试**：`tests/client.test.mjs` 由 28 项增至 32 项，新增检查：已结束/归档任务、已完成/归档需求、活动关联的历史判定；`SessionLinks` 当前关联显示标题、历史折叠计数；展开后显示全部历史标题；未绑定分支文案移除。全部 48/48 通过（含 12.3–12.5 新增检查）。

### 12.3 多级层级解析、项目记忆规范与收口总结压缩

- **解析规则**：`parseDescriptionBlocks` 把列表解析成树形 `nodes`，同时保留原有扁平 `items`、`start` 与标题/段落行为供预览、搜索与兼容使用。支持 `1.` 顶层、`1.1` / `1.1.1` 显式编号（按点分段判断层级，可继续扩展）、两空格/制表符缩进（4 空格等跳跃缩进会夹到下一级，不凭空创建中间层）、`- * • ·` 项目符号；所有列表统一按编号显示。显式编号与缩进混用时，多段编号优先决定层级。标题行若同时形如列表项，一律按列表处理（例如“1.1 功能点：”）；`## 决定`、`**原因**`、`决定：` 等仍按小节标题渲染。`DESC_HEADING_WORDS` 补齐了项目记忆与总结模板标题。
- **渲染**：`StructuredDescription` 递归渲染嵌套 `<ol>`，条目由序号段（`1.`、`1.1.`、`1.1.1.`）和正文组成；子列表有缩进与左侧层级线。标题与段落沿用原有行内粗体/代码渲染。项目记忆详情、任务记忆详情、任务/需求侧栏记忆条、项目/任务记忆列表卡片共用这套渲染；长记忆统一经 `MemoryStructuredText` 默认折叠并显示“展开全文 / 收起”，展开可见全部要点，折叠不是截断数据。旧纯文本仍按段落可读。会话私有记忆原本已用 `StructuredDescription`，本次自动获得嵌套能力。
- **项目记忆类型模板**：`client.js` 的 `MEMORY_TYPE_HINTS` 与 `MEMORY_TYPE_PLACEHOLDERS` 按所选类型提示并预置示例：约定“规则 / 适用 / 例外”、决策“决定 / 原因 / 影响与边界”（v0.7.1 起强调每个决定、原因或边界单独一行）、架构“结构 / 约束 / 取舍”、踩坑“现象 / 原因 / 规避”、总结“目标达成情况 / 关键决策 / 任务 / 关联背景 / 遗留”（日常短总结仍可用“结果 / 关键点 / 遗留”）。`hub_memory` 工具说明与系统提示加入同一规范；旧纯文本记忆不会自动改写。
- **需求收口总结**：v0.7.0 初版在 `requirement.complete` 时生成“结果 / 关键点 / 遗留”的压缩版；**v0.7.1 已改为用户确认的完整分节版式**（目标达成情况 / 关键决策 / 任务 / 关联背景 / 遗留），v0.7.2 增加可选的“本轮范围”，详细规则见 12.7、12.8。被引用的总结只留一行背景结论，不再复制整篇；已取消任务、风险/下一步、待确认候选、保留 worktree 与清理提示进入“遗留”并限制最多 6 条；新候选仍需用户确认。
- **测试**：`tests/client.test.mjs` 从 32 项增至 42 项（新增 10 项）：`1./1.1/1.1.1` 三层树、扁平阅读顺序、嵌套渲染（4 个 `<ol>`）与完整层级编号、缩进/项目符号统一编号、起始编号保留、旧纯文本可读、五类模板提示与占位、长记忆折叠/展开及短记忆无需展开。`tests/v07.test.mjs` 在 v0.7.2 共 12 项，验证新收口总结的五节结构、可选的“本轮范围”、决策/任务逐点拆分、引用背景一行结论、结果按句分行、遗留上限与旧记忆不改写。`tests/notes.test.mjs` 在 v0.7.1 起 33 项，新增任务记忆「结果 / 改动 / 验证 / 遗留」分节断言。T-26 时客户端共 48 项。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、client 48，全部通过。

### 12.4 AI 协同邀请、待协同与权限边界

- **数据位置**：邀请、待协同与协作者都保存在任务实体内，不新增 SQLite 表或 schema 版本。任务新增 `collaborationInvites`（每条 `INV-xx`，状态 `pending / accepted / declined / withdrawn / left / removed`，记录 `reason`、`invitedBy`、`invitedByLabel`、`source: invite|auto|direct`、`watchId`、`respondedAt`、`respondedBy`、`responseReason`、`acceptedMode`）和 `collaborationWatches`（每条 `CW-xx`，状态 `watching / invited / accepted / declined / cancelled / direct / left / removed`）。既有 `task.collaborators` 每条补充 `mode: invite|direct`、`inviteId`、`acceptedAt`；旧的已有协作者没有这些字段时按兼容方式显示。`compactTask` 始终返回 `collaborationInvites` / `collaborationWatches` 数组；新任务创建时初始为空。
- **状态机**：登记待协同（watch）→ 任务有执行者后自动创建待回复邀请（pending）→ 接受后成为协作者（accepted）/ 拒绝（declined，原因必填）；执行者或用户也可直接加入（accepted，`mode=direct`）；待回复可撤回（withdrawn）；协作者可退出（left）；执行者/用户可移出（removed）；被拒绝、已撤回、已退出、已移出后可重新邀请，生成新的邀请记录，旧记录保留用于回查。被邀请会话自己成为执行者时，对应待协同/待回复邀请被取消/撤回，不会给执行者发协作者邀请。
- **相关会话候选**：`task.collaboration_candidates`（读取动作）返回同工作区会话、任务创建会话（`创建了该任务`）、需求发起会话（`发起了需求 R-xx`）、显式任务/需求引用（`已显式关联任务` / `关联了需求`）、同需求其他任务的执行者/协作者（`参与同需求任务 T-xx`）等，按关联强度排序；排除当前执行者与已是协作者；已邀请显示 `invited`、待协同显示 `watching`、其余 `available`。客户端 `collaborationCandidateList` 使用相同规则，供任务详情下拉选择与会话展示。
- **动作与权限**：`invite_collaborator` 和 `watch_collaborator` 由用户、任务创建/需求发起会话或当前执行者调用；任务无执行者时只登记待协同，有执行者时创建待回复邀请。真正发送邀请时由 `createTaskInvite` 写事件、给被邀请会话排队一条只包含任务摘要与原因的提示。`accept_invite` / `decline_invite` 只允许被邀请会话的 Agent 或用户操作；`decline_invite` 无 `reason` 返回 `task/invite-reason-required`。`leave_collaboration` 只允许当前协作者或用户调用，原因可选；`remove_collaborator` 仍由执行者/用户调用，现在同时把邀请标记为 `removed` 并记录原因。`add_collaborator` 仍是直接加入快路径：创建 `mode=direct` 协作者并把已有的待回复邀请直接标记为 `accepted`（`acceptedMode=direct`），不留下重复待回复项。用户可在界面直接选择接受/拒绝/撤回/直接加入。
- **自动补发**：`claimTask`、`assignTask`、`dispatchSessionTask`、`dispatchSubagentTask`、`attachTask` 在设置执行者后调用 `autoInviteWatchingCollaborators`；它把该任务的 `watching` 记录转为待回复邀请、写 `collaboration-auto-invited` 事件并通知被邀请方，同时取消发给新执行者自己的待处理邀请。`task.claim` 的自动补发在 `tests/collab.test.mjs` 中覆盖，`task.assign` 与 `task.dispatch_session` 也有回归；派出子代理/并入宿主会话共用同一助手。
- **可见性边界（核心）**：待回复期间不创建 `collaborator` 会话关联，也不写入协作者列表。`sessionMemoryBrief` 单独列出“待回复的协同邀请 / 已登记待协同”，只包含任务标题、目标摘要（最多 240 字）、邀请原因和状态；即使被邀请会话原本已通过 T-xx 引用拥有任务 `reference` 关联，只要没有执行者/协作者角色且存在该会话的邀请或待协同记录，简报就跳过该任务的共享笔记与任务记忆正文。拒绝、撤回、退出、移出后同样保持不可见；接受后 `ensureSessionLink` 才把关联升级为 `collaborator`，此时简报与侧栏才显示共享笔记/任务记忆。`addTaskNote`、`session.share_memory` 等仍由 `sessionRoleInTask` 判定，只认执行者/已接受协作者；协作者不能 submit、不能修改任务状态。
- **界面**：任务详情「协同与共享笔记」显示执行者、协作者及加入来源（邀请/直接）、待回复邀请列表（邀请方、原因、时间；接受/拒绝…/直接加入/撤回）、待协同列表（原因、创建人；有执行者时可发送邀请，或取消待协同）、最近 5 条历史邀请及状态/原因，以及可邀请或直接加入的相关会话候选（带候选原因与邀请原因输入）。会话右侧任务面板顶部为当前会话展示待回复邀请卡片（任务标题、状态、邀请方、原因、目标摘要、接受协同 / 拒绝… / 查看任务）和待协同提示；只读摘要，不显示共享正文。已接受协作者在右侧出现“本会话协同的任务”，任务卡片标记“协作者”；`noteTargets` 也包含这些任务，便于后续共享私有笔记。任务中心收件箱新增“待回复协同邀请”分组/计数。
- **审计与事件**：动作 `collaboration-watch`、`collaboration-invited`、`collaboration-auto-invited`、`collaboration-accepted`、`collaboration-declined`、`collaboration-withdrawn`、`collaboration-watch-cancelled`、`collaboration-left`、`collaborator-added`、`collaborator-removed` 均写入事件，拒绝/撤回/退出/移出的原因进入 `description`，UI 可回查。接受/拒绝/退出还会通知任务执行者/发起会话。
- **工具与提示**：`hub_task` 新增 `collaboration_candidates / invite_collaborator / watch_collaborator / withdraw_invite / accept_invite / decline_invite / leave_collaboration` 动作与 `invite_id` / `watch_id` 字段；`hub_session` 增加 `accept_invite / decline_invite / leave_collaboration` 映射及 `invite_id` / `reason` 字段。`hub_task`、`hub_session` 描述和系统提示写入协同状态机、待回复仅见摘要、协作者权限和直接加入说明。
- **测试**：新增 `tests/collab.test.mjs` 44 项，使用隔离 `DSH_HOME`，覆盖候选与原因、待回复不泄露正文、越权接受/拒绝、接受后共享可见、补笔记与禁止提交、拒绝原因与重新邀请、撤回、直接加入（含邀请转直接）、退出、移出、待协同登记、认领/指派/派发后自动补发、目标自己认领时取消待协同、收件箱、工具字段和系统提示。`tests/client.test.mjs` 在 T-25 后增至 45 项，新增协同候选原因/状态、会话待办筛选与状态标签 3 项；T-26 后共 48 项。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、client 48，全部通过。
- **边界**：邀请数据不跨工作区；被邀请会话离线时只写入简报/待处理与通知队列，不承诺立即唤醒其运行轮次。待协同/待回复状态不会自动过期；历史记录上限未单独裁剪（事件表仍有 3000 条总上限）。直接加入的快速路径是否符合“发起方可验证的关系”由调用方自行判断。未在用户当前活跃窗口逐项点击新邀请卡片，界面由 48 项客户端辅助函数/组件检查和 44 项 Host 回归覆盖。

### 12.5 共享笔记自动化、提交兜底与任务记忆汇总

- **笔记模型扩展**：任务共享笔记 `TN-xx` 新增 `source`（`ai` / `collaborator` / `shared-memory` / `submit-fallback` / `user`）、`visibility`（`visible` / `pending` / `confirmed` / `hidden`）、`auto`、`needsConfirmation`、`confirmedAt` / `confirmedBy`、`hiddenAt` / `hiddenBy`、`reviewReason`。旧笔记缺少这些字段时由 `taskNoteVisibility` / `taskNoteSource` 归一化：默认 `visible`，有 `fromSessionMemoryId` 为 `shared-memory`，协作者写入为 `collaborator`，用户写入为 `user`，其余为 `ai`。状态名与 `TASK_NOTE_VISIBILITIES` / `TASK_NOTE_SOURCES` 共享定义，不改数据库 schema。
- **AI 主动写与提交兜底**：`hub_task add_note` 与 `hub_session task_note` 使用同一写入路径；执行者在关键节点用短小节 + 编号写进展、发现、决定或待办，不要只依赖提交结果。`task.submit` 计算可见/已确认笔记：如果一条都没有，就新增一条 `source=submit-fallback`、`visibility=visible`、`auto=true` 的笔记，正文为 `## 结果`（提交摘要，最多 1600 字）+ `## 交接`（改动 / 验证 / 风险 / 下一步，各最多 800 字，缺失项跳过），并写 `note-fallback` 事件。已有可见/已确认笔记时不会重复生成兜底；仅有待确认或不共享笔记时仍会生成兜底，确保任务记忆有可交接内容。
- **审核状态与可见性**：
  1. 普通共享（`add_note` / `task_note` / `share_memory` 未带 `needs_confirmation`）默认 `visible`，立即对所有有任务访问权的协作者可见。
  2. 带 `needs_confirmation=true` 时写为 `pending`：作者会话、任务执行者与用户可见，其他协作者不可见，也不能进入任务记忆；等待执行者或用户用 `hub_task confirm_note`（或界面「确认共享」）转为 `confirmed`。`reject_note` 可把待确认或已可见/已确认笔记转为 `hidden`（不共享），并保留 `reviewReason`、`hiddenAt`、`hiddenBy`。只有任务执行者或用户可审核，协作者（包括作者）不能自行确认；验证失败为 `task/note-review-forbidden`。
  3. 会话侧可见性由 `taskNoteVisibleToSession(note, role, sessionId)` 决定：`visible` / `confirmed` 对执行者与协作者可见；`pending` 仅作者与执行者可见；`hidden` 仅作者可见。用户界面（任务详情）仍展示全部笔记及状态标签，便于审核。`sessionMemoryBrief` 按角色/作者过滤后列出笔记（最多 6 条，含来源与状态）；`buildHandoff`（面向执行者）保留待确认笔记并附加“待确认，协作者暂不可见”的提示，但排除不共享笔记。邀请待回复/待协同造成的整体隔离仍优先于笔记级可见性。
- **任务记忆汇总**：`finalizeTaskMemory` 汇总 `visible` / `confirmed` 笔记，按 `### TN-xx · 执行者/协作者/用户/系统 · 来源 · 状态` 分节追加到任务记忆末尾的 `## 协作笔记`；任务记忆 `details.sharedNoteIds` 记录汇总的笔记 ID。`pending` / `hidden` 不进入任务记忆。提交后若新增可见笔记、确认待确认笔记或把笔记标记为不共享，`refreshTaskMemoryFromNotes`（仅当任务已有结果且任务记忆已定稿）即时重新汇总，所以任务记忆不会继续保留已隐藏内容，也不会漏掉之后确认/新增的可见笔记。
- **私有记忆边界**：`session.share_memory` 仍是显式动作，生成 `source=shared-memory` 的任务笔记并保留 `fromSessionMemoryId`；共享后原私有记忆的正文、标题不变，仅补充 `sharedToTaskId` / `sharedAt`。默认共享为 `visible`；带 `needs_confirmation=true` 时为 `pending`。没有任何自动把会话私有笔记全部公开的路径；普通任务共享默认自动生效，项目记忆候选仍必须人工确认。
- **审核入口**：任务详情「协同与共享笔记」每条笔记显示作者、来源、状态、`待确认 / 不共享` 说明；待确认笔记有「确认共享」「不共享…」，可见/已确认笔记有「不共享…」；不共享使用可选原因弹窗。任务中心收件箱新增 `note-review` 分组「待确认共享笔记」，`buildInbox` 以任务为项聚合待确认笔记 ID，点击进入任务详情。HubPage 收件箱与任务详情由此形成审核闭环。
- **审计与通知**：`note-added`（描述带共享状态）、`note-fallback`、`note-confirmed`、`note-hidden` 写入事件，原因进入 `note-hidden` 描述；确认/不共享会通知笔记作者（如与操作者不同）。`session.share_memory` 原有 `session/shared` 事件保留。
- **工具与提示**：`hub_task` / `hub_session` 描述加入共享笔记写作与审核规范；`hub_task` 新增 `confirm_note` / `reject_note`，两工具新增 `note_id`、`needs_confirmation` 字段；`hub_task` 的 `reason` 说明补充 reject_note；系统提示新增共享笔记段落，明确关键节点主动写、默认可见、敏感内容先确认、提交兜底、任务记忆「协作笔记」与私有记忆按需共享。
- **测试**：新增 `tests/notes.test.mjs`（v0.7.1 起 33 项），覆盖默认来源/状态、待确认仅作者/执行者可见、其他协作者不可见、收件箱与交接提示、协作者不可审核、执行者/用户确认与不共享、无可见笔记时兜底、已有可见笔记不兜底、任务记忆按结果/改动/验证/遗留分行并只汇总可见/已确认、提交后确认/隐藏/新增刷新任务记忆、共享私有记忆保留原文且不自动外发、工具字段/系统提示。`tests/client.test.mjs` 增至 48 项，新增旧记录默认可见与来源推导、状态/来源标签、任务详情审核按钮与收件箱入口检查。全量：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、client 48，全部通过。
- **边界**：关键节点的共享笔记仍由 AI 按提示主动调用工具写入（Host 不根据节点名称自动编造进度笔记），但提交兜底、汇总和审核状态是自动的；共享笔记正文进入任务记忆时不改变原笔记长度限制（单条最多 8000 字），任务记忆本身未另设硬上限；`hidden` 笔记只对作者和用户界面可见，作者仍能查看原文与原因。尚未在用户当前活跃窗口逐项点击审核按钮；界面由 48 项客户端检查、32 项 Host 回归与语法检查覆盖。

### 12.6 发布收口（v0.7.0 / T-27）

- **版本与范围**：`package.json` 与 `GET /state` 版本为 `0.7.0`；v0.7 包含 T-22～T-27。T-21 的 v0.7 原型仅保留为历史设计参考，不属于插件运行代码。
- **发布前回归**：在隔离 `DSH_HOME` 下运行全部测试并通过：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 11、collab 44、notes 32、client 48；`client.js`、全部 `host/*.js` 语法检查与 `git diff --check` 通过。可复跑命令见 README「验证说明」。
- **真实库备份与只读核对**：通过 `node:sqlite` 的 `VACUUM INTO` 生成 `%DSH_HOME%\workspace-hub\backups\v07-pre-release-20261231-181135.sqlite`；备份 `integrity_check=ok`、schema 3。备份后、插件重载后与当前库的计数一致：需求 5、任务 36、记忆 5、任务记忆 35、会话记录 5、会话关联 39、会话私有记忆 20、任务共享笔记 11、事件 405；R-01～R-04 为 done、R-05 为 active。W-04（candidate，2701 字）与 W-05（candidate，3754 字）保持原文；全部 11 条旧共享笔记没有 `visibility` 字段（按可见兼容），35 条旧任务记忆没有「协作笔记」小节，旧任务没有新增协同字段。没有对真实库执行批量改写，也不需要 schema 迁移。
- **真实加载与验证边界**：插件重载后系统提示已切换为包含 AI 协同、待回复仅摘要、共享笔记审核与协作笔记指引的版本；`tests/collab.test.mjs` 与 `tests/notes.test.mjs` 各自覆盖邀请→接受/拒绝→退出→待协同转邀请，以及共享笔记→审核→提交汇总进任务记忆的端到端 Host 场景。运行中的用户窗口停在另一个工作区的会话，本轮没有切走逐项点击任务详情、审核按钮或右侧邀请卡片；这些界面由 48 项客户端检查、组件/辅助函数测试与 Host 回归覆盖。

### 12.7 记忆文本版式调整（v0.7.1 / T-28）

- **确认样例**：用户认可的完整样例为 W-04「需求 R-04 总结：会话私有记忆规范化：有标题、有结构、可判断是否提取」。原文 2701 字，旧模板把需求描述、两个任务结果、被引用总结全文和遗留项挤在一起，且 W-03/W-01 的引用在句子中间截断。确认后的版式为：收口头 → `## 目标达成情况`（`目标` + `### 背景描述 / ### 任务目标 / ### 完成后的样子`）→ `## 关键决策`（每个决策一个 `### 决策 N：…`，下分 `1. 决定 / 2. 原因 / 3. 影响与边界`）→ `## 任务`（每个任务一个 `### T-xx「标题」`，下面逐条编号）→ `## 关联背景`（每个被引用总结一行结论）→ `## 遗留`（一条一行）。
- **规则**：一个信息点一行；一个决策、一个任务各占一个小节；同一小节内的并列要点用同级编号，进一步细化用 1.1、1.1.1；不再把多个信息点写进一句话；被引用的其他总结不复制全文，只在“关联背景”保留 `W-xx「标题」：一行结论`。关键决策只收决策、约定、架构、踩坑类记忆；没有时明确写“本需求没有单独记录的关键决策”，不编造决策内容。
- **收口总结实现**：`host/actions-requirements.js` 的 `completeRequirement` 重写为上述五节。`normalizeRequirementDescription` 将需求描述中的“背景描述 / 任务目标 / 完成后的样子 / 功能描述 / 功能要求 / 本轮范围 / 范围 / 验收要点 / 完成后的体验”等行归一为 `###` 小标题；`formatDecisionMemoryForSummary` 按记忆类型取“决定/原因/影响与边界”“规则/适用/例外”“结构/约束/取舍”“现象/原因/规避”分节，多个要点用嵌套编号；`memoryConclusion` 为“关联背景”取一行结论；`formatSummaryTaskBlock` 将任务结果摘要按句拆成编号要点；遗留仍按已取消任务、风险、下一步、待确认候选、保留 worktree、清理提示汇总，最多 6 条。旧总结候选不批量改写；新候选仍需用户确认。
- **任务记忆实现**：`host/actions-shared.js` 的 `finalizeTaskMemory` 改为 `## 结果`（提交摘要按句拆点）、`## 改动`、`## 验证`、`## 遗留`（风险 / 下一步分行），末尾继续追加 `## 协作笔记`（只含可见/已确认笔记）；`details` 继续保存原始字段与 `sharedNoteIds`。提交后确认、不共享、补充可见笔记仍会通过 `refreshTaskMemoryFromNotes` 重算。`splitPointLines` 统一按换行、列表标记、句号/问号/叹号/分号拆成单点，并去掉行尾分号。
- **提示与写作模板**：`client.js` 的 `MEMORY_TYPE_HINTS / MEMORY_TYPE_PLACEHOLDERS` 把总结类模板改为“目标达成情况 / 关键决策 / 任务 / 关联背景 / 遗留”，决策类强调每个决定、原因或边界单独一行；`host/tools.js` 的 `PROJECT_MEMORY_GUIDE` 与 `host/index.js` 系统提示同步说明“一条一个信息点、一个决策/任务一个小节”。决策、约定、架构、踩坑的既有模板保留；日常短总结仍可用“结果 / 关键点 / 遗留”。
- **W-04 实际更新**：先通过 `VACUUM INTO` 备份 `%DSH_HOME%\workspace-hub\backups\v071-pre-w04-format-20261231-190424.sqlite`（`integrity_check=ok`），随后仅用 `hub_memory edit` 将 W-04 正文替换为用户确认的完整样例。W-04 仍为 `candidate`，未确认；v0.7.1 当时未改写 `W-05`、`W-01`、`W-03`、`W-02` 及其他旧任务/项目记忆，也没有迁移 schema（W-05 已在 v0.7.2 单独重排）。
- **测试**：`tests/v07.test.mjs` 在 v0.7.1 为 11 项，v0.7.2 增至 12 项，验证新五节结构、需求描述子标题归一、可选“本轮范围”的出现与省略、五个决策块与“决定/原因/影响与边界”标签、五个任务块与结果逐句分行、关联背景一行结论、遗留上限与旧记忆不改写。`tests/notes.test.mjs` 增至 33 项，新增任务记忆“结果 / 改动 / 验证 / 遗留”分节与单点单行断言。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、client 48，全部通过（共 335 项）；`client.js`、全部 `host/*.js` 语法检查与 `git diff --check` 通过。

### 12.8 可选“本轮范围”与 W-05 重排（v0.7.2 / T-29）

- **定义**：用户确认“本轮范围 = 这次需求或迭代明确纳入、并承诺交付的改动项与能力边界”。它只写本轮包含的能力/行为边界，必要时可另写“不在本轮范围”说明明确排除项；不是任务流水、测试步骤或长期路线图。它是可选项：没有明确范围清单，或内容已与“任务目标 / 完成后的样子 / 任务”重复时省略。
- **模板位置**：放在 `## 目标达成情况` 下的 `### 任务目标` 之后、`### 完成后的样子` 之前；使用 `### 本轮范围`，可选 `### 不在本轮范围`；各范围项一条一行。`SUMMARY_DESCRIPTION_HEADINGS` 已加入“本轮范围 / 不在本轮范围 / 本轮不包含”，`normalizeRequirementDescription` 只在需求描述确实有这些小节时生成对应三级标题，没有时不输出。客户端 `DESC_HEADING_WORDS` 也识别这些标题。
- **提示与表单**：`client.js` 的 `MEMORY_TYPE_HINTS.summary` 与占位示例展示可选的本轮范围/不在本轮范围；`host/tools.js` 的 `PROJECT_MEMORY_GUIDE`、`host/index.js` 系统提示写明定义、位置、边界与“没有或重复时省略”。
- **W-05 实际更新**：修改前通过 `VACUUM INTO` 备份 `%DSH_HOME%\workspace-hub\backups\v072-pre-w05-format-20261231-191555.sqlite`（`integrity_check=ok`）。随后仅用 `hub_memory edit` 重排 W-05「需求 R-03 总结：任务中心更懂人：说明可读、批量归档与会话关系补全」：保留目标、任务目标和六条“本轮范围”；按新格式整理六条关键决策、六个任务小节、三条关联背景与十二条遗留。W-05 仍为 `candidate`，未确认；其他旧记忆未改写。
- **测试与回归**：`tests/v07.test.mjs` 增至 12 项：含“本轮范围”的需求会保留并归一并生成 `### 本轮范围`，不含的需求不生成该可选小节；其余结构、旧记忆不改写断言保留。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、client 48，全部通过（共 335 项）。

### 12.9 协同进度点、等待与自动唤醒（v0.7.3 / T-30）

- **问题与目标**：A、B、C 协同处理任务时，B 可能需要等 A 的某个开发进度，A 随后可能等 B 和 C 的进度；这个进度不一定是任务节点。等待必须是“登记后结束本轮、会话空闲”，不能轮询或阻塞工具调用；空闲等待不产生 token。进度到达后只需唤醒一次，并让会话从原处继续，而不是重复已完成的工作。
- **数据模型**：任务新增 `collaborationSignals`（进度点：`SG-xx`、`key`、`title`、`description`、`ownerSessionId`、`createdBy`、`status: pending|reached`、`reachedAt/By/ByLabel/Note` 等）和 `collaborationWaits`（等待：`WT-xx`、`sessionId`、`mode: all|any`、`conditions`、`status: waiting|satisfied|woken|cancelled`、`resumeHint`、`satisfiedAt/wokenAt/cancelledAt`、`wakeAttempts/wakeError/wakeRequestId/wakeVia` 等）。进度点是任务内的协作里程碑，不是任务节点；不新增 SQLite 表，旧任务缺字段时按空数组读取。`createTask` 初始化两个数组，`compactTask` 原样返回。
- **新增 `hub_task` 动作**：`define_progress`（`task_id`、`progress_key`，可选 `progress_title` / `progress_description` / `owner_session_id`；可复用并补全 wait 自动创建的 pending 进度点）；`signal_progress`（`task_id`、`progress_key`，可选 `progress_note`；可自动创建进度点）；`wait_for`（`task_id`、`signals` 进度键数组、`wait_mode: all|any`、`resume_hint`；缺省进度点自动建 pending）；`cancel_wait`（`task_id`、`wait_id`、`reason`）；`retry_wake`（`task_id`、`wait_id`）。键在写入时 trim 并转小写，匹配大小写不敏感。
- **权限边界（按 T-60 修订）**：执行者/用户可定义和标记；协作者只有在用户授予 `mark_progress` 后才可标记已存在且归属本会话的进度点。执行者或协作者只能为自己登记等待；协作者只能等待已经存在的进度点。只有等待者本人、执行者或用户可取消或重试自己的对应等待。待回复邀请、待协同、已退出、外部会话不能登记新等待或标记进度。等待与进度点不能提交结果、不能推进节点、不能改变任务状态；待验收或归档后不能新建等待或进度点。
- **等待语义**：登记时若条件已满足，直接返回 `satisfiedImmediately: true`，不创建等待、不自我唤醒；同一任务同一会话只保留一条 active 等待（`waiting` 或尚未成功唤醒的 `satisfied`），重复 `wait_for` 返回已有记录而不是叠加。等待满足后先标 `satisfied`；同一条件组在同一次信号评估中全部/任一到达后，只尝试投递一次。`all` 缺任一条件不唤醒，`any` 在首个条件到达时唤醒，后续条件不再唤醒已 `woken` 的等待。重复 `signal_progress` 返回 `already: true`，不重复触发唤醒。取消后即使进度后来到达也不会唤醒。
- **唤醒投递**：`deliverCoordinationWake` 先用 `sessionController.resolveAgent(sessionId)` 显式 resolve/resume 普通会话，再调用 `sessionController.prompt({ requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(30000))`。若 DSH 没有 `prompt` 方法，则回退到已解析 Agent 的 `followup`；若 `prompt` 存在但投递失败，不自动回退 `followup`（避免“prompt 已接受但报错”导致重复开轮），而是保留 `satisfied` + `wakeError`，等待人工 `retry_wake`。`deliverTaskWakes` 按会话把同一次满足的等待分组，每组只发一条消息；当前公开流程每会话每任务只保留一条 active 等待，分组逻辑用于防御重复/旧数据与未来扩展。成功把等待改 `woken`、记录 `wakeAttempts` / `wakeRequestId` / `wakeVia` 并写 `collaboration-wake` 事件；失败保留 `satisfied`、记录 `wakeAttempts` / `wakeError`、写 `collaboration-wake-failed` 事件并返回 warning。
- **唤醒消息**：只给增量——任务标题与状态、已到达进度点及备注、标记人、等待条件、保存的 `resume_hint`；明确提示“在原会话上下文中只处理这些进度解锁的未完成工作，不重复已完成部分；本次唤醒只发送一次”。不重新注入全部任务上下文，不创建新会话。若催醒后再需等待新进度，应重新 `wait_for`。
- **人工处理**：没有自动超时、定时轮询、自动死锁检测或自动解除；任务详情与 API 提供人工标记到达、取消等待、重试失败或已满足未唤醒的等待。会话内心智是：登记等待后结束本轮保持空闲；收到唤醒再从 `resume_hint` 继续。
- **记忆简报**：`sessionMemoryBrief` 新增“本会话登记的协作等待”段，列出 `waiting` / `satisfied`（含失败原因）的等待、任务、条件状态、`resume_hint` 和“不要轮询/重试或取消”提示；待回复邀请与待协同仍不泄露共享正文。
- **界面**：`TaskDetail` 的“协同与共享笔记”增加“协作进度点”和“协作等待”：显示 pending/reached、键、归属、到达者/时间/备注、等待者、all/any、条件状态、继续提示、唤醒次数/错误/取消原因；用户可“标记到达（用户）”、在 `satisfied` 时“重试唤醒/再次发送唤醒”、取消 `waiting` 或 `satisfied` 的等待。会话右侧 `SessionTasksTab` 的邀请区增加本会话等待卡片（状态、任务、条件、继续提示、失败说明），提供取消入口与“查看任务”。`client.js` 导出 `taskProgressSignals`、`taskCollabWaits`、`collabWaitStatusInfo`、`collaborationWaitsForSession` 等纯函数供测试。
- **工具与系统提示**：`hub_task` 描述、字段（`progress_key/title/description/note`、`owner_session_id`、`signals`、`wait_mode`、`resume_hint`、`wait_id`）和 `COORDINATION_GUIDE` 说明等待后结束本轮、不轮询、单次唤醒、失败人工重试、无自动超时/死锁；`host/index.js` 系统提示加入“协同进度点与等待唤醒”段。
- **测试**：新增 `tests/coordination.test.mjs` 53 项，使用临时隔离 `DSH_HOME` 与 fake `sessionController`（resolveAgent + prompt，不唤醒真实会话）。覆盖：执行者定义进度、协作者登记自身等待并保存继续提示、重复 wait 返回已有、wait 不改变任务状态/节点/提交状态、等待期间不发送 prompt；all/any、重复信号、已到达再等待立即满足；归属/待回复邀请/外部会话/执行者权限、代他人登记拒绝；`resolveAgent` 先于 `prompt`、queue 模式、唤醒消息包含任务标题/进度/备注/继续提示；失败保留 `satisfied` + `wakeError`、重复信号不自动重试、`retry_wake` 成功且二次幂等；`prompt` 不可用时回退已解析 Agent 的 `followup`；取消等待/已唤醒不可取消/取消后不再唤醒；用户标记到达与取消；待验收任务拒绝新进度/等待；工具字段、说明和系统提示。`tests/client.test.mjs` 由 48 项增至 53 项，新增等待状态标签、按会话过滤等待、任务详情与会话面板控件检查。
- **全量回归**：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、coordination 53、client 53，共 393 项；`client.js` 与全部 `host/*.js` 语法检查、`git diff --check` 通过。
- **真实验证边界**：本机 fake `sessionController` 覆盖了 resolve→prompt 的调用顺序、queue 模式、幂等与失败保留；插件重载后系统提示已更新。尚未在运行中的真实空闲/离线普通会话上完成“登记等待 → 结束本轮空闲 → 另一会话标记到达 → 被实际唤醒并继续”的端到端验证；真实浏览器点击任务详情/会话右侧的等待卡片也仍主要由 53 项客户端检查与组件/辅助测试覆盖。真实库未写入测试进度点/等待，也没有 schema 迁移；旧任务缺字段按空数组兼容。

### 12.10 需求协调者、里程碑汇报与收件箱消息 Tab（v0.7.4 / T-31）

- **角色模型**：由会话创建的需求默认把创建会话记为协调会话（`coordinatorSessionId`），发起来源 `sourceSessionId` 仍保留为来源记录；两者可以不同。协调者不等同于执行者：可以只认领/执行一部分任务，其他任务仍由人工指派，后续再由 T-32 自动派发。用户或当前协调者可用 `hub_requirement action=set_coordinator` 改派；旧需求缺协调字段时，读取时以来源会话作为兼容协调者，不改写旧记录。
- **需求字段**：新增 `coordinatorSessionId`、`coordinatorLabel`、`coordinatorAssignedAt`、`coordinatorAssignedBy`；`createRequirement` 在发起会话场景默认写入协调者，用户创建时可显式指定协调会话；`compactRequirement` 同时返回这些字段。
- **消息存储**：新增 `inboxMessages` 集合与 `inbox_messages` 表（`IM-xx`，`category/kind/event/title/summary/body/requirementId/taskId/coordinatorSessionId/authorSessionId/authorLabel/source/sourceEventId/createdAt/updatedAt/readAt/dismissedAt`）。表在首次打开时由既有 `CREATE TABLE IF NOT EXISTS` 创建，schema_version 仍为 3；不新增迁移、不改写旧表数据。已读/关闭状态可持久化，消息超过 1000 条时裁掉最旧记录。
- **里程碑触发**：`task.submit`、`task.accept`、`task.block`、`task.fail` 捕获任务事件的唯一 ID，调用 `emitRequirementMilestone` 写入 `requirement-milestone` 消息（事件 `submitted/accepted/blocked/failed`）；`requirement.complete` 写入 `requirement-complete` 消息。消息按 `sourceEventId` 去重；重复调用不新增记录、不重复发通知。需求归档时不再为该需求生成新里程碑消息。
- **协调通知**：里程碑先写入未读消息，再通过现有 `queueNotify` 通知协调会话（批量合并到本次动作的 `c.notifications`，由 `flushNotifications` 调用既有 `resolveAgent` + `agent.followup`）；当前操作会话不是通知对象，避免自己给自己发通知。通知文本明确“你是需求协调者，请查看任务实际结果并向用户汇报；可用 `hub_requirement action=report` 写汇报，任务事实以任务中心为准”。通知发送失败只产生 warning，不影响任务提交/验收/阻塞/失败结果，消息仍在收件箱。
- **协调汇报**：`requirement.report` 只允许当前协调者或用户调用（`requirement/report-forbidden`），内容写入 `requirement-report` 消息，记录 `authorSessionId`、`authorLabel` 与 `source=coordinator/user`；汇报是收件箱消息，不是项目记忆候选，不会自动确认或生效。
- **收件箱接口**：`buildInbox` 保留 `items` / `count`（动态待处理事项），新增 `pendingCount`、`messages`（未关闭，按时间倒序，最多 200 条）、`messageCount`、`unreadMessageCount`、`attentionCount = pendingCount + unreadMessageCount`。`inbox.mark_read`、`inbox.mark_all_read`、`inbox.dismiss` 分别标一条已读、全部已读、关闭；`dismiss` 只允许用户操作（Agent 调用拒绝），关闭同时补记已读，消息保留在状态历史中但不进收件箱列表。
- **收件箱界面**：HubPage 的收件箱头部增加“待处理 / 汇报”Tab，待处理保留原有按类型分组；汇报按需求分组，显示未读点、消息类型标签（任务里程碑 / 协调汇报 / 需求收口 / 系统通知）、标题、摘要、关联编号、时间、已读/未读、标为已读、关闭，组头可查看需求；全部已读在汇报 Tab 顶部。侧栏徽标与任务中心收件箱按钮使用 `attentionCount`（待处理 + 未读汇报），头部文字分开显示“N 项待处理 · M 条未读汇报”。打开收件箱时若没有待处理但有未读汇报，默认切到汇报 Tab。
- **需求详情**：新增“协调会话”元信息行，可打开协调会话；未归档且存在会话候选时提供改派下拉框，调用 `requirement.set_coordinator`。发起会话仍单独显示，二者不混同。
- **工具与提示**：`hub_requirement` 描述加入 `set_coordinator` / `report` 动作以及“协调者与执行者分离、汇报是消息不是候选记忆、必须基于事实”的约束；`hub_requirement` 字段新增 `coordinator_session_id`、`report_title`、`report_content`；系统提示新增“需求协调与汇报”段，说明协调者离线或通知失败不阻塞任务，任务事实以任务中心为准。
- **测试**：新增 `tests/inbox.test.mjs` 31 项（隔离 `DSH_HOME`，fake Agent `followup` 记录通知），覆盖默认协调者、另一会话执行、提交/验收/阻塞/失败/收口消息、协调通知与汇报说明、同源事件去重、非协调者汇报拒绝、协调者/用户改派、旧协调者失权、消息持久化/未读计数/单条已读/全部已读/用户关闭与 Agent 不可关闭、工具字段和系统提示。`tests/client.test.mjs` 增至 57 项（新增 4 项：消息类型、汇报 Tab/未读/已读/关闭、徽标与头部计数、协调会话显示/改派）。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、coordination 53、inbox 31、client 57，共 428 项；`client.js` 与全部 `host/*.js` 语法检查、`git diff --check` 通过。
- **真实库与验证边界**：重载前先用 `VACUUM INTO` 备份真实库；新版本首次打开时创建 `inbox_messages` 表，未改写需求/任务/记忆。收件箱 Tab、协调会话改派的真实浏览器点击尚未逐项走查；本轮以 31 项 Host 回归、57 项客户端源码/辅助检查与真实库只读/结构核对覆盖。当前阶段不包含会话队列、自动入队/自动派发、需求自动拆分或自动改派执行者，这些留在 T-32/T-33。

### 12.11 会话任务队列、三档派发与自动路由（v0.8.0 / T-32）

- **派发模式**：工作区设置新增 `dispatchModes[workspaceId]`，取值为 `suggest`（仅建议，默认）、`queue`（自动入队）、`auto`（自动派发）。设置动作 `settings.update` 接受 `dispatch_mode`，校验后写入 `settings.json` 并记 `dispatch-mode` 事件；`getFullState` 同时返回顶层的 `dispatchMode` 与 `state.dispatchMode`。模式只影响之后新建或重试的任务，不追溯批量改派已有任务，也不自动拆分需求。
- **任务字段**：任务新增 `queueState`（`null|queued`）、`queueEnteredAt`、`queueNotifiedAt`、`dispatchLock`、`dispatchReason`、`dispatchSource`、`autoDispatch`、`allowSubagentDelegation`。`compactTask` 返回这些字段与 `queuePosition`（当前会话队列中的 1-based 位置）。旧任务缺字段时默认未锁定、自动可派发、未队列化，不需要迁移。
- **自动可派发判断**：`createTask` 的任务级默认值为：需求下的任务默认 `autoDispatch=true`；带需求创建的独立任务/用户界面创建任务也可自动路由；代理创建且不带需求的独立任务默认 `autoDispatch=false`，避免任务中心在会话即将认领前抢走任务。可用 `auto_dispatch=true` 显式开启、`auto_dispatch=false` 退出。`autoDispatchTask` 只处理无执行者且状态为 `unclaimed/failed` 的任务，并跳过 `dispatchLock=true` 或 `autoDispatch=false` 的任务。
- **自动候选**：`service.dispatchCandidates(state, task)` 只考虑已有独立会话执行者/显式任务关联/同需求/同模块/同标签的会话，按分数、队列长度、最近更新时间排序；**排除需求协调者、需求发起会话和任务创建会话**。已暂停队列的会话不进入自动候选。被排除的会话仍可由用户手动指派/改派；这是“除非用户明确指定”的路径。优先级目前为：显式关联本任务 / 同需求已有执行或排队任务（45）→ 同模块（25）→ 同标签（15）；没有候选时按模式处理。
- **queue 模式**：把任务自动放进首选相关会话队列（`status=assigned`、`queueState=queued`、`dispatchSource=auto-queue`、`dispatchLock=false`），记录选择原因与当时队列长度；**不新建会话，不因为入队本身唤醒空闲会话**。没有相关会话时任务留在待认领池并记录原因，不自动创建新会话。
- **auto 模式**：有相关会话时入队并尝试唤醒空闲会话（`dispatchSource=auto-dispatch`），如果会话正在执行/阻塞/等待或队列暂停则只入队不唤醒；没有相关会话时调用既有 `dispatchSessionTask` 新建独立会话并发送 handoff，新任务标记为队列化（已发送首项通知）。新建会话失败时任务留在待认领池并写入警告和事件。
- **子代理边界**：自动路由只有任务 `allowSubagentDelegation=true` 且 `auto` 模式才尝试子代理；父会话取任务来源会话或需求协调者，必须在线且已有自动子代理在途数 < 1（同一父会话同时最多 1 个自动子代理）。不允许时回落到相关会话/新会话路径。普通自动路由不会启用子代理；`task.update` 和 `create` 可设置 `allow_subagent`。
- **队列推进**：`queuedTasksForSession` 按 `queueEnteredAt` 和任务编号稳定排序。`sessionHasQueueBlocker` 把当前会话有 `in_progress/blocked` 任务、或存在 `waiting/satisfied` 协作等待视为阻塞；会话记录 `queuePaused=true` 也阻止推进。`wakeQueueIfReady` 给会话投递下一条“队列下一项”消息，写入 `queueNotifiedAt` 并把事件记入 `queue-notified`；同一任务已有 `queueNotifiedAt` 时不会重复投递，`queue_resume` 可强制重投。`task.submit` 提交后调用该逻辑，因此同一会话可在任务提交后收到下一项；阻塞、失败、取消不触发。`claim` 清空队列状态，`release/retry/reopen` 也清理队列字段。
- **人工控制**：`task.enqueue`（id、session_id、reason）把任务加入/移动到某会话队列，记录 `dispatchSource=manual-queue`、`dispatchLock=true`；`queue_pause` / `queue_resume` / `queue_clear` 以 `session_id` 操作会话队列，`queue_clear` 将排队任务退回待认领池并写 `queue-cleared` 事件。手动 `assign`/`dispatch_session`/`dispatch_subagent`/`attach` 设置 `dispatchLock=true` 和 `dispatchSource=manual`；`release` 解除锁。`queue_resume` 在会话空闲时尝试继续队首。
- **不改变验收边界**：队列推进只通知会话 `claim` 下一项，不代替执行、节点推进、提交或验收；不自动接受任务，不自动拆分需求。队列消息复用现有 `queueNotify`/`notifications` 通道，在 `handleAction` 保存状态后发送，当前会话自己的队列通知也用同一批次（`allowSelf=true`），避免在保存前开启新轮次。
- **界面**：设置弹窗新增“当前工作区任务派发模式”三档选择并随 `settings.update` 保存；任务详情侧栏新增“派发与队列”卡（派发模式、执行者锁定、自动派发、队列位置、最近决策、子代理许可），未认领/已分派任务新增“加入会话队列…”入口（复用指派弹窗但调用 `task.enqueue`）；会话右侧面板新增“会话任务队列”区，显示当前执行中任务、按序号排列的排队任务、暂停/恢复/清空按钮、等待协作等待时暂停推进的提示。`client.js` 导出 `DISPATCH_MODE_LABELS` 与 `sessionQueuedTasks`。
- **工具与提示**：`hub_task` 描述加入 `enqueue / queue_pause / queue_resume / queue_clear` 及 `DISPATCH_GUIDE`；字段新增 `auto_dispatch`、`allow_subagent`；系统提示新增“分派与会话队列”段，说明三档模式、排除规则、队列阻塞与人工控制、不追溯改派、不自动拆需求。
- **测试**：新增 `tests/dispatch.test.mjs` 36 项（隔离 `DSH_HOME`，fake Agent followup / sessionController / subagents）。覆盖默认仅建议、手动认领、自动入队、队列排序与位置、队列模式不唤醒、提交后单次队列唤醒、已通知队首不重复、暂停阻止推进与恢复重投、队列改派、清空退回池、自动派发空闲相关会话、自动新建会话、无候选项留在池、`auto_dispatch=false`、手动锁定与释放、需求协调者/发起者/任务创建会话排除、`allow_subagent` 显式委派及每父会话 1 个并发上限、工具字段与系统提示。`tests/client.test.mjs` 增至 62 项（新增 5 项：队列辅助、派发模式标签、设置选择器、任务详情派发状态/入队入口、会话队列/控制按钮）。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、coordination 53、inbox 31、dispatch 36、client 62，共 469 项；语法检查与 `git diff --check` 通过。
- **真实库与验证边界**：本阶段不新增表或 schema 版本，只在 `settings.json` 保存工作区派发模式、在任务记录上增加可选字段；重载后只读核对 schema 3、`integrity_check=ok`、42 个任务均无 `queueState`/`autoDispatch` 字段（按兼容默认读取）、`inbox_messages` 2 条（T-31/T-32 里程碑）、`settings.json` 未写入 `dispatchModes`（默认仅建议）；未执行任何真实自动派发。发布前用 `VACUUM INTO` 生成 `v080-pre-release-20261231-230632.sqlite`（integrity ok，schema 3，6 需求、42 任务、5 项目记忆、41 任务记忆、26 会话私有记忆、18 任务共享笔记、2 收件箱消息、491 事件）。自动新建会话和自动子代理在测试中使用 fake `sessionController`/`subagents`，尚未在运行中的真实空闲会话上端到端验证。真实浏览器点击设置模式、任务详情队列入口和会话队列按钮仍由 62 项客户端检查覆盖，属于后续验收/实际使用核对项。

### 12.12 v0.8.0 发布核对（T-33）

- **范围核对**：R-06 的 T-31（需求协调者、里程碑汇报、收件箱消息 Tab）与 T-32（会话队列、三档派发、自动路由）均已提交待验收；T-33 为发布核对任务。没有自动拆分需求；没有让发起会话自动成为执行者；没有自动超时或死锁处理；没有在真实库启用自动派发。默认派发模式仍为“仅建议”。
- **版本与文档**：`package.json`、`GET /state`、README 当前版本与 DETAIL 头部均为 `0.8.0`；README 记录 v0.8.0 功能、测试清单、各新增回归说明与真实库核对；DETAIL 12.10（T-31）、12.11（T-32）与本发布核对覆盖规则、边界与验证。
- **回归**：在隔离 `DSH_HOME`/纯函数环境运行全部 12 个套件，共 469 项通过：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 44、notes 33、coordination 53、inbox 31、dispatch 36、client 62；`client.js` 与全部 `host/*.js` 语法检查、`git diff --check` 通过。运行后已清理 `wh-*` 测试临时目录。
- **真实库**：发布前 `VACUUM INTO` 备份 `%DSH_HOME%\workspace-hub\backups\v080-pre-release-20261231-230632.sqlite`，`integrity_check=ok`、schema 3；计数：需求 6、任务 42、项目记忆 5、任务记忆 41、会话私有记忆 26、任务共享笔记 18、收件箱消息 2、事件 491。旧任务没有 v0.8 队列/派发字段，按兼容默认读取；`settings.json` 没有 `dispatchModes`，默认仅建议；未执行真实自动派发/队列写操作。真实库中的 2 条收件箱消息来自 T-31/T-32 提交里程碑；R-06 协调会话由 T-31 手动补记。
- **重载与已知边界**：插件已重载，运行中系统提示包含 v0.8 的“需求协调与汇报”和“分派与会话队列”说明。自动新建独立会话、自动子代理、真实空闲会话的队列唤醒尚未在真实会话上端到端验证（由 fake sessionController/subagents 的 dispatch 测试覆盖）；真实窗口的设置模式切换、任务详情“加入会话队列…”、会话队列暂停/恢复/清空按钮未逐项浏览器点击实测，由 62 项客户端检查覆盖。后续由用户验收 T-31/T-32/T-33 后再决定是否收口 R-06。

### 12.13 协同读取路径脱敏修复（v0.8.1 / T-37）

- **发现**：在双会话验收演示 T-35 中，等待邀请回复的第二会话 B 报告：虽然记忆简报没有展示共享笔记，但接受邀请前通过任务详情/事件看到了普通笔记与待确认笔记正文。事件记录 `note-added` 的 description 含笔记全文，`hub_board view=task` 直接返回全部任务事件，且 `hub_timeline`/`hub_board` 的其他视图也没有按当前会话身份过滤。
- **影响范围**：待回复/已拒绝/已退出/已移出邀请或待协同记录的非执行者会话，可通过 `hub_board` 的 task、requirement、summary、events、task-memory 视图；`hub_timeline` 事件列表；`hub_memory search` 的任务记忆结果读取共享笔记、任务结果或任务记忆。记忆简报本身的限制没有覆盖这些工具读取路径。
- **修复**：`service.taskContentRestricted(task, sessionId)` 把“不是当前执行者/已接受协作者，但存在该会话邀请或待协同记录”的任务识别为受限；`restrictedTaskIds` 批量计算。`board(agent,args)` 将 agent 会话传入 `boardForWorkspace`。受限会话的 task 视图只返回标题、目标描述、类型/状态/优先级/需求/时间等 `publicTaskSummary`，不返回结果、节点/验收、记忆引用、协作字段与事件；requirement 视图中的受限任务降为摘要并过滤其事件；summary 视图的任务降为摘要，事件按受限任务过滤，收件箱待办/消息中关联受限任务项被剔除；events 视图过滤受限任务事件；任务记忆视图对受限会话返回 `task/memory-forbidden`。`hub_timeline` 工具传入 `sessionId` 复用同一事件过滤；`hub_memory search` 过滤受限任务的任务记忆。
- **恢复边界**：接受邀请成为协作者、原本是执行者、或没有该任务邀请/待协同记录的会话保持原读取行为；限制只在“待回复/拒绝/退出/移除且无执行者/协作者身份”时生效。项目记忆（工作区级 active）不在本次限制范围。
- **测试**：`tests/collab.test.mjs` 从 44 项增至 52 项，新增 8 项：待回复会话 task 视图最小摘要且无秘密、requirement/summary/events 视图均不泄露、任务记忆视图拒绝、`hub_memory search` 不返回受限任务记忆、`hub_timeline` 不含受限任务事件、接受后恢复完整任务视图与任务记忆。全量回归：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 52、notes 33、coordination 53、inbox 31、dispatch 36、client 62，共 477 项；语法与 `git diff --check` 通过。版本 0.8.1；本修复不新增表或 schema。真实库未写入测试数据；演示任务 T-34/T-35/T-36 的数据保留用于本次用户验收。

### 12.14 邀请记录与编号显示补全（v0.8.2 / T-38、T-39）

- **背景**：用户验收 T-25 时打开 T-35 详情，看不到 INV-01 是谁邀请谁、原因是什么、谁成为了协作者；同时共享笔记卡片没有显示 TN 编号，W / TM / SM 记忆编号只是 9.5px 低对比灰字，用户一度误以为说的是任务编号。
- **T-38 邀请记录**：`client.js` 新增 `collaborationInviteHistory(task)`，历史包含已接受、已拒绝、已撤回、已退出、已移出等非待回复邀请，按最近处理时间倒序；任务详情新增“邀请记录”区，每条显示状态、邀请人 → 被邀请人、邀请人/被邀请人、原因、处理结果（接受邀请或直接加入成为协作者、拒绝、撤回、退出、移出）、来源（主动邀请 / 待协同自动补发 / 直接加入）、说明与时间。待回复邀请继续保留在待办区并补充显示被邀请人，不与历史重复。协作者标签显示“由某会话/用户邀请加入”或“由某会话/用户直接加入”，并保留移出入口。
- **T-39 编号显示**：任务详情每条共享笔记的标题行渲染 `TN-xx` 徽标（`title="共享笔记编号"`）；`.wh-mem-id` 改为 10px 等宽徽标（浅色底、边框、`--wh-text2`），项目记忆卡片/详情、任务记忆卡片/详情及右侧会话私有记忆卡片统一使用，便于与 W / TM / SM 编号对照。
- **验证**：`tests/client.test.mjs` 从 62 项增至 65 项，新增邀请历史包含已接受/排除待回复与排序、邀请记录渲染字段、共享笔记 TN 编号与记忆编号徽标样式检查；全量 12 个套件共 480 项通过：acceptance 56、v4 58、archive 27、v05 31、v06 26、v07 12、collab 52、notes 33、coordination 53、inbox 31、dispatch 36、client 65。版本 0.8.2；不新增表或 schema，不改真实数据、邀请状态机与权限规则。

### 12.15 邀请人与登记人显示会话标题（v0.8.3 / T-40）

- **问题**：v0.8.2 的邀请记录直接使用 `invitedByLabel`，T-35 中显示为“会话 317a7232”；左侧会话栏只显示标题“DeepSeek 界面定制能力咨询”，两者无法对应。
- **修复**：`client.js` 新增 `sessionNameOf(id, fallback)`：先按会话 ID 在 `sessions` / `sessionRecords` 中查标题，查到真实标题时优先显示；无标题时回退到保存标签（如“用户”或短 ID）。邀请记录、待回复邀请方、待协同登记人、协作者来源及协作者区执行者名称均改用该规则；被邀请人/协作者仍按会话标题显示。
- **验证**：`tests/client.test.mjs` 65→66 项，新增会话标题优先于短标签的断言；全量 12 套件 481 项通过（client 66），语法与 `git diff --check` 通过。版本 0.8.3；只改前端展示，不改邀请数据、状态机与权限。

### 12.16 收件箱汇报全文、历史回查与待处理状态同步（R-07 / T-48）

- **Host 收件箱快照**：`buildInbox` 保留原有 `messages`（未移出，按时间倒序）与 `messageCount`、`unreadMessageCount`，新增 `dismissedMessages`（已移出，按 `dismissedAt` 倒序）与 `dismissedCount`；两类消息都保留完整 `body`、`summary`、`taskId`、`requirementId`、`readAt`、`dismissedAt` 等字段。受限会话的收件箱截面同样过滤 `dismissedMessages`，并以过滤后的消息重算 `unreadMessageCount` 与 `attentionCount`。
- **待处理项说明与进度**：`buildInbox` 的 `review` 项新增 `acceptanceDone`、`acceptanceTotal`、`acceptanceAllDone` 与动态 `detail`：仍有未确认步骤时为“还有 N 项人工验收步骤未确认。”；全部勾选后仍保留该待办，`detail` 为“人工步骤已全部确认，待用户验收。”；只有用户实际执行 `task.accept` 成功后任务离开 `review`，该项才消失。`note-review`、`candidate`、`blocked`、`failed`、`closeable` 等项也带可直接展示的 `detail`。
- **用户动作即时同步**：`handleAction` 在用户动作（未带 `context.agent`）返回对象且没有 `inbox` 字段时，自动附带当前的 `buildInbox(state)`；因此确认/不共享笔记、确认候选、勾选验收步骤、实际验收等动作的响应都会带回最新待办与计数。客户端 `runAction` 与 `refreshWorkspace` 同时调用 `refreshHubBadge()`，侧栏徽标不等 6 秒轮询即可同步，轮询继续作为其他会话变更的兜底。
- **移出与已读语义**：`inbox.dismiss` 只写入 `dismissedAt` / `dismissedBy`，不再把未读消息强制标为已读；移出后消息离开 `messages`、进入 `dismissedMessages`，未读计数只统计未移出的消息，历史保留原已读/未读状态。`inbox.mark_read` 允许对已移出消息标为已读（不要求重新回到活动列表），以便在历史中阅读并保留状态；`inbox.mark_all_read` 仍只处理未移出的未读消息。无 schema 变更，旧消息正文不改写。
- **客户端纯函数与目标选择**：新增 `inboxPendingKey`（按类型、目标对象与 noteIds 生成待办 key）、`inboxPendingDetail`、`inboxReportTarget`、`inboxReportTargetExists`、`inboxReportSnapshotLabel`、`inboxReportFullText`。目标选择按汇报类型：`requirement-complete` / `requirement-report` 打开关联需求，`requirement-milestone` 打开关联任务；都有时按类型取主目标，无目标或目标不存在时按钮禁用/隐藏并提示。`inboxReportSnapshotLabel` 生成“汇报时状态：…”文案（提交待验收 / 已验收 / 阻塞 / 失败 / 取消 / 协调汇报 / 需求收口等），不由旧正文推断或改写。
- **收件箱双栏 UI（固定头部 + 全文）**：`.wh-inbox-pop` 桌面改为宽模态双栏（左侧 330px 紧凑定位列表 + 右侧详情，最大 1040px）；≤960px 变单栏，选中项进入详情并出现 `← 返回汇报列表` / `← 返回待处理列表` 返回按钮。左侧汇报列表只显示类型、未读/已读、时间、最多两行标题及关联编号/已移出标记，不显示摘要和操作按钮；左侧待处理列表只显示类型、对象编号与标题，操作按钮统一在右侧。右侧 `.wh-inbox-detail` 为 `flex-direction:column; overflow:hidden`：`.wh-inbox-detail-head` 固定显示标题、类型、关联编号、汇报时间、汇报时状态与按钮组；`.wh-inbox-detail-content` 独立滚动并默认显示完整正文与管理提示（无预览折叠态）。固定头部不再保留多余的「读全文」按钮（正文已默认完整展示），未读时提供「标为已读」并调用 `inbox.mark_read`，已读后不再显示；「查看关联对象 →」与「移出收件箱」也在固定头部，不随正文滚动。标为已读不切换 Tab、不关闭收件箱、不移出；`renderInboxReportDetail` 的全文使用 `MemoryStructuredText`（`collapsible:false`、`sentenceReading:true`）。历史区标题「已移出收件箱」，历史项同样为紧凑卡片，选中后右侧默认显示全文，可继续查看关联对象或标为已读，不提供再次移出入口。切换选中项时 `inboxContentRef` 将正文滚动区复位到顶部；左侧列表滚动位置保持。
- **返回与滚动恢复**：`openInboxReportObject` 记录当前 Tab、选中任务/需求/记忆/视图/历史模式、汇报选中项和 `.wh-inbox-list` 的 `scrollTop`，关闭收件箱并打开对应任务或需求；页面顶部出现 `.wh-inbox-returnbar` 的「← 返回汇报列表（保持原位）」。`returnToInbox` 恢复原 Tab 与选中状态、切回汇报 Tab、恢复选中汇报（全文默认显示），并通过 `inboxRestoreRef` 在重开弹层后恢复列表滚动位置、聚焦选中卡（窄屏聚焦返回按钮）。普通切换 Tab、打开任务/需求/记忆/会话会清除该返回状态；收件箱内按 Escape 关闭。
- **待处理直达**：`goToPending` 先按当前状态校验待办是否仍有效（候选仍为 `candidate`、笔记仍为 `pending`、任务仍为 `review` 等）；失效时刷新状态并提示“该待办已处理或状态已变化，已刷新待处理列表”。有效时：候选调用 `openMemory(id, {openDetail:true})`，窄屏经 `detailRequest` 进入详情；待确认笔记跳到任务详情并滚动到 `#wh-task-note-<TN>`、聚焦 `[data-note-action="confirm"]`；待验收结果滚动到 `#wh-task-acceptance` 并聚焦第一条未勾选的人工步骤，若已全部勾选则聚焦 `#wh-task-accept-btn`；邀请跳到任务协同区，阻塞/失败打开任务，可收口打开需求。`TaskDetail` 新增 `focusRequest` effect；`MemoryView` 新增 `detailRequest` effect，均只在来源请求匹配时执行。
- **旧 Host 兼容**：客户端 `inboxPendingPresentation` 在待处理项缺少 `acceptanceDone/Total/AllDone` 或 `detail` 时，从 `state.tasks` 的 `acceptanceSteps` 派生进度与文案；`inboxDismissedMessages` 在响应缺少 `dismissedMessages` 数组时，从 `state.inboxMessages` 中按 `dismissedAt` 派生历史。`INBOX_SYNC_ACTIONS` 中的动作若响应未携带 `inbox`，`runAction` 会追加 `refreshWorkspace()` 拉取最新状态；移出汇报后若响应缺少 `dismissedMessages` 也会刷新，确保旧 Host 进程下待办列表、历史区与计数仍能同步。
- **测试与文档**：`tests/inbox.test.mjs` 41 项通过，新增待验收步骤进度/全勾保留/实际验收移除、用户动作返回 inbox、笔记确认与候选确认后待办移除、未读移出保留历史与已移出消息可标已读；`tests/client.test.mjs` 105 项通过，新增汇报目标选择、汇报时文案、紧凑列表、固定头部与默认全文、无读全文按钮、独立滚动内容区、返回滚动恢复、待处理直达、旧 Host 兼容派生、窄屏与键盘断言；全量 13 套件 561 项通过。README 已补充用户入口与行为说明。

### 12.17 协作进度点与等待状态展示（R-07 / T-49）

- **协议与权限边界**：不改变 v0.7.3 的进度点/等待协议、唤醒投递机制与既有权限；`compactTask` 继续返回完整 `collaborationSignals` / `collaborationWaits`。`tests/coordination.test.mjs` 增加 6 项权限用例（总计 59 项）：等待者本人可重试失败唤醒、等待者本人可取消自己的等待、无关协作者不能重试/取消他人等待、已取消等待不能重试。
- **状态与计数 helper**：`COLLAB_WAIT_STATUS` 标签更新为等待中 / 待投递 / 已投递唤醒 / 已取消；`collabWaitStatusInfo` 将 `satisfied + wakeError` 标为「投递失败」（红色）、`satisfied` 无错误标为「待投递」、`woken` 标为「已投递唤醒」（紫色）。`collabWaitCounts` 分别统计 waiting / pending / failed / woken / cancelled / total；`collabProgressStats` 统计进度点 total / reached / pending；失败与已取消绝不进入 `woken` 计数。未知状态显示「未知」，不按等待中伪造。
- **头部协作摘要**：`TaskDetail` 仅在 `progressStats.total > 0 || waitCounts.total > 0` 时渲染 `.wh-collab-summary`（位于 `wh-meta-strip` 与节点轨道之间）：进度点摘要为 `进度点 N · 已到达 M`，等待摘要为完整的五类计数。摘要按钮调用 `focusTaskSection('wh-task-progress' | 'wh-task-waits')` 滚动并聚焦目标区块；普通任务不渲染摘要、进度块或等待块。
- **进度点区块**：进度块仅在 `progressSignals.length > 0` 时渲染（id `wh-task-progress`），标题说明更新为“可选跨会话前置条件；到达后唤醒等待者，不改变任务状态”；头部显示总数与已到达数。每张卡片显示状态徽标、短标题、进度点标识徽标、归属会话标题（缺失显示“未指定”）、完整条件；已到达时显示到达凭据（`reachedNote`，缺失显示“到达依据未记录”）、到达信息（到达人/会话标题、时间、说明）；未到达显示“到达信息：尚未到达”；始终显示当前等待者（活跃 waiting/satisfied 等待的等待者会话标题，无则“暂无等待者”）。缺失 `description` 时亦显示“到达依据未记录”。仅在任务活动（assigned / in_progress / blocked）且未到达时显示「标记到达（用户）」和执行者/用户及已获授权归属会话的标记权限提示（见 T-60）；到达后只读。
- **等待区块**：等待块仅在 `progressWaits.length > 0` 时渲染（id `wh-task-waits`），头部显示五类计数；权限说明写明标记到达、重试/取消、已投递/已取消边界。每张等待卡片显示状态徽标、等待者会话标题（缺失“未命名会话”）、等待记录编号、模式（任一到达/全部到达，缺失“模式未记录”）、条件（进度点短标题 + 已到达/未到达；缺失条件标题时显示“条件未记录”）、登记时间与登记人、条件满足时间、投递时间/最近尝试/尚未投递、尝试次数、继续提示以及对应状态说明。等待中允许取消；待投递/投递失败允许「重试唤醒」与「取消等待」；已投递唤醒/已取消不显示重试，已取消文案说明不再投递且不能重试；所有时间/字段缺失显示“未记录/尚未满足/尚未投递”等，不编造。
- **刷新与会话侧栏**：`PROGRESS_SYNC_ACTIONS`（define_progress / signal_progress / wait_for / retry_wake / cancel_wait）在用户操作后追加 `refreshWorkspace()`，使任务卡与摘要计数即时更新。会话右侧等待卡片为 `satisfied` 等待增加「重试唤醒」按钮，保留「取消等待」；失败/待投递说明文字改为“投递失败/待投递”，并注明等待者本人、执行者或用户可操作。
- **验收样本与测试**：新建独立验收样本任务 T-54「T-49 验收样本：协作进度点与等待状态」（不关联 R-07、不属于交付范围，验收后可取消或归档）：含 3 个进度点（已到达 1、未到达 2）与 5 条等待（等待中/待投递/投递失败/已投递唤醒/已取消各 1）；等待者为离线样本会话，重试会保持失败并增加尝试次数，取消可立即生效。`tests/client.test.mjs` 109 项通过，新增计数、状态标签、摘要定位、进度卡字段、等待卡字段/操作条件、会话侧栏重试/取消等断言；`tests/coordination.test.mjs` 59 项通过；全量 13 套件 571 项通过。
- **手工共享笔记格式**：手工 `add_note` 笔记不经过自动兜底生成器，不自动重排；系统提示、`TASK_NOTE_GUIDE`、`add_note` 的 content 参数说明和任务详情输入区统一提示使用短小节标题 + 编号/嵌套列表（1.、1.1），每个独立要点单独一行，避免整段或只按句拆开的流水账。TN-38 已手工重排为「协作区展示 / 计数与操作 / 验收样本 / 验证」四个小节及嵌套条目，不再包含关于 TN-38 自身的元说明。相关客户端与 notes 断言已更新。

### 12.18 候选记忆确认与去向（R-07 / T-50）

- **Host 语义核对与测试**：`memory.confirm` 只把候选改为生效；`memory.edit` 不改 status，因此候选编辑草稿后仍是候选；`memory.supersede` 直接创建 `status: active` 的新条目并把旧条目改为 `superseded`，不生成新候选；`memory.archive` 记录 `statusBeforeArchive`；`memory.restore` 对 candidate / superseded 恢复原状态，其余按生效恢复，并清空归档字段。`tests/v4.test.mjs` 新增 13 项（58→71）覆盖：候选编辑保持候选且不注入、确认后进入匹配/注入、直接替代立即生效且旧条目停止匹配、替代不产生新候选、候选归档恢复仍为候选且不注入、已替代归档恢复仍为已替代且不注入、生效条目归档恢复仍为生效；并核对归档前后原文不变。旧记录若缺少 `statusBeforeArchive` 仍按兼容规则回到生效，不批量改写旧数据。
- **动作与去向 helper**：`MEMORY_FLOW_STATUS_LABELS`、`memoryFlowInfo(flow)` 统一生成详情提示、列表移出提示与空态文案、去向筛选与按钮名（确认→生效中、忽略/归档→已归档、恢复→候选/生效中/已替代、直接替代→生效中、编辑草稿→仍为候选）；`memoryCardDomId(key)` 生成卡片焦点锚点 id。`MEMORY_SYNC_ACTIONS` 覆盖 remember / propose / confirm / edit / supersede / archive / restore，`runAction` 在响应未带 `state` 时调用 `refreshWorkspace()`，新 Host 正常响应则直接使用响应里的完整 state。
- **确认层与候选提示**：候选详情操作改为「编辑草稿」「忽略（归档）」「标记替代（直接生效）」「确认生效」；点击「确认生效」只打开 `ConfirmDialog`，显示「生效范围：…」与“变为生效中并参与派发/交接时的记忆匹配与注入”，并说明取消不改变状态。取消只关闭弹窗、不调用动作；确认后才调用 `memory.confirm`，提示“已确认生效，已移入项目记忆·生效中”并记录去向。候选横幅与确认弹窗都显示生效范围、匹配/注入行为和确认前不参与匹配的说明。
- **确认后保持选中与列表去向**：列表自动选中逻辑只在当前选中不存在、或不在此筛选且没有对应流向提示时选择首条；确认/归档/恢复对应的条目即使已移出当前筛选，仍保持为右侧详情（`keepHiddenFlowSelection`）。筛选结果中该条消失时：还有其他条目则在列表顶部显示 `.wh-mem-moved` 去向提示条；列表为空则显示带去向标题和主按钮的空态；详情顶部显示 `.wh-mem-flow-banner`（含「查看生效中 / 查看已归档 / 查看待确认 / 查看已替代」）。`goToMemoryStatus` 切换状态筛选、选中同一条、退出 `mobileDetail` 并设置 `focusTarget`；焦点 effect 在目标筛选已渲染且卡片存在（且不在隐藏详情的窄屏模式）后 `scrollIntoView` 并 `focus({preventScroll:true})`，最后清空请求。用户手动改筛选会清除流向提示与焦点请求。
- **归档与恢复**：候选忽略弹窗明确“恢复仍是待确认候选，不会自动生效”；已替代条目归档恢复后仍为已替代，只读历史查阅、不参与匹配或注入；生效条目归档恢复仍为生效中。归档弹窗按当前状态说明恢复结果；详情恢复按钮调用 `memory.restore` 后从响应 `result.memory.status` 生成去向提示，不依赖前端猜测状态。归档后的同一条详情保持选中并显示「查看已归档」或恢复后去向按钮。
- **编辑草稿与标记替代分离**：`isDraftEdit` 使候选编辑弹窗标题为「编辑草稿 · W-xx」、按钮为「保存草稿（仍为候选）」、保存提示为“草稿已保存，仍为待确认候选，不会生效”；生效编辑标题为「编辑记忆 · W-xx」，提示仍为生效中。「标记替代（直接生效）」标题、保存按钮「立即替代并生效」、成功提示与详情操作名均与普通编辑分开；弹窗顶部警告明确新条目立即生效并进入匹配、旧条目立即停止匹配并标记为已替代、不生成新的待确认候选，并提示只想修改内容请取消并使用「编辑草稿」。
- **已替代历史**：保留列表「已替代」分组与状态筛选；已替代详情只有归档入口（无编辑/替代/确认），横幅与侧栏说明“仅作历史查阅，不参与匹配或注入”；归档恢复后仍为已替代。图谱中已替代节点与开关保留。
- **键盘、窄屏与主题**：记忆列表卡片由可聚焦 `div` 改为原生 `button`（`id` 为 `memoryCardDomId(key)`，`aria-pressed` 保留选中态，原生支持 Enter/Space）；按钮样式重置后沿用现有浅/深主题变量；去向按钮沿用 `.wh-btn`，提示条与确认层使用主题色变量；窄屏点击去向按钮先 `setMobileDetail(false)`，焦点 effect 在 `mobileDetail` 为 false 且目标卡片存在后才聚焦，不会聚焦隐藏列表。
- **验收样本与数据边界**：真实库已创建 8 条带「T-50验收样本」标签的样本（首轮 6 条 + 退回后复验 2 条），改动前已备份（`hub-20261231T233927Z-s0o8.sqlite`，2981888 bytes；复验前追加备份 `hub-20261231T234917Z-a2hg.sqlite`，3047424 bytes）：首轮 W-09「T-50 验收样本 A：待确认候选（工作区通用）」与 W-10「T-50 验收样本 B：编辑草稿与归档恢复」已在首次验收中确认生效（active）；W-11「T-50 验收样本 C1：旧结论（已替代历史）」（superseded，由 W-12 替代）、W-12「T-50 验收样本 C2：新结论（直接生效）」（active，替代 W-11；位于专用样本模块 M-01「T-50 验收样本模块」，避免进入通用会话记忆简报，验收后可归档该模块）、W-13「T-50 验收样本 D：归档恢复与编辑草稿」（candidate，首轮已体验归档/恢复）、W-14「T-50 验收样本 E：窄屏与键盘确认」（candidate）、复验新增 W-15「T-50 验收样本 F：确认层复验（工作区通用）」（candidate）与 W-16「T-50 验收样本 G：筛选确认与去向复验」（candidate）。W-11 是已替代且尚未归档，只在「已替代」或「全部」筛选出现；归档 W-11 后才进入「已归档」，恢复后仍回到「已替代」——首轮步骤未写明此筛选路径，导致在「已归档」筛选下找不到 W-11，现已修正验收步骤与说明。未改动业务候选 W-08 及其他既有记忆内容；样本验收后可归档，无需删除业务数据。全量 13 套件 601 项通过（`v4` 71、`client` 126）。
- **测试**：`tests/client.test.mjs` 126 项（新增 16 项：流向 helper、草稿/直接替代/恢复分支、确认层范围与动作、候选横幅、去向提示/空态、窄屏焦点、原生卡片、编辑/替代弹窗文案、已替代分组只读、状态刷新、样式）；`tests/v4.test.mjs` 71 项（新增 13 项）；全量 13 套件共 601 项通过（见验证记录）。

### 12.19 会话记录主从布局与归档提炼（R-07 / T-51）

- **数据与 Host 动作**：归档快照保存在 `sessionRecords[].archiveSnapshot`（不新增表、不迁移 schema）；归档摘要候选与私有记忆的关联保存在 `snapshot.summaryCandidateId`。`session.set_archived` / `session.restore` 处理归档与恢复：只有从未归档变为已归档时生成一份 `AS-xx` 私有归档快照；重复归档请求返回同一快照；已有的旧归档再次收到归档通知不会自动补录；`session.restore` 只清空 `archivedAt`，不重开关联任务、不改变任何项目记忆/候选状态，快照、候选关联与私有记忆都保留。
- **按需补录与归档摘要**：`session.backfill_archive_snapshot` 只允许已归档会话且无快照时生成一份 `source: 'backfill'`（来源显示「按需补录」）的快照；重复调用返回 `already: true` 与同一快照，不创建候选。`session.propose_archive_summary` 要求会话已归档且已有快照；默认预览由来源索引（快照、关联任务/需求）、已获准结论（本会话来源的生效项目记忆 + 已完成任务结果）和遗留项生成，不复制私有记忆正文、不纳入未生效候选；提交只创建 `status: 'candidate'` 的项目记忆候选（标签「会话归档摘要」），同一快照的后续提议返回同一候选并携带最新状态（待确认/生效中/已归档/已替代）。两份动作都不会修改需求/项目已有总结。
- **快照内容与隐私**：快照记录生成时间、来源（归档生成/按需补录）、关联任务/需求索引、处理的问题、关键决定、遗留、私有记忆清单（编号 + 标题 + 状态，含已提议候选当前状态）与来源索引；不写入私有记忆正文。快照与摘要候选均按会话归属访问，代理调用 `session.backfill_archive_snapshot` / `session.propose_archive_summary` / `session.restore` 时 `actorSessionId` 拒绝跨会话操作（`session/other-session`）；其他会话的 `session.turn` 记忆简报不包含该会话私有内容。
- **会话标题同步（C1）**：`getFullState` 返回的 `sessionRecords` 统一补充 `currentTitle` 并使用当前标题；来源为 `listSessions` 的当前标题（`readTitleSnapshots`），缺失时回退台账 `title`，不写回存储。返回项同时提供 `ledgerTitle` 保留原始台账标题；存储中的 `sessionRecords[].title` 不被改名；前端 `currentSessionTitle(record, sessions)` 使用同一优先级（当前 → 台账 → 可读回退）驱动列表、搜索与详情。
- **主从布局**：`SessionsView` 重写为桌面两栏（`.wh-sessions-list` 330px + `.wh-sessions-detail` 自适应），窄屏 ≤860px 单栏，详情模式通过 `.mobile-detail` 切换；行卡片为原生按钮 `button#wh-session-card-<id>`，返回时通过 `focusCard` effect 滚动并聚焦刚才的选中卡片。左列表搜索匹配当前标题、关联任务/需求标题与私有记忆标题/正文（仅用户视图），状态筛选为「全部 / 未归档 / 已归档」；每行显示当前标题、状态徽标、关联数、私记数、更新时间，不展开正文。详情头部显示当前标题、状态、最近更新、打开会话/已归档恢复会话；常规详情不展示内部会话 ID。
- **详情顺序与私有记忆**：详情依次为「关联与当前任务」（`SessionLinks` 当前优先、历史折叠）、「会话私有记忆」（默认最多 3 条，`查看全部 N 条`/收起，完整列表按条展开/收起全文）、以及有归档快照或已归档时的「归档快照与提炼」。私有记忆卡片展示「已提议：项目记忆候选 · <当前状态>」；未提议时「提议为项目记忆」打开可编辑弹窗（标题、类型、范围/模块、内容），取消不创建，提交走 `session.propose_memory` 只生成待确认候选；已提议时显示「查看项目记忆」直达记忆页详情。`生成私有摘要` 调用 `session.summarize`，提示仅本会话可见且不自动共享/提议。
- **归档与恢复界面**：已归档无快照时显示「旧归档·尚未生成」与「按需补录归档快照」单一动作，点击只调用补录，不打开候选表单；补录成功后显示同一快照及「预览并提议归档摘要」。预览弹窗可编辑标题与内容，明确取消保留快照不创建候选、提交不确认不覆盖；提交后同一区域显示「已提议：项目记忆候选 · <状态>」和「查看项目记忆」。已归档会话头部提供「恢复会话」，非归档头部提供「打开会话」与「归档会话」（生成快照）；恢复后提示不重开任务、不改变记忆/候选状态，已有快照和提议保留。
- **右侧当前会话面板**：私有记忆从 `v4BlockNode` 拆为 `v4MemoryNode`，移到可认领任务、本会话负责/协同任务之后；默认显示前 3 条并提供「查看全部 N 条」/收起与「生成私有摘要」；已提议状态显示项目记忆当前状态并提供「查看项目记忆」，通过 `jumpMemory` 打开记忆页详情。当前任务、待办/队列仍在私有记忆之前。
- **测试与数据**：`tests/v4.test.mjs` 新增 18 项（71→89），覆盖归档快照生成与重复幂等、旧归档不自动回填、按需补录幂等、补录前摘要提议被拒绝、归档摘要预览候选的内容边界、候选幂等与状态回读、恢复会话保留快照/任务/记忆状态、跨会话补录/归档摘要/恢复拒绝、其他会话简报不含私有正文、当前标题同步与回退且不写回存储。`tests/client.test.mjs` 新增 12 项（126→138），覆盖标题优先级、提议状态五态映射、归档摘要预览边界、主从布局/搜索筛选/原生行按钮、详情区顺序与默认 3 条、提议与状态回读、旧归档补录与预览分离、恢复提示、右栏顺序/折叠/状态回读、样式，以及“RequirementDetail 不引用 flowInfo/onGoStatus、MemoryDetailPanel 正确渲染流向横幅”的运行时白屏回归断言。全量 13 套件 631 项通过。白屏根因：T-50 将记忆流向横幅的 JSX 误替换进 RequirementDetail（未定义 flowInfo）而遗漏 MemoryDetailPanel；已恢复需求详情原横幅，并把流向横幅正确放回记忆详情，修复后需求页与任务详情页恢复渲染。真实库验收样本（先备份 `hub-20270101T000433Z-3h5l.sqlite`，3104768 bytes）：`session-t51-sample-active`「T-51 验收样本 A：当前会话（多条私有记忆与关联）」（未归档，6 条私有记忆、2 条当前关联 R-07/T-51）与 `session-t51-sample-legacy`「T-51 验收样本 B：旧归档会话（尚未生成快照）」（已归档、无快照，2 条私记、2 条历史关联 R-06/T-49）。样本会话为离线台账记录，「打开会话」与实际 DSH 会话无关；验收后可忽略或保留；私有记忆原文不改写。

### 12.20 R-07 全量回归与收口记录（T-52）

- **全量自动化结果**：13 个套件 631 项通过：acceptance 56、v4 89、archive 27、v05 31、v06 26、v07 12、collab 52、notes 42、coordination 59、inbox 41、dispatch 36、client 138、t46 22。`node --check client.js / host/actions-sessions.js / host/service.js / tests` 与 `git diff --check` 通过。各任务验收证据可由任务结果、`lateEvidence`（T-51 EV-L1）和任务中心事件回查。
- **实现与任务状态**：T-43（TN-21 v0.4 规格与原型）、T-46（任务详情验收与结果）、T-47（记忆页与共享笔记）、T-48（收件箱汇报与待处理状态）、T-49（进度点与等待）、T-50（候选记忆确认与去向）、T-51（会话记录主从与归档提炼）均已由用户验收；当前 T-52 为内部回归/文档收口，不替代任务验收。
- **跨页组合检查**：T-51 验收组合中发现并修复需求详情误含记忆流向 JSX（未定义 `flowInfo`）的白屏问题（b9d00ad）；新增 2 项作用域回归断言，刷新真实 DSH 窗口后任务中心、任务详情、需求详情、会话记录、记忆详情均可加载；jsdom HubPage 真实状态走查验证从会话记录进入 T-51 任务详情、需求页切换无运行时错误。证明 T-50/T-51 的记忆流向提示与需求详情互不影响。
- **C4 隔离检查**：`tests/v4.test.mjs` 覆盖代理跨会话补录归档快照/归档摘要/恢复被拒绝、其他会话简报不含私有正文、当前会话标题同步不写回；`tests/notes.test.mjs` 覆盖待确认共享笔记对无关协作者不可见、审核/撤回可选原因与任务记忆过滤；`tests/collab.test.mjs` 覆盖邀请制内容隔离；`tests/inbox.test.mjs` 覆盖确认共享/确认候选后待办移除。UI 为单一用户视角，未做真实多账户凭据切换。
- **数据完整性对比**：以 T-51 改动前备份 `hub-20270101T000433Z-3h5l.sqlite` 对照当前真实库：tasks 54→54（仅 T-51/T-52 因提交/验收/更新变化）；memories 16→18、taskMemories 47→48、taskNotes 39→40、sessionRecords 6→8、sessionLinks 66→70、sessionMemories 44→53；既有 taskMemories/taskNotes/memories 变更数为 0，既有任务/关联无批量改写；当前会话台账有正常追加。新增数据为 R-07 验收样本、快照/归档摘要候选与最后任务状态；不批量回写旧文本。
- **无障碍/响应式核查**：代码与测试覆盖原生按钮、弹窗焦点不外逃、窄屏详情/返回焦点、状态文字徽标、浅深主题变量；T-51 已刷新实机会话记录页；200% 缩放与纯键盘/浅深主题组合的最终实机复扫未在 T-52 独立执行，保留为未独立复核项（各任务验收时覆盖相应路径），不声称 T-52 已完成该实测。
- **边界与后续**：未实现/不在本轮：B4/B5/B6（含自动验证运行按钮等）、C2 收口总结时效、C3 验收回执；A1–A4 协同交付授权/共识/自撤回归 R-08（R-07 只做交互示意）。下一步：T-53 由第二评审方联合复核实现成果；用户决定任务验收与 R-07 收口，不自动确认候选、不自动关闭需求。

### 12.21 协同邀请自主承接（R-08 / T-55）

- **问题现象**：T-53 联合复核时，第二评审会话收到 INV-04 邀请通知后停在待回复并向用户询问是否接受，需要用户在右侧任务卡片手动点击「接受协同」，协同流程无法自动继续。
- **修复内容**：`notifyTaskInvite` 发给被邀请会话的通知末尾追加「自行判断并回复」说明：收到通知后先根据任务标题、目标摘要、邀请原因与自身职责分析是否应参与本任务，无需等待用户在界面点击「接受协同」或再次确认；被邀请会话可自主选择接受（`hub_task action=accept_invite task_id=... invite_id=...`）或拒绝（`hub_task action=decline_invite ... reason="原因"` 并说明理由），并把决定直接落实为工具调用、继续或结束，不要只询问用户是否接受。`host/index.js` 系统提示与 `host/tools.js` 的 `COLLABORATION_GUIDE`（随 `hub_task`/`hub_session` 工具说明注入）同步明确：应自行分析并决定接受或拒绝，而非默认一律接受，也不等待人工点击。
- **权限边界**：接受协同仍只授予当前任务的阅读和协作身份。不再将“可补充共享笔记”视为接受邀请的权限（见 T-60）。接受前只可见任务标题、目标摘要与邀请原因；接受后可读共享笔记和任务记忆，不代表用户验收。用户手动接受/拒绝按钮、撤回/退出/移出、审计事件与 C4 隔离规则全部保留；不自动替退出会话接受，也不自动接受不相关会话（由被邀请会话依据通知自行接受或拒绝）。
- **验证**：`tests/collab.test.mjs` 53 项通过（新增通知与系统提示/工具说明“自行分析并选择接受或拒绝、无需人工点击”断言）；全量 13 套件 632 项通过（acceptance 56、v4 89、archive 27、v05 31、v06 26、v07 12、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 138、t46 22）。注意：Host 侧提示文本修改需重载插件/重启 DSH 后生效；运行中的旧邀请（如 INV-04）由旧通知发出，重载后应撤回并重新邀请以携带新说明。

### 12.22 R-07 联合复核修订（T-53，待复审）

第二评审方在 TN-45《R-07 实现联合复核：需修改，暂不提交用户验收》中列出 5 项阻断、2 项非阻断与 1 项 CRLF 测试可移植性问题；修复基线为 `b9d00ad` 实现与 `bd65f90` 文档。以下为执行者处理记录，最终结论仍以第二评审方复审与用户验收为准。

- **C4 派生权限与归档只读**：
  - 新增 `canViewProjectMemory`：未获用户确认生效、且来源为某会话私记的候选（`sourceSessionId` 指向其他会话）只对来源会话与用户可见；已确认生效、已替代历史或用户视角仍可见。`board summary` 的候选、候选收件箱待办、`view=memory`（其他会话返回 `memory/candidate-forbidden`）、需求视图、`hub_memory search`、`hub_history` 关联记忆均按同一规则过滤；`hub_history` 现在接收并传递查看会话，关联任务先排除待回复受限任务，再过滤任务记忆与项目候选。
  - `filterEvents` 新增 `redactEventForSession`：除原有共享笔记事件外，会话私有记忆新增/摘要事件、私记共享事件、未生效候选的记忆事件（候选、编辑、归档/恢复等）对其他会话去除标题与正文；私记共享事件优先按任务笔记权限判断，待确认/不共享笔记即使在其他协作者事件中也只显示状态。作者本人仍可看到自己的私记与事件；无权会话不在事件中得到隐藏候选的 `memoryId`。
  - `task.add_note` 与 `session.share_memory` 在 Host 层拒绝已归档任务（`task/archived`），不再只靠界面隐藏写入入口；`confirm_note`/`reject_note` 原有归档检查保留。
  - 归档摘要候选的默认“遗留”只从快照 `taskIndex` 的未结束任务生成，不再把私有快照里的待办/问题标题带入候选；`client.js` 的预览/预填同步采用同一规则。私有快照本身仍保留私有记忆清单与问题标题，且仅本会话与用户可见。
- **真实 DSH 会话归档与恢复**：
  - `markSessionArchived` 先判断会话是否为宿主已知会话（`archivedSessionIds` 或 `resolveBySession`）：已知时先调用 `workspaceRegistry.archiveSession(id,{stopActivity:true})` 或 `unarchiveSession(id)`，成功后才更新 Hub 台账并生成/保留快照；失败返回 `session/host-archive-failed` 或 `session/host-restore-failed`，不改台账。桥接的宿主归档事件以 `host_synced:true` 回写，避免再次调用宿主接口。
  - 返回值新增 `hostSynced`/`hostKnown`。纯台账离线样本（DSH 中找不到对应会话）仍可生成私有快照，但返回 `hostSynced:false`，界面明确提示“DSH 中未找到对应真实会话，归档列表未改动/未改动 DSH 归档列表”，不冒充宿主同步。
  - **真实样本验证**：2027-01-01 09:14（北京时间）创建临时任务 T-56 并派发真实 DSH 会话；在任务中心「会话记录」选择 T-56 点击「归档会话」后，DSH 自动离开该活跃会话、侧栏该项变为灰显（归档态），Hub 生成私有快照 `AS-05`；点击「恢复会话」后任务中心绿条显示“会话已在 DSH 恢复可用。不重开关联任务，不改变项目记忆或候选状态，已有归档快照与提议记录保留。”，DSH 侧栏恢复绿点，点击「打开会话」可重新进入并看到之前消息与输入框；`AS-05` 保留且未重复生成。验证完成后 T-56 已于 09:15:50 取消并归档，临时真实会话于 09:16:21 再次归档；该任务与会话仅作测试样本，不进入产品范围。
- **需求收口总结的归档来源索引**：
  - `completeRequirement` 从需求来源会话、任务来源/执行会话及需求/任务会话关联中收集相关归档会话，若其已归档，则写入独立的 `## 归档来源索引` 小节：包含会话标题、快照编号/生成方式/时间（无快照的旧归档标“旧归档·尚未生成快照”）、关联任务与已生效的项目结论（`active` 且未归档，标题 + 一句结论）。不复制私有待办、未获准候选或私有正文；没有归档来源时不生成该小节。
  - 归档来源索引是收口时快照；会话在需求收口后才归档时，不重写已生效的需求总结，也不覆盖既有候选，保持两个方向互不覆盖。
- **键盘焦点与对话框**：
  - 抽出 `whDialogFocusables` 与 `whTrapDialogTab`，`Dialog` 与收件箱共用 Tab 前后循环规则；收件箱模态新增 `inboxPopRef`、打开后聚焦当前 Tab（`data-inbox-autofocus`）、Esc 关闭并回到触发按钮（捕获打开前焦点，找不到时回退收件箱按钮），`.wh-inbox-pop` 可接收初始焦点。
  - 窄屏记忆详情打开后聚焦「← 返回记忆列表」，返回时按记录的原卡片 `id` 聚焦；窄屏会话详情同理聚焦「← 返回列表」并保留原有返回列表卡片聚焦。使用真实状态在 jsdom 走查 11 项（收件箱初始焦点、Tab 循环、Shift+Tab 循环、Esc 回焦；窄屏记忆进入/返回；窄屏会话进入/返回）全部通过、0 条运行时错误。实际 DSH 窗口的 200% 缩放与浅深主题整屏复扫本轮未由执行者独立完成，保留为复审/用户验收待核对项。
- **证据徽标与到达凭据**：
  - `evidenceScopeTags` 先剔除“未实机/尚未实机/非真实环境”等否定表达，再判断真实环境；`未实机验证` 不再产生 `实机/真实环境` 徽标。多来源混合时返回 `混合来源（分项）` 与逐项标签（`分项：…`），提示每个标签只对应原文标注的部分，不整体冒充实机通过。
  - 缺少 `submissionVersion` 的旧证据显示为“验证记录（旧版混合）”“旧版混合记录 · 来源未分项”，原文保留，不再以“自动化验证证据/绑定当前提交”呈现；提交后补录也逐项标注来源。
  - 进度点“标记到达（用户）”不再写入固定的“由用户在任务详情标记到达。”回执；旧的该固定回执由 `progressNoteEvidenceText` 视为非证据，到达凭据缺失显示“未记录”。到达人/等待者优先显示当前会话标题或台账标题，历史短标签保留在 `title` 追溯提示。
- **测试与可移植性**：
  - `tests/client.test.mjs` 读取 `client.js` 时统一规范行尾；同一份 LF 与 CRLF 导出的客户端测试均为 142 项通过。
  - 全量 13 套件 **649 项通过**：acceptance 56、v4 100（+11：C4 事件/共享事件/候选收件箱与详情/hub_memory search/hub_history/归档任务写入/宿主归档同步与离线样本/归档摘要预填）、archive 27、v05 31、v06 26、v07 14（+2：归档来源索引与晚归档不覆盖）、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 142（+4：证据否定与混合分项、旧版混合记录、固定回执不当证据等，含焦点路径断言）、t46 22。`node --check` 与 `git diff --check` 通过。
- **遗留**：T-53 需由第二评审方对修订后的同一版本再次复核；执行者未自动验收任务、未自动确认任何记忆候选、未自动关闭 R-07。

### 12.23 R-07 联合复核第二轮修订（T-53，待复审）

第二评审方在 TN-47《R-07 实现二次复核：8735357 仍需修改》中确认归档来源索引、宿主归档主路径、LF/CRLF 与大多数已定位问题通过，但仍列出 C4 派生权限、真实宿主恢复失败分支、收件箱回焦、证据徽标四类阻断（其中归档来源索引本身通过，但其收口生成器仍复制未确认候选）。本轮修订如下，最终结论仍以第二评审方复审与用户验收为准。

- **C4 派生权限补齐**：
  - 任务详情返回的 `citedMemories`/`producedMemories` 改用 `projectMemoryForViewer`：其他会话对未确认候选只拿到“未生效候选（仅来源会话与用户可见）”、空正文与 `restricted:true`，不再返回标题或正文；已生效记忆仍按原规则可见。`projectMemoryForViewer` 与 `canViewProjectMemory` 共用同一可见性判断。
  - `hub_history` 现在还会对原始 `match.snippet` 与 `highlights` 做笔记级脱敏：对当前查看会话不可见的会话私记、受限任务共享笔记、未确认候选标题/正文建立敏感语料，命中片段（按 8 字窗口/短串检查，兼容 JSON 转义与空白）时把摘要替换为 `[摘要已按笔记权限隐藏]` 并清空高亮；自己的私记或已生效公开结论仍保留。测试用包含真实私记正文与候选正文的固定 snippet 验证“无权会话被整段隐藏、来源会话仍可见”。
  - 项目记忆动作层新增 `assertMemoryActionAccess`：编辑、归档、恢复在 Agent 调用时先校验候选可见性，越权返回 `memory/candidate-forbidden`；`confirmMemory` 与 `supersedeMemory` 在 Host 限仅用户可操作（Agent 返回 `memory/user-only`），不再由 Agent 直接生效候选或绕过确认。
  - 需求收口生成器只把 `status==='active'` 且未归档的引用/产出记忆纳入关键决策与关联背景，未确认的任务产出候选不进入总结；并在 v07 增加未获准候选不进入收口的回归。
- **真实会话恢复失败分支与宿主结果校验**：
  - `markSessionArchived` 现在读取宿主返回的 `archivedSessionIds`（若提供）并在归档/恢复后核对目标是否达到预期；归档返回列表不含目标或恢复后仍含目标，都按 `session/host-archive-failed` / `session/host-restore-failed` 失败，Hub 台账与快照保持原状，不写“成功”。
  - 移除 `session-bridge` 对 `workspace/session-unarchiving`（宿主恢复前事件）的监听；恢复后的 Hub 台账只由 `unarchiveSession` 成功调用后的动作更新，避免宿主恢复失败时 Hub 提前清掉归档标记。归档后的宿主事件仍通过 `workspace/session-archived` 同步，并以 `host_synced:true` 避免重复调用。
  - v4 新增失败分支回归：宿主归档抛错时 Hub 保持未归档且无快照；宿主恢复抛错时 Hub 保持归档与快照，与宿主 `archivedSessionIds` 一致；`workspace/session-unarchiving` 不再注册桥接处理器。真实 T-56 样本已在首轮实机验证通过；本轮改动后继续使用同一临时样本进行恢复/归档复核。
- **收件箱与窄屏回焦**：
  - 收件箱恢复效果现在只在列表 pane 生效，并按 `messageId` / `pendingKey` 聚焦原列表条目、恢复列表滚动；`returnToInbox` 与普通返回共用这条路径，不再在窄屏聚焦隐藏的详情返回按钮。
  - 收件箱进入详情（汇报或待处理）在窄屏会聚焦详情内的返回按钮；点击返回时记录当前选中项与滚动位置，返回列表后聚焦原条目。待处理列表卡片新增可定位的 DOM id。
  - 用真实库状态在 jsdom 走查由 11 项扩至 **20 项**，覆盖：初始焦点、Tab/Shift+Tab 循环、Esc 回焦；汇报列表→详情→返回；查看关联对象→返回汇报列表（选中项/焦点回到原汇报条目）；待处理列表→详情→返回；窄屏记忆/会话进入与返回。20 项全部通过、0 条运行时错误。实际 DSH 窗口的 200% 缩放与浅/深主题整屏复扫仍未由执行者独立完成，继续如实列为待核对项。
- **证据徽标逐条绑定**：
  - `evidenceScopeTags` 改为按句子/分句判断：识别“未做/没有做/未能做实机”“实机未验证”“是否实机”等否定、条件与不明确表述，只有同句存在明确肯定依据时才标 `实机/真实环境`；否定或不确定的实机提及分别归入 `未实机验证` 或 `未验证/未知`。多来源整段文本仍可返回“混合来源（分项）”。
  - 新增 `evidenceSegments` 与 `EvidenceLines`：把每句原文与其来源标签绑定渲染，混合来源分别标在各自条目上，不再用整卡顶部标签代表全部证据；当前提交、提交后补录与历史记录共用该渲染。任务详情与对话结果卡对缺少 `submissionVersion` 的旧证据统一显示“验证记录（旧版混合）/旧版混合记录 · 来源未分项”，原文保留且不作为结构化自动化结果；新提交的 `task-result` 卡片带上 `submissionVersion` 供区分。
  - 等待卡“登记人”也改为优先当前/台账会话标题，记录标签保留在 `title`；固定“由用户标记到达”回执不显示为凭据。
- **测试结果**：
  - 全量 13 套件 **666 项通过**：acceptance 56、v4 112（+12）、archive 27、v05 31、v06 26、v07 15（+1）、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 146（+4）、t46 22。`node --check` 与 `git diff --check` 通过；LF 与 CRLF 导出的客户端测试均通过（146 项）。
- **遗留**：T-53 仍需第二评审方复审与用户最终验收；实际窗口 200% 缩放/浅深主题整屏复扫缺独立证据，执行者未声称 B7 已完全通过；R-07 需求未收口，未自动确认候选或关闭任务。

### 12.24 R-07 联合复核第三轮修订（T-53，待复审）

第二评审方在 TN-49《R-07 实现第三轮复审：3cc09c2 仍需修改》中确认任务详情、记忆动作、收口、窄屏焦点效果、证据分项/旧版兜底/等待卡登记人与 LF/CRLF 等已成立；仍阻断的四点为：历史搜索的文本匹配策略、DSH 自身入口成功恢复后的台账一致性、收件箱隐藏列表时读取 `scrollTop` 导致“保持原位”失效、证据标签对计划/示例/栏目标题过度判为实机。本轮修订如下；B7 的 200%/浅深主题整屏复核按 TN-49 的边界列为**用户对最终同版的必做实机核对项**，不记为已通过。

- **历史搜索改为按查看者会话授权，不再使用文本匹配**：
  - 删除 `historySensitiveText`/`historyTextLeaksSensitive` 的固定窗口/长度文本匹配。`searchHistory` 对 Agent 查看者只对**其本人会话**命中返回原始 `snippet`/`highlights`/时间/事件序号；对其他会话的命中不返回原文与定位（`field='redacted'`、`snippet='[跨会话原文已按权限隐藏；请在对应会话中查看]'`、`highlights=[]`、`time=null`、`seq=null`）。用户视图（HTTP UI、无 Agent 会话）保持完整结果。
  - 关联任务/记忆仍按任务受限、候选可见性过滤；由于跨会话原文与事件定位整体不返回，短私记标题/短正文、编辑前历史文本、旧候选原文等无法通过片段匹配绕出，受限命中也不再带 `seq/time` 定位。v4 测试把原始 snippet/highlights 改为同时含私记正文与候选正文，并增加第二会话“本人命中”：无权 Agent 对跨会话命中的结果固定为 redacted/空高亮/空定位，同时保留自己的片段；来源会话命中保留自己的片段与定位。
- **DSH 自身入口恢复后的延迟对账**：
  - `session-bridge` 重新监听 `workspace/session-unarchiving`，但不再在事件回调里直接清 Hub 台账；监听器在 60/150/400/900ms 做有界延迟对账：只有读取到 `workspaceRegistry.archivedSessionIds` 已不含该会话后，才调用 `session.set_archived {archived:false,host_synced:true}` 同步台账。宿主恢复失败或仍未完成时，宿主列表仍含该会话，Hub 台账保持归档与快照。
  - `syncArchived` 先比较 Hub 当前归档标记与目标状态，相同则直接返回，避免任务中心入口恢复时与延迟对账重复写 `restored` 事件；归档仍由 `workspace/session-archived` 事件同步。
  - v4 回归用 `session-unarchiving` 处理器模拟两种情形：事件触发但宿主仍归档 → Hub 仍归档且快照保留；随后模拟 DSH 自身成功恢复（宿主 `archivedSessionIds` 移除该 id）→ 延迟对账后 Hub 台账清零归档标记、快照保留，且只有一次 `restored` 事件。任务中心入口失败分支（宿主归档/恢复抛错）继续保留原台账与快照的回归。
- **收件箱“保持原位”保存离屏前滚动位置**：
  - 新增 `inboxListScrollRef`，在列表 `onScroll`、进入详情（汇报或待处理）前记录列表滚动位置；窄屏列表隐藏后返回时不再读取没有布局盒的 `scrollTop=0`。`backToInboxList`、`returnToInbox`（从关联对象返回）与恢复效果都使用该 ref；恢复效果设置列表滚动位置并聚焦原列表条目/原选中项，同时清除详情 pane 的移动模式。
  - jsdom 真实状态焦点/滚动走查的 20 项现在同时断言：窄屏汇报返回、从查看关联对象返回、待处理返回后，**选中项、焦点、列表滚动位置（非零值 137/220/51）** 均恢复；真实库状态下 20 项通过、0 运行时错误。另在真实 DSH 窗口中把窗口缩至 906×913 窄屏布局复核：汇报列表向下滚动后进入 T-51 汇报详情并点击「← 返回汇报列表」，列表回到相同滚动位置且原 T-51 汇报卡片显示焦点轮廓；再次进入详情点击「查看关联对象 →」再点顶部「← 返回汇报列表（保持原位）」，同样回到原滚动位置并聚焦 T-51 卡片；待处理 W-08 进入详情后返回，焦点回到原待处理卡片。核对完成后窗口已恢复最大化。
- **证据标签只在明确已发生且有结果时标实机**：
  - `evidenceScopeTags` 的肯定条件增加双重约束：同句没有计划/建议/待/需/是否/示例/仅为/标题等非事实词，且关键词附近同时出现执行动作（复测/实测/核对/验证等）与结果（通过/正常/成功/完成等）才标 `实机/真实环境`。`计划周五进行`、`仅为示例`、只有标题的“实机验证”均归 `未验证/未知`，不再标实机；`实机环境复测通过`/`实机复测通过` 仍保留正例。
  - 新增 client 断言覆盖上述三个虚构短语的独立纯函数调用；逐句绑定 `EvidenceLines`、旧版对话卡与等待卡登记人前一轮修复保留。
- **测试与文档**：
  - 全量 13 套件 **669 项通过**：acceptance 56、v4 114（+2）、archive 27、v05 31、v06 26、v07 15、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 147（+1）、t46 22；`node --check`、`git diff --check` 通过；LF 与 CRLF 导出客户端均 147 项通过。
- **遗留与最终验收边界**：T-53 待第二评审方复审与用户最终验收；B7 的 200% 缩放/浅深主题整屏（验收弹窗、候选确认及去向、会话记录进返、收件箱返回）按 TN-49 边界列为用户对最终同版的必做实机核对项，不记为已通过；执行者未自动验收任务、未自动确认候选、未自动关闭 R-07。

### 12.25 R-07 联合复核第四轮修订（T-53，待复审）

第二评审方在 TN-51《R-07 实现第四轮复审：04b1016／46590ed 仍需修改》中确认 C4 历史搜索、收件箱保持原位/真实窄屏、快速成功与失败恢复、非阻断项等均通过；只剩**慢恢复一致性**与**空结果标题实机误标**两项。本轮修订如下。

- **慢恢复一致性（不再只依赖 1.5 秒窗口）**：
  - 会话记录新增 `hostArchived` 标记：归档经宿主成功（`hostSynced:true`）记为 true；离线纯台账样本记为 false；恢复后清为 false；旧归档记录首次读取时若仍在宿主 `archivedSessionIds` 中则补记为 true。
  - `HubService.reconcileHostArchiveLedger(ws,state)` 以宿主持久化 `archivedSessionIds` 为准：`hostArchived===true`、Hub 仍归档、宿主集合已移除该会话时，清除 Hub `archivedAt`、写入一次 `restored` 事件并保留快照/提议状态。`getFullState`（UI 正常刷新/轮询）与 `boardForWorkspace`（看板/接口读取）都会调用该对账并保存变化，因此即使延迟计时耗尽，下一次正常刷新仍能追上宿主的慢恢复结果。
  - 桥接的 `session-unarchiving` 延迟对账窗口由 1.5 秒扩至有界约 36 秒（60/150/400/900/800/1000/1500/2000/5000/10000/15000ms），覆盖宿主 1.6 秒甚至更晚落盘的成功恢复；失败/未完成时宿主集合仍含该 id，Hub 保持归档与快照；成功时只写一次恢复记录，任务中心入口恢复与延迟对账通过幂等检查避免重复事件。
  - v4 新增：① 宿主 1.6 秒后仍未提交时 Hub 仍归档且保留快照；② 1.6 秒后宿主才从归档集合移除时，延迟对账最终清除 Hub 标记、保留快照且仅一次 `restored` 事件；③ 不经恢复事件/计时、只调用 `getFullState` 刷新时，也按宿主集合对账成功并保留快照。
- **证据标签空结果标题**：
  - `evidenceScopeTags` 的结果词不再包含裸词“结果”，只接受“通过/正常/成功/完成/无异常/已实测/已复测/已核对/已验证”等明确结果；`实机验证结果：—` 现在归 `未验证/未知`，不含 `实机/真实环境`。`实机环境复测通过`/`实机复测通过`/`实机验证结果：通过` 仍保持实机正例。client 新增空结果标题负例与显式通过正例的纯函数断言。
- **测试与边界**：
  - 全量 13 套件 **673 项通过**：acceptance 56、v4 117（+3）、archive 27、v05 31、v06 26、v07 15、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 148（+1）、t46 22；`node --check`、`git diff --check` 通过；LF 与 CRLF 导出客户端均 148 项通过。
  - 非阻断项无回归；B7 的 200% 缩放/浅深主题/纯键盘实机仍按 TN-49/TN-51 边界列为用户对最终同版的必做核对，不记为已通过；R-07 未自动收口或验收。

### 12.26 R-07 联合复核第五轮修订（T-53，待复审）

第二评审方在 TN-53《R-07 实现第五轮复审》中确认证据标签（含空结果标题）已通过、慢恢复的顺序单路径已修；仅剩**并发恢复对账**一项：两个会话正常恢复重叠时，读侧对账绕过了工作区锁，旧快照可能回滚另一会话的恢复标记与审计事件。本轮修复如下。

- **对账共享工作区串行边界**：
  - 新增 `HubService.prepareStateForRead(ws)`：在与 `handleAction` 相同的 `withLock(ws.id, …)` 内读取最新状态、执行 `backfillSessionLedger`、`reconcileHostArchiveLedger`，有变化才 `store.saveState`，并返回这份状态。`getFullState`（UI 刷新/轮询）与 `boardForWorkspace`（看板/接口读取）都改为调用该函数；普通动作继续经 `handleAction` 的同一把锁串行执行。因此读侧对账不再用旧加载快照覆盖等待中的动作，动作也不会把已完成的对账结果回滚。
  - 单路径行为保持不变：宿主仍未提交时不清标记；宿主集合已移除且 `hostArchived===true` 时清标记、写一次 `restored` 并保留快照；离线纯台账样本 `hostArchived:false` 不自动恢复。
- **并发 A/B 回归**：
  - v4 新增重叠样本：A、B 均已由任务中心归档且各有快照；模拟 DSH 已将 A 恢复（宿主集合移除 A），随后从任务中心恢复 B 并让宿主的 `unarchiveSession(B)` 挂起；在 B 等待期间启动 `getFullState` 读侧对账（A 应被对账、B 仍归档），再放行 B 的宿主恢复并等待两者完成。断言 `Promise.all` 完成后立即读取：A、B 均恢复、两份快照都在、A 与 B 各只有 1 条 `restored` 事件（不会出现 A 先被对账写事件后又随 B 的旧快照回滚、再被后续刷新重写第二条）；随后再调用一次 `getFullState`，断言状态不回滚、A/B 恢复事件仍各 1 条。
  - 既有慢恢复顺序回归（1.6 秒时仍未提交、1.6 秒后提交、仅刷新对账）与宿主失败时保留归档/快照的断言继续通过。
- **测试结果与边界**：
  - 全量 13 套件 **675 项通过**：acceptance 56、v4 119（+2）、archive 27、v05 31、v06 26、v07 15、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 148、t46 22；`node --check`、`git diff --check` 通过；LF/CRLF 导出客户端均 148 项通过。
  - 本轮只改并发对账；TN-53 已关闭的证据标签与之前已关闭的 C4、收件箱真实窄屏、真实会话归档/恢复、非阻断项不重新打开。B7 的 200%/浅深主题/纯键盘仍为用户对最终同版必做核对，不记为已通过；R-07 未自动验收或收口。

### 12.27 R-07 联合复核第六轮修订（T-53，待复审）

第二评审方在 TN-55《R-07 实现第六轮复审：c0eca5c 仍需修改，暂不提交用户验收》中确认 A/B 状态回滚已修、快照保留，刷新/看板/动作共用工作区锁通过；仅剩**延迟桥接与刷新交叠重复写恢复事件**一项：`syncArchived` 的幂等预判在锁外，A 的 60ms 计时回调先读到旧归档状态再排队，期间刷新已把 A 恢复并写入事件，随后排到的桥接恢复又写第二条事件。本轮修复如下。

- **锁内幂等**：`markSessionArchived` 在 workspace 锁内读取最新状态后，若为桥接发起的恢复（`host_synced:true`、`archived:false`）且该记录已经恢复，则直接返回原记录、原快照与 `already:true`，不更新 `updatedAt`、不写 `restored` 事件、不改快照。桥接的锁外比较仍保留用于减少无谓调用，但“恰好一次”由锁内状态保证。普通用户恢复与归档、失败仍归档、`hostArchived` 清理与快照保留保持不变。
- **计时桥接 × 刷新 × B 恢复回归**：v4 新增 A/B 重叠样本：A 的 `workspace/session-unarchiving` 事件在宿主仍列出 A 时登记真实 60ms 计时对账，随后宿主移除 A；B 从任务中心恢复并让宿主 `unarchiveSession(B)` 挂起，UI 刷新排入同一工作区队列；计时到点后桥接读到旧状态并把恢复动作排到刷新之后；放行 B 后等待队列清空。断言 A、B 均恢复、两份快照 ID 与原快照一致、各只有 1 条 `restored` 事件（桥接不再追加第二条）；再次刷新后事件 ID 不变、快照不变、计数仍为各 1。无桥接回调的 A/B 对照与既有慢恢复、失败分支回归保持通过。
- **测试与边界**：
  - 全量 13 套件 **677 项通过**：acceptance 56、v4 121（+2）、archive 27、v05 31、v06 26、v07 15、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 148、t46 22；`node --check`、`git diff --check` 通过；LF/CRLF 导出客户端均 148 项通过。
  - 本轮只改桥接恢复幂等；TN-55 已关闭的 C4、真实窄屏返回、证据标签、换行回归与锁内状态对账不重开。B7 的 200% 缩放/浅深主题/纯键盘仍为用户对最终同版的关键路径必查项，不记为已通过；R-07 未自动验收或收口。

### 12.28 进行中任务的下一步、等待对象与停滞提示（R-08 / T-45）

T-42/TN-24 暴露的流程问题：任务处于进行中，但没有下一步、负责人、等待对象或最近推进时间，执行者结束一轮后两个会话都空闲，用户无法判断该由谁推进。T-45 做轻量流程容错，不新增全局状态机，不强制所有任务双确认，也不自动改派、唤醒或推进。旧任务不需要迁移；新字段缺失时按原字段回退。

- **进度动作与字段**：
  - 新增 `hub_task action=set_next_step`，参数 `task_id`（或 `id`）、`next_step`、`next_owner`、`waiting_for`（`none | collaborator | user | external`，中文 `无` 按 `none` 处理）。只有当前执行者或用户可调用；任务必须未归档且处于 `assigned / in_progress / blocked`。没有任何参数、或等待对象不在允许值时报错。
  - 任务新增 `nextStep: {text, owner, waitingFor, updatedAt, updatedBy}` 和 `lastProgressAt`。`text` 最多 500 字，`owner` 最多 120 字；新建时未填负责人则按等待对象默认“用户 / 外部 / 执行者”。`next_step` 为空且无等待对象时清空 `nextStep`。每次成功写入都会刷新 `lastProgressAt` 并记录 `task` 类型的 `next-step` 关键事件；任务状态、执行者、队列、需求/任务关联均不变。
  - 任务详情新增「更新下一步…」弹窗（`NextStepDialog`），初始值读取 `task.nextStep`，提交调用 `task.set_next_step`；说明文字明确该操作只显示进度，不会改派、改状态、唤醒或自动推进。任务树行、看板卡片、详情头部下方「下一步与推进状态」卡片均展示状态徽标、下一步、负责人、等待对象与最近推进时间；任务列表搜索也纳入下一步文本与负责人。
- **自动带出与时间刷新**：
  - 最近的推进时间在认领、指派、节点推进、等待登记/取消、进度点到达、阻塞/解除、提交、退回、重新打开 done 任务以及 `set_next_step` 时刷新；返回紧凑任务时输出 `progress.lastProgressAt` 与 `progress.idleMs`。旧任务若没有 `lastProgressAt`，依次回退 `startedAt → updatedAt → createdAt`，不编造新时间。
  - 阻塞时自动展示 `解除阻塞：<原因>`（来源 `block`），提交待验收时自动展示 `等待用户验收结果`（来源 `submit`）；存在协作等待时自动展示等待会话与条件（来源 `wait`）。阻塞/待验收的自动下一步优先于人工记录；取消等待后若人工记录仍为“等待用户”，会回退到该人工等待；人工下一步在普通进行中状态优先显示。提交并清空过期的人工 `nextStep`，指派/退回认领池也清空旧执行者的下一步。
- **状态与停滞判定（展示层）**：
  - `progress.state / stateLabel`：`in_progress` 进行中；协作等待或人工 `waiting_for=collaborator` → `waiting_collaborator` 等待协同复核；人工等待用户或待验收 → `waiting_user`（等待用户 / 等待用户验收）；人工等待外部 → `waiting_external` 等待外部；被阻塞 → `blocked` 阻塞；满足停滞条件 → `possibly_stalled` 可能停滞；已完成/取消/失败等保持原状态。
  - 只有 `in_progress` 参与停滞判定。若存在活动协作等待（`waiting` 或条件已满足待投递）、已接受协作者或人工等待对象，则免除停滞提示（等待者/协作者应当推进）。否则：未记录下一步 → “可能停滞”并给出“未记录下一步”；或距 `lastProgressAt` 超过 4 小时 → 同样“可能停滞”并给出超时原因；两者可同时出现。4 小时定义在 `host/constants.js` 的 `TASK_STALL_AFTER_MS`。
  - 停滞/等待只是展示与排序文案，不改变任务状态、不自动改派、不发送唤醒；`tests/t45.test.mjs` 明确断言 5 小时无推进提示后任务状态/执行者/下一步未变且无 `prompt` 调用。没有新增后台计时器或轮询任务。
- **工具与系统提示**：
  - `hub_task` 新增 `next_step` / `next_owner` / `waiting_for` 参数与 `set_next_step` 动作说明（`NEXT_STEP_GUIDE`），系统提示新增“进行中任务的下一步与停滞提示”，要求执行者结束一轮前为尚未提交、未阻塞且未等待的任务记录下一步，有实质推进后更新；等待/阻塞/提交自动带出，无需伪造；提示“可能停滞”不自动处理。
- **验证**：
  - 新增 `tests/t45.test.mjs` 24 项：hub_task 字段暴露；认领后缺下一步立即可能停滞；执行者记录下一步/负责人/无等待对象后转为进行中；持久化与审计事件；完整 UI 状态 `getFullState` 携带 `progress/nextStep`；协作者、无关会话被拒绝；空参数与非法等待对象校验；等待用户/协作等待/外部等待；取消等待回退人工等待；清空下一步；移除协作者后 5 小时无推进转为可能停滞，状态/执行者/下一步不变且无唤醒；重新记录后恢复；阻塞/解除阻塞/提交自动下一步与提交清空旧字段；旧任务缺字段回退；用户可更新；归档后拒绝更新。
  - `tests/client.test.mjs` 新增 4 项：状态色调与下一步/等待/空闲时间文案、列表/看板/详情渲染与弹窗接线、弹窗非阻塞说明。全量 14 个套件 **705 项通过**（acceptance 56、v4 121、archive 27、v05 31、v06 26、v07 15、collab 53、notes 42、coordination 59、inbox 41、dispatch 36、client 152、t46 22、t45 24）；`node --check` 与 `git diff --check` 通过。未在真实任务上写入测试数据（仅创建 T-57 验收样本用于用户实机核对），真实界面由用户按 T-45 验收步骤核对。

### 12.29 协同交付授权、回传唤醒、共识状态与执行者自撤回（R-08 / T-44）

T-44 按 TN-21 A1–A4 实现协同流程容错，不新增权限系统，不改历史数据，普通任务默认流程不变。

- **A1 交付授权（`task.set_delivery` / `hub_task set_delivery`）**：
  - 任务默认 `delivery.mode = read_only`（只读，在会话回复），紧凑任务与完整 UI 状态输出 `delivery`：`mode/modeLabel`、`allowedActions`、`allowedActionLabels`、`canPostReport/canMarkProgress`、`grantedBy/grantedAt/isExplicit`。只读时详情显示“当前不允许写入：协作者需在会话回复”，并区分“此前已归集，可回查”与“任务内未归集”。
  - 只有用户（无 Agent 会话）可设置 `task_delivery`，并明确选择 `allowed_actions` 子集（`post_report` 向本任务贴报告、`mark_progress` 标记指定进度点）；未选动作或非法动作报错。执行者/协作者调用 `task_delivery` 被 `task/delivery-needs-user` 拒绝，不能替用户扩大授权；执行者或用户可设回 `read_only`。每次授权写 `delivery-policy` 关键事件。
  - 详情「协同与共享笔记」新增交付方式行与「允许任务内交付…」弹窗（`DeliveryDialog`，两个动作复选）及「改为只读」按钮。
- **A2 回传与唤醒（`task.deliver_report` / `deliver_report`）**：
  - 已接受协作者须在 `task_delivery` 且 `post_report` 已授权时回传；只读或未授权返回 `task/delivery-not-authorized`，不写任何数据。若同时提供 `progress_key`，还需已授权 `mark_progress` 且目标已存在并归属本会话；在保存前拒绝不合格请求，不留部分报告。
  - 授权回传保存为可见共享笔记（来源 `collaborator-report`「协作者回传」），刷新任务记忆；若提供合规 `progress_key`，则标记进度、匹配仍有效的等待。未指定进度点或没有有效等待只返回 `receipt`，不自动开启会话。协作者不能在回传时隐式创建进度点。
  - 人工转录：执行者或用户调用 `deliver_report` 必须填 `reported_session_id`（可选 `reported_from_label`）；笔记来源为 `manual-transcription`「人工转录」，同时记录 `reportedFromSessionId/reportedFromLabel/transcribedByLabel`。即使任务为只读，人工转录仍允许（由用户/执行者主动记录来源），与协作者偷偷写入不同。
- **A3 共识与验收分离（`task.set_consensus`、`task.review_consensus`）**：
  - 任务存储 `consensus: { required, draft: {draftId, draftVersion, draftLabel, createdAt, createdBy}, reviews: [...] }`。普通任务默认 `required:false`，`submit` 不变。执行者或用户可用 `set_consensus` 开启/取消要求；开启时如无当前稿自动建版本 1，`new_draft:true`（详情「发布新稿…」）递增版本并生成 `T-xx-Dn`，旧稿复核记录留在数组历史中，但 `taskConsensusInfo` 只统计当前稿，新稿不继承旧稿同意。
  - 只有已接受协作者会话可 `review_consensus`：`decision=agree` 或 `changes_requested`（必须 `comment`）；记录绑定 `draftId/draftVersion/reviewerSessionId/reviewerLabel/createdAt`。同一审阅人对同稿以最新意见为准；要求修改只写事件并通知执行者，不改变任务状态。非协作者、未要求双方确认或尚无稿件均拒绝。
  - 派生的 `consensus` 包含 `required/draft/reviews/latestReviews/agreedCount/changesRequestedCount/ready/state/stateLabel/blocker`；仅当存在当前稿、至少一名仍为协作者的审阅人最新意见为同意且无人要求修改时 `ready=true`。`submitTask` 在写结果前检查 `required && !ready` 并以 `task/consensus-required`（409）拦截，提示当前稿与阻断原因。UI 在协同区展示当前稿、状态、复核意见与阻断说明，提供「要求双方确认 / 取消双方确认」「发布新稿…」；并明确提示用户不能代替协作者确认。
- **A4 执行者自撤回（`task.withdraw_submission` / `withdraw_submission`）**：
  - 仅当前执行者或用户（`assertExecutor`）可在 `status === 'review'` 时调用；协作者被拒绝。动作将任务回 `in_progress`、`submittedAt=null`、`completedAt=null`、`blocked=null`，保留 `task.result`（上一稿）与提交历史，调用 `clearAcceptanceTicks` 清空本次人工勾选、`returnNodes` 回退节点，刷新推进时间并写 `withdrawn` 关键审计事件（含原稿版本）。
  - 若任务要求双方确认，撤回时自动 `rotateConsensusDraft` 发布新稿（如“撤回后修改稿” `T-xx-Dn`），旧稿同意不继承；重提必须先让协作者复核新稿。普通任务无此步骤。
  - 协作者不能 `return`：`returnTask` 对非执行者 Agent 报 `task/return-forbidden`，提示使用 `review_consensus` 的 `changes_requested` 请求修改并提醒；验收 `acceptTask` 对任何 Agent 报 `task/accept-user-only`，只允许用户。所有动作经 `handleAction` 的工作区串行锁，验收与撤回并发时先获得锁者成功、后到者因状态不符失败。
  - 详情待验收操作栏新增「撤回提交…」弹窗（原因可选），提交调用 `withdraw_submission`，说明保留上一稿/清空勾选/新稿不继承等后果。
- **工具、提示与状态**：`tools.js` 新增 `COLLAB_FLOW_GUIDE` 与 `delivery_mode/allowed_actions/required/new_draft/draft_label/decision/comment/report/reported_session_id/reported_from_label` 参数；系统提示新增 A1–A4 规则。`appendTaskNoteRecord` 可记录来源与转录人；`service.js` 新增 `taskDeliveryInfo`、`taskConsensusInfo`，供 `compactTask`、`getFullState`、`board` 统一使用。
- **验证与边界**：
  - 新增 `tests/t44.test.mjs` **35 项**覆盖 A1–A4 全部路径（见 README T-44 节）；`tests/client.test.mjs` 新增 4 项弹窗/标签/共识/撤回接线检查（156 项）。全量 **15 个套件 744 项通过**；`node --check` 与 `git diff --check` 通过。
  - 未在真实 DSH 窗口实际点击 T-44 新增的交付授权弹窗、发布新稿弹窗、撤回提交弹窗；这些由客户端接线检查与 Host 测试覆盖，需用户按 T-44 验收步骤核对。验收样本 T-57 仍保留用户操作后的进行中状态，是否取消归档由用户决定。

### 12.30 七种来源共享笔记格式统一（R-08 / T-58）

用户指出 T-44 的 TN-59 与 T-45 的 TN-58 再次出现“有顺序但又有点凌乱的文本”，并明确参考已认可的 T-47/T-49/T-50 笔记。对照这些笔记，统一格式确定为：

```markdown
## 短分组标题（可多个，如 交付要点 / 验收样本 / 验证）
1. 主题或平铺要点
   1.1 细项
   1.2 细项
```

- **规范**：只用 `##` 作为分组标题，可有多组；每组内可以是 `1.`、`2.` 平铺要点，或 `1. 主题` 下缩进 `1.1`、`1.2` 细项（T-49/T-50 风格）；不写 `###` 小节标题，不写一个“记录（版本）”总标题再混多个 `##`/编号主题。
- **T-58 初始实现**：`appendTaskNoteRecord` 为七种来源调用 `host/note-format.js`。早期实现可能丢弃无正文标题、误判正文开头的数字；当前行为以本节下方的 T-63 修复为准。
- **兜底**：`buildFallbackSharedNoteContent` 恢复并保持 T-47 已认可的格式——`## 结果` + 平铺编号要点；`## 交接` 下 `1. 改动`、`2. 验证`、`3. 风险`、`4. 下一步`，各自 1.1/1.2 子项。
- **既有记录**：新增 `task.reformat_notes`（`hub_task action=reformat_notes`，可选 `note_id`，仅执行者/用户）整理存储原文、刷新任务记忆并写 `notes-formatted` 审计事件；已对 T-45 的 TN-58、T-44 的 TN-59 执行，TM-52/TM-53 同步刷新；T-58 的 TN-60/TN-61 也符合新格式。数据库原文此次按用户要求真实整理，仅改层级/编号，不改语义与任务状态。
- **要点粒度**：每个 `1.` 或 `1.1` 只写一句短要点，不能用分号/多句把多件事塞进同一编号项；否则界面按句分行会把续句变成无编号散行（T-44 TN-59 截图中出现的问题）。normalizeSharedNoteFormat 现在把多句/分号编号项拆为第一句主题 + 后续 `1.1`、`1.2`（括号、行内代码内的分号不拆），T-44/T-45/T-58 的笔记已再次整理。
- **提示与文档**：系统提示、`TASK_NOTE_GUIDE`、`add_note` 参数说明、任务详情输入提示统一改为参考 T-47/T-49/T-50 的「H2 分组 + 单层要点或 1.x 细项」规范，并要求每个编号项只写一句短要点，不再要求 `###`。README/DETAIL 已更新。
- **验证**：`tests/t58.test.mjs` 8 项（含多句/分号要点拆分为各自编号、括号内分号保留；T-49 嵌套保留、T-47 兜底保留、旧 H3/总标题转为 H2 分组、幂等、纯文本保留、摘要标签、七种来源登记）；`notes.test.mjs` 44 项（兜底恢复原格式、系统提示、reformat_notes 成功与越权拒绝）；`client.test.mjs` 160 项（显示整理、参考样式保留、纯文本与幂等）。全量 16 套件 **758 项通过**；CRLF 导出客户端 160 项通过；`node --check`、`git diff --check` 通过。

#### 12.30.1 共享笔记正文保真（R-08 / T-63）

- **写入与显示**：Host 仅整理可确认的列表和旧分组；保留 H2 总标题和没有正文的标题。裸年份、小数、引号、括号、链接目标、行内代码及有意义的空白不会被当成编号或切分符。遇到代码块、未闭合语法或无法确认层级时保留原文。旧笔记兼容整理只用于用户界面的状态投影，不回写数据库；客户端展示不再二次拆句，可能包含代码的正文以原文显示。
- **提交与重排**：提交兜底与任务记忆复用安全切分，复杂结果字段保留为原文块。任务记忆仍只归集可见和已确认笔记，并保留来源及审核状态。显式重排保持原授权和审计，只更新确有变化的笔记及其派生记忆；重复调用没有新的正文变化、事件或业务推进。无数据库迁移，不补写旧格式器已经删去的内容。
- **验证范围**：在隔离 `DSH_HOME` 使用 `tests/notes.test.mjs` 验证合法新写入、历史协作者笔记兼容、派生记忆、输入上限、只读投影及显式重排；`tests/t58.test.mjs` 对照旧格式与参考样式；`tests/client.test.mjs` 用组件替身核对数字、链接、代码围栏及任务记忆显示。新协作者报告经用户授权后回传，不再允许协作者直接补写笔记。没有在运行中的 DSH 操作真实笔记或刷新插件，界面人工核对应在隔离样本上进行。

### 12.31 统一协作授权（R-08 / T-60）

| 入口 | 执行者 / 用户 | 已接受协作者 |
| --- | --- | --- |
| `task.add_note` / `hub_session task_note` | 以调用者身份补充 | 不允许，包括标为待确认 |
| `session.share_memory` | 仅共享该任务当前执行会话的笔记；用户从会话面板操作时记为用户 | 不允许直接共享，私记仍归自己的会话 |
| `task.deliver_report` | 必须注明 `reported_session_id`；保留来源和转录人 | 仅凭用户确认的 `post_report` 回传，以当前真实会话署名 |
| `task.signal_progress` / 回传附 `progress_key` | 保留标记进度能力 | 须有用户授予的 `mark_progress`，且进度点已存在并归属本会话；随报告还须 `post_report` |
| `task.define_progress` | 定义进度点或指定归属 | 不允许用创建进度点来取得标记权限 |
| 邀请、读取、复核与等待 | 保留原流程 | 可接受或拒绝邀请，加入后可阅读和在要求共识时登记意见；仅能为自己登记既有进度点的等待 |

- 完整用户授权才生效；默认只读。`set_delivery` 只接受 `read_only` 或 `task_delivery`；后者需要非空 `allowed_actions` 数组，只能含 `post_report` 和/或 `mark_progress`。`read_only` 不得同时附带授予动作。`review_consensus` 仅接受 `agree` 或 `changes_requested`；非法写入不会改动既有记录或审计。
- 任务内交付不允许协作者提交、验收或接管、改派所协作的任务。既有共享笔记、旧授权记录与审计保留，不做批量迁移。切回只读立即撤销后续写入；已归集的报告仍可回查。
- Host 用 `assertTaskCollaborationWrite(c, task, action, { progressKey, progressTitle })` 统一判定。回传在工作区锁内先用 `post_report` 获取真实角色，再对规范化后的进度键执行 `mark_progress` 并使用返回的进度点；协作者不得借标记改变进度点标题。两项校验通过后才能写入。T-60 不改回传持久化与唤醒顺序或复核稿件绑定。
- 本地策略断言用隔离 SQLite 数据与虚拟会话身份验证允许及拒绝；新增用例不投递唤醒。真实运行插件未安装或重载，界面文字与接线由客户端测试核对。

## 13. 本次交付、固定成果与批量验收（R-09）

- 任务详情上方区分当前提交、未提交草稿和历史交付。可选的未交范围、未验证范围与发布声明绑定当前提交；声明不是部署证据。旧记录缺项不回填。验收回执与提交绑定，独立的补录不改变提交原证据或人工完成数。
- 成果在进行中登记为草稿。提交时选中登记标识及草稿版本，普通文件或固定 Git 对象的副本与清单、提交同事务保存。默认每任务最多十项草稿、单项 8 MiB、单次提交 24 MiB、工作区总量 256 MiB，超过上限不会部分提交。现有提交历史窗口不变。
- 私有 SQLite 成果表不进入普通状态、任务记忆和 JSON 导出。数据库备份含私有成果，只允许已认证的 owner 创建并须按私有文件保管。工作区和任务工作树内不能用作私有副本存储。
- 执行会话用 `hub_artifact` 管理当前获准的草稿，不获得已保存副本的额外读取权。用户通过认证成果接口按工作区、任务、提交和条目标识查阅。显式撤销停止该项草稿与所有提交版本的后续访问，不会删除已经下载的副本。工作区、来源授权或受信环境失效时停止相应访问。
- 首批来源验证限于可核实的本地文件和 Git 仓库，不借远端执行会话读取同名本地路径。网页接口不会将网络地址当成本机桌面凭据，不触发宿主文件管理器。可用时提供受限文本和栅格图预览、原版下载以及授权的逻辑位置；Office 原件以下载为主。
- 任务详情及会话右栏使用同一验收窗口。余项确认与用户验收记录一次持久化；提交换版或余项变动就返回核对。无余项仍一次确认，无可信稿次的旧提交没有批量动作。先提交验收再执行清理和通知；后续故障只提示，不回滚已保存的验收。
- `npm run test:delivery` 运行成果读取、私有持久化、批量归集和客户端接线的隔离用例。Git 原生用例需运行环境允许 Node 调用 Git；受限时明确跳过原生用例，不作通过依据。实际窗口、明暗主题和文件管理器行为应另在已授权的隔离环境核对，不在真实业务任务上模拟失败。

## 14. 委托评审验收试点（R-10 隔离候选）

以[低风险首版规格 v0.2](./DELEGATED-REVIEW-PILOT.md)为准。试点默认关闭；开发或验证候选不表示批准上线，也不启用真实工作区的委托规则。

- 认证 Owner 通过专用入口查询、确认或撤销当前受管工作区的规则。保存时复核规则版次与所选需求的范围快照；确认期间范围改变时拒绝旧请求，不自动重试。适用范围是指定需求下、可直接从提交内容核验的文档或调研；权限、发布、真实数据、人工见证和不确定事项不适用。启用后，符合规则的常规新任务默认获准入，不逐单申请；认证 Owner 可以在创建时明确选择人工。开工准则、执行者身份与所见稿件仍单独校验。旧任务不因编辑、移入或重开补获资格。
- 协调会话准备附加准则，服务器按版完整继承用户的必过项。独立会话在开工前确认准则；提交后，实际接单者本人还需核对该次冻结准则与可见材料。使用 `hub_delegated_review` 查看获准的任务、接单和记录结论，不用 `task.accept` 或任何人工勾选代替。
- 通过时持久化同一稿次的独立回执与完成状态。任务完成可统计，但不产生用户签收、不自动清理资源或收口需求。新取得的补录依然是补录，不替换既有回执所见的材料。

| 变化 | 尚未归集的委托任务 | 已合法归集的委托任务 |
| --- | --- | --- |
| 撤销或换版，包括收窄范围、编辑评审池 | 原准入不能继续委托归集；原人工入口可用 | 保留完成状态、原稿、独立回执和事件 |
| 规则仍生效，但没有合资格会话可接单 | 已满足提交条件的稿件继续排队；不按等待结果自动通过 | 不变 |
| 同版评审释放或失去身份资格 | 仍合规时可重新接单，重领不得沿用上次确认 | 不变 |
| 修改准则、撤回重提或新补录 | 修改已提交的准则须先撤回并确认；当前所见材料有变化时要重新读取 | 后续补录不修改已保存的验收依据 |
| 证据不足或要求修改 | 保留待验收及理由，不代替用户退回或验收 | 不变 |

`npm run test:delegated` 使用单独的临时 SQLite、宿主身份替身、组件替身和合成任务验证策略、评审与界面行为。实机验收的观察项见[试点核对清单](./DELEGATED-REVIEW-WALKTHROUGH.md)。替身测试不证明真实认证、跨会话身份或浏览器交互；实际启用和实机验证另行进行。
