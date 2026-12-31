# 工作区任务中心 · 实现说明

## 1. 定位

本插件是本地 DSH bundle：Host 端提供工作区级任务中心的数据、状态机、派发与清理、Agent 工具和 UI 的 HTTP 接口；Client 端通过 DSH 已有扩展槽位加入界面，不替换宿主界面。

> 本文档第 2–7 节是 v0.3 基线实现说明；v0.4 新增的 schema v3、工作区纳管、会话桥、会话/任务/项目记忆协同、Fork 与 UI 变更以第 8 节为准；v0.4.2 的需求归档联动以第 9 节为准；v0.5 的可读性、批量操作、会话台账补全与会话摘要以第 10 节为准；v0.6 的会话私有记忆标题、结构化摘要、卡片折叠与可编辑提议以第 11 节为准。

- 包名：`@local/dsh-workspace-hub`，版本 `0.6.0`（bundle，`cordis.patch.yml` 同时启用 `@deepseek-ai/dsh-experimental-worktree` 行）
- Host 入口：`host/index.js`（`inject = tools, webServer, workspaceRegistry, sessionController, agents, systemPrompt`；worktree 与 sessionSearch 等能力通过 `ctx.get` 可选获取）
- Client 入口：`client.js`（`window.__ModuleLoader__.load`，只 `require('react')`）
- 协议：`GET /workspace-hub-6b1e/state[?workspaceId=...]`；`POST /workspace-hub-6b1e/action`、`POST /search`、`POST /backup`、`POST /export`（POST 必须带 `x-workspace-hub: 1` 且为同源请求；路由默认复用 DSH 认证）

## 2. Host 文件

| 文件 | 职责 |
|---|---|
| `host/constants.js` | 路由、任务类型与默认节点模板、状态标签、错误类型、`STORE_VERSION = 1` |
| `host/store.js` | `%DSH_HOME%\workspace-hub` 下的存储：SQLite `hub.sqlite`（`node:sqlite`，schema v3，v2→v3 自动迁移）、`settings.json`、旧 JSON 迁移、在线备份、JSON 导出、工作区模式 |
| `host/service.js` | `HubService` 读侧与调度：工作区解析、串行写锁、`getFullState`（含存储信息、`state.routing` 与归一化的需求验收顺序）、需求任务排序 `requirementTaskOrder`、看板筛选、事件过滤、历史检索、路由建议、通知队列 |
| `host/actions-shared.js` | 节点推进、记忆生成/引用、交接包、Agent 会话工具、worktree 绑定/清理/恢复、`createTaskWorktree`（分支名避让）与 `enterTaskWorktree`（复用既有 worktree）、任务清理 |
| `host/actions-requirements.js` | 模块与需求 CRUD 及需求状态机、收口检查、三栏总结候选记忆、需求级 `acceptanceGuide` / `acceptanceOrder` 校验与保存、v0.4.2 需求归档联动与恢复 |
| `host/actions-tasks.js` | 任务 CRUD、认领/指派/独立会话/子代理/并入、缺陷回归 `reportRegression`、节点、提交/验收/退回、重开/取消/失败/重试、单个与批量归档/恢复、清理、检查项、验收步骤（`setAcceptance` / `toggleAcceptanceStep`）与锁定/清空规则 |
| `host/actions-memory.js` | 记忆的记住/提议/确认/编辑/替代/归档/恢复与设置更新 |
| `host/actions-sessions.js` | v4：会话台账与关联、会话私有记忆、任务共享笔记、协作者、C 登记工作段与窄 B 内部动作、Fork 前缀识别与继承；v0.5：Hub 派发会话记录、Fork 人工确认来源、会话摘要候选；v0.6：记忆标题、按任务聚焦的摘要与手动会话摘要 |
| `host/session-bridge.js` | v4 Host 事件接线：`agent/created` 注册 per-agent 记忆简报；`agent/pre-step` 记录用户轮次并刷新简报；`tools/result` 窄 B 兜底；镜像归档/恢复状态 |
| `host/http.js` | 上述 HTTP 路由，接收 UI 请求并负责统一错误响应 |
| `host/tools.js` | Agent 工具：`hub_board`、`hub_requirement`、`hub_task`、`hub_session`、`hub_memory`、`hub_module`、`hub_timeline`、`hub_history`、`hub_route`；`hub_task` / `hub_requirement` 暴露验收指引字段与面向人的写作约束，`hub_task` 支持任务笔记、协作者和批量 `archive_many` / `restore_many`，`hub_session` 处理私有记忆/共享/提议/摘要并暴露标题与写作规范 |
| `host/index.js` | 插件组合：安装各动作、路由、工具和系统提示补充（提示中引导先 `hub_board`，派发建议用 `hub_route`） |
| `tests/acceptance.test.mjs` | 验收指引 Host 回归（临时隔离 `DSH_HOME`，不读写真实数据）；`node tests/acceptance.test.mjs` 可复跑 |
| `tests/v4.test.mjs` | v4 Host、会话桥、记忆权限、协作者、Fork 与事件接线回归；`node tests/v4.test.mjs` 可复跑 |
| `tests/archive.test.mjs` | v0.4.2 需求归档联动、恢复边界、验收前提与独立归档隔离回归；`node tests/archive.test.mjs` 可复跑 |
| `tests/v05.test.mjs` | v0.5 批量归档、Fork 手动父会话、Hub 派发会话台账、会话摘要候选、工具和系统提示回归；`node tests/v05.test.mjs` 可复跑 |
| `tests/v06.test.mjs` | v0.6 会话私有记忆标题、自动/手动摘要结构、当前工作范围、旧记忆不改写与工具写作规范回归；`node tests/v06.test.mjs` 可复跑 |
| `tests/client.test.mjs` | 客户端纯函数回归：执行关系标签、编号展开、描述小节/列表解析、记忆标题/预览/折叠判断、批量可选状态；`node tests/client.test.mjs` 可复跑 |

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

### 需求

- 状态：`draft` → `confirmed` → `active` → `done`；旁路 `on_hold` / `cancelled`；归档独立。
- 只有 `confirmed` / `active` 可关联或新建任务；草案不可关联任务。
- `complete` 要求需求下所有任务为已完成或已取消；完成后写入候选总结记忆，并对已完成任务触发安全清理（开启 `autoCleanup` 时先清理再生成总结，以便把未清理项写入遗留项）。
- **收口总结模板**：候选记忆正文固定三部分：
  1. **一、目标达成情况**：需求目标（标题 + 描述）、任务总数/完成/取消、每个完成任务的标题与 `result.summary`、已取消任务列表、验收标准；
  2. **二、关键决策**：从事件日志中取已完成任务引用/产出的（`cited` / `produced`）项目记忆，写明角色与内容摘要；
  3. **三、遗留项**：已完成任务的 `result.risks` / `result.nextSteps`、取消任务、未清理 worktree、待确认候选记忆（排除旧总结候选自身）、关闭自动清理时的提示、清理 warnings；没有则写「无已知遗留项」。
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

- `GET /state`：返回 `{ ok, version: '0.6.0', workspaces: [{id,title,path,mode}] }`（仅已纳入；另带 `allWorkspaces`）；`GET /state?workspaceId=...` 返回完整状态（工作区、需求/任务/记忆/事件后 800 条、`state.routing`、归一化后的需求 `acceptanceOrder`、会话方向/会话摘要、Agent 状态、收件箱、设置、`storage`、服务器时间；另带 `allWorkspaces`）。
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
- 任务共享笔记（TN）：`task.add_note`；Agent 需为该任务执行者或协作者；用户可直接以“用户”身份补充。提交任务时沿用 `finalizeTaskMemory` 生成正式 TM；交接包 `buildHandoff` 会带上最近共享笔记和已有 TM，会话记忆简报也会带上关联任务的 TM/共享笔记。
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

- `node tests/acceptance.test.mjs`：56/56；`node tests/v4.test.mjs`：58/58（Hub 派发会话台账断言已更新）；`node tests/archive.test.mjs`：27/27；`node tests/v05.test.mjs`：31/31；`node tests/v06.test.mjs`：26/26；`node tests/client.test.mjs`：24/24；全部在隔离 `DSH_HOME` 或纯函数环境中运行。
- `tests/v05.test.mjs` 覆盖批量归档/恢复的原子校验、幂等与标记清理；Fork 人工确认与之后不同步；Hub 派发会话台账与窄 B 跳过；提交自动摘要、手动复用、空会话拒绝；工具 schema、可读性说明和系统提示。
- `tests/client.test.mjs` 通过 `vm` 加载 `client.js` 的插件工厂，访问纯函数测试钩子；覆盖执行关系标签、对象清单解析与去重、小节/编号列表解析与边界、会话记忆标题/预览/折叠判断、批量可选状态。这个测试钩子只是内部纯函数导出，DSH 加载器会忽略它。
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
- `tests/client.test.mjs`：24/24 通过。新增覆盖摘要小节和编号列表解析、旧摘要按关联任务推导标题、手动记忆按首句推导、保存标题优先、预览跳过小标题和旧摘要的泛化开头、长内容和多小节触发折叠；并用轻量 React 替身实际调用 `SessionMemoryCard`，验证折叠态只出现标题/预览/展开按钮，点击后出现结构化正文和收起按钮。
- `tests/v05.test.mjs`：31/31 通过。v0.6 后，任务提交摘要和手动会话摘要是不同范围；该测试改为验证手动摘要会创建独立的会话摘要并在再次手动生成时复用，仍验证空会话报错和摘要私有性。其余回归：`tests/acceptance.test.mjs` 56/56、`tests/v4.test.mjs` 58/58、`tests/archive.test.mjs` 27/27。
- **真实库核对**：重载插件后提交 T-19、T-20，真实库为当前会话新生成 SM-05（949 字，关联 T-19）和 SM-06（836 字，关联 T-20），两条都保存了“任务摘要：…”标题、按“本轮概要 / 关键点 / 下一步”编号，且不包含旧任务或旧笔记；旧 SM-03（1911 字）、SM-04（2069 字）仍没有存储标题，内容与长度保持不变。该核对只读查询 SQLite，没有改写旧记录。
- **边界**：摘要仍是确定性整理而非模型改写；自动摘要最多选两条笔记，手动摘要最多选三条，篇幅有上限，重要细节可能仍需看任务结果或私有笔记原文。旧自动摘要的长内容不会被改写，只是默认折叠并通过推导标题显示；没有一键自动归档旧摘要。提议弹窗中的修改不会回写私有记忆，也不会自动确认候选。`SessionMemoryCard` 的组件替身测试能验证折叠/展开渲染，但完整浏览器级 E2E 尚未建立；运行中的 DSH 窗口当时停在另一个工作区的会话上，未在实机逐项点击新卡片与提议弹窗，因此本轮实机侧只完成了真实库摘要结果核对与代码检查。
