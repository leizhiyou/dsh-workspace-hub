# 工作区任务中心 · 实现说明

## 1. 定位

本插件是本地 DSH bundle：Host 端提供工作区级任务中心的数据、状态机、派发与清理、Agent 工具和 UI 的 HTTP 接口；Client 端通过 DSH 已有扩展槽位加入界面，不替换宿主界面。

- 包名：`@local/dsh-workspace-hub`，版本 `0.3.0`（bundle，`cordis.patch.yml` 同时启用 `@deepseek-ai/dsh-experimental-worktree` 行）
- Host 入口：`host/index.js`（`inject = tools, webServer, workspaceRegistry, sessionController, agents, systemPrompt`；worktree 与 sessionSearch 等能力通过 `ctx.get` 可选获取）
- Client 入口：`client.js`（`window.__ModuleLoader__.load`，只 `require('react')`）
- 协议：`GET /workspace-hub-6b1e/state[?workspaceId=...]`；`POST /workspace-hub-6b1e/action`、`POST /search`、`POST /backup`、`POST /export`（POST 必须带 `x-workspace-hub: 1` 且为同源请求；路由默认复用 DSH 认证）

## 2. Host 文件

| 文件 | 职责 |
|---|---|
| `host/constants.js` | 路由、任务类型与默认节点模板、状态标签、错误类型、`STORE_VERSION = 1` |
| `host/store.js` | `%DSH_HOME%\workspace-hub` 下的存储：SQLite `hub.sqlite`（`node:sqlite`）、`settings.json`、旧 JSON 迁移、在线备份、JSON 导出 |
| `host/service.js` | `HubService` 读侧与调度：工作区解析、串行写锁、`getFullState`（含存储信息、`state.routing` 与归一化的需求验收顺序）、需求任务排序 `requirementTaskOrder`、看板筛选、事件过滤、历史检索、路由建议、通知队列 |
| `host/actions-shared.js` | 节点推进、记忆生成/引用、交接包、Agent 会话工具、worktree 绑定/清理/恢复、`createTaskWorktree`（分支名避让）与 `enterTaskWorktree`（复用既有 worktree）、任务清理 |
| `host/actions-requirements.js` | 模块与需求 CRUD 及需求状态机、收口检查、三栏总结候选记忆、需求级 `acceptanceGuide` / `acceptanceOrder` 校验与保存 |
| `host/actions-tasks.js` | 任务 CRUD、认领/指派/独立会话/子代理/并入、缺陷回归 `reportRegression`、节点、提交/验收/退回、重开/取消/失败/重试、归档、清理、检查项、验收步骤（`setAcceptance` / `toggleAcceptanceStep`）与锁定/清空规则 |
| `host/actions-memory.js` | 记忆的记住/提议/确认/编辑/替代/归档/恢复与设置更新 |
| `host/http.js` | 上述 HTTP 路由，接收 UI 请求并负责统一错误响应 |
| `host/tools.js` | Agent 工具：`hub_board`、`hub_requirement`、`hub_task`、`hub_memory`、`hub_module`、`hub_timeline`、`hub_history`、`hub_route`；`hub_task` / `hub_requirement` 暴露验收指引字段 |
| `host/index.js` | 插件组合：安装各动作、路由、工具和系统提示补充（提示中引导先 `hub_board`，派发建议用 `hub_route`） |
| `tests/acceptance.test.mjs` | 验收指引 Host 回归（临时隔离 `DSH_HOME`，不读写真实数据）；`node tests/acceptance.test.mjs` 可复跑 |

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
- **SQLite schema v2**（`hub_meta.schema_version = '2'`）：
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
- 连接打开时设置 `journal_mode=WAL`、`synchronous=FULL`、`busy_timeout=5000`、`foreign_keys=ON`，并校验 schema 版本（不匹配时拒绝启动，不自动降级/破坏数据）。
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
| `hub_requirement` | 需求动作：create / update / confirm / start / complete / hold / resume / cancel / reopen / archive / restore；字段新增 `acceptance_guide`（整体验收说明，空字符串清空）与 `acceptance_order`（任务 id 数组） |
| `hub_task` | 任务动作：create / update / claim / assign / dispatch_session / dispatch_subagent / attach / release / block / unblock / update_node / submit / accept / return / reopen / cancel / fail / retry / archive / restore / cleanup / checklist_add / checklist_toggle / checklist_remove / report_regression / set_acceptance / toggle_acceptance_step；字段新增 `acceptance_steps`（`{action, expect, note?}` 数组）、`acceptance_note`、`step_id` |
| `hub_memory` | remember / propose / confirm / edit / supersede / archive / restore / search |
| `hub_module` | list / create / update / archive / restore |
| `hub_timeline` | 读取事件时间线（级别、类型、模块、任务/需求/记忆过滤） |
| `hub_history` | 会话检索（关键词、limit、模块、时间范围、是否含归档会话、搜索字段） |
| `hub_route` | 只读路由建议；可传 `task_id`，或草稿 `title/type/priority/size/module_id/requirement_id/tags`；返回 `workspace`、`target`、`suggestions`；不自动派发 |

工具层 `compactPayload` 保留显式传入的空字符串，使文档中的“空字符串清空/解除关联”生效。`report_regression` 的 `task_id` 表示原任务；`set_acceptance` 使用 `task_id` + `acceptance_steps` / `acceptance_note`，`toggle_acceptance_step` 使用 `task_id` + `step_id`。`hub_task`/`hub_requirement` 描述与系统提示同步说明了验收指引字段、动作与锁定规则。

## 5. HTTP 接口

- `GET /state`：返回 `{ ok, version: '0.3.0', workspaces: [{id,title,path}] }`；`GET /state?workspaceId=...` 返回完整状态（工作区、需求/任务/记忆/事件后 800 条、`state.routing`、归一化后的需求 `acceptanceOrder`、会话摘要、Agent 状态、收件箱、设置、`storage`、服务器时间）。
- `POST /action`：`{ workspaceId, action, payload }`；需要请求头 `x-workspace-hub: 1`；返回完整状态加 `result`；动作名以 `module.`、`requirement.`、`task.`、`memory.`、`settings.` 开头，对应 Host 方法（新增 `task.report_regression`、`task.set_acceptance`、`task.toggle_acceptance_step`；`requirement.update` 支持 `acceptance_guide` / `acceptance_order`；`task.create` / `task.update` 支持 `acceptance_steps` / `acceptance_note`）。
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
- `conversation.input.dock`（id `workspace-hub-req`，order 15）：`SessionRequirementDock` 在输入框上方显示当前会话关联需求的上下文条（需求编号、标题、任务数与任务状态摘要），点击通过 `sidebarRight.openTabIn(sessionId, 'workspace-hub-tasks')` 打开右侧任务面板；无法打开右栏时回退到任务中心页。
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
