# 工作区任务中心 · 实现说明

## 1. 定位

本插件是本地 DSH bundle：Host 端提供工作区级任务中心的数据、状态机、派发与清理、Agent 工具和 UI 的 HTTP 接口；Client 端通过 DSH 已有扩展槽位加入界面，不替换宿主界面。

- 包名：`@local/dsh-workspace-hub`（bundle，`cordis.patch.yml` 同时启用 `@deepseek-ai/dsh-experimental-worktree` 行）
- Host 入口：`host/index.js`（`inject = tools, webServer, workspaceRegistry, sessionController, agents, systemPrompt`）
- Client 入口：`client.js`（`window.__ModuleLoader__.load`，只 `require('react')`）
- 协议：`GET /workspace-hub-6b1e/state[?workspaceId=...]`；`POST /workspace-hub-6b1e/action`、`POST /workspace-hub-6b1e/search`（POST 必须带 `x-workspace-hub: 1` 且为同源请求；路由默认复用 DSH 认证）

## 2. Host 文件

| 文件 | 职责 |
|---|---|
| `host/constants.js` | 路由、任务类型与默认节点模板、状态标签、错误类型 |
| `host/store.js` | `%DSH_HOME%\workspace-hub` 下的 JSON 存储：工作区状态文件、设置、事件上限、ID 生成、原子写 |
| `host/service.js` | `HubService` 读侧与调度：工作区解析、串行写锁、`getFullState`、看板筛选、事件过滤、历史检索、通知队列 |
| `host/actions-shared.js` | 节点推进、记忆生成/引用、交接包、Agent 会话工具、worktree 绑定/清理/恢复、任务清理 |
| `host/actions-requirements.js` | 模块与需求 CRUD 及需求状态机、收口检查、总结候选记忆 |
| `host/actions-tasks.js` | 任务 CRUD、认领/指派/独立会话/子代理/并入、节点、提交/验收/退回、重开/取消/失败/重试、归档、清理、检查项 |
| `host/actions-memory.js` | 记忆的记住/提议/确认/编辑/替代/归档/恢复与设置更新 |
| `host/http.js` | 上述 HTTP 路由，接收 UI 请求并负责统一错误响应 |
| `host/tools.js` | Agent 工具：`hub_board`、`hub_requirement`、`hub_task`、`hub_memory`、`hub_module`、`hub_timeline`、`hub_history` |
| `host/index.js` | 插件组合：安装各动作、路由、工具和系统提示补充 |

### 工作区解析

1. `workspaceRegistry.resolveBySession(agent.id)`；
2. 子代理/子会话通过 `parentId` 或父会话 `parentSession` 归属；
3. 会话 `cwd` 匹配唯一主目录/路径；
4. 多个工作区共享同一目录时抛出 `workspace/ambiguous`，不会擅自选择第一个；
5. 无法确定时提示从工作区会话调用或在任务中心界面操作。

### 数据模型（每个工作区一个文件）

```
{ version, workspaceId, createdAt, updatedAt, revision, counters,
  modules[], requirements[], tasks[], memories[], taskMemories[], events[] }
```

- 计数器生成 `R-xx / T-xx / W-xx / TM-xx / M-xx / E-xxxx`；不重用编号。
- 事件只追加，保留最近 3000 条；`events` 同时驱动时间线、任务/需求/记忆的活动记录与收口检查。
- 写入流程：按工作区加锁 → 读取状态 → 执行动作 → 保存状态（原子 rename）→ 刷新待发通知。失败时抛出 `HubError`，不落半截状态。

## 3. 生命周期与规则

### 任务

- 状态：`unclaimed` / `assigned` / `in_progress` / `blocked` / `review` / `done` / `failed` / `cancelled`；归档为 `archivedAt` 独立标记。
- 节点：按类型带默认节点；`claim`（认领）与 `accept`（验收）始终固定，中间节点允许推进；提交后等待验收，退回修改保留上次结果与提交记录（`submissions[]`）。
- 可派发方式：指派给已有会话；派给子代理；新建独立会话（可选 worktree）；并入已有任务的活跃会话（宿主可为 assigned / in_progress / blocked / review）。并入任务有独立生命周期和结果；宿主验收前必须完成/转出/取消所有未完成并入任务。
- 允许一个会话承担多个任务；不自动接取，不自动负载均衡。
- 重开：已完成任务重新打开回到 `in_progress` 并尝试恢复归档会话与缺失 worktree；取消/失败任务重新打开回到待认领并保留 worktree 绑定；所属需求若已 `done` 会自动恢复为 `active`，若已取消/归档会要求先处理需求。
- 失败任务可重试或直接重新派发（`assign`）。

### 需求

- 状态：`draft` → `confirmed` → `active` → `done`；旁路 `on_hold` / `cancelled`；归档独立。
- 只有 `confirmed` / `active` 可关联或新建任务；草案不可关联任务。
- `complete` 要求需求下所有任务为已完成或已取消；完成后写入候选总结记忆，并对已完成任务触发安全清理。
- 自动激活：已确认需求下的首个任务进入执行/进行中时自动切到 `active`。
- 取消需求前必须处理掉未完成任务；取消时把该需求/任务产生的候选记忆标为待复核（仅候选记忆，不修改生效中记忆）。

### 记忆

- 项目记忆：`candidate`（候选等待确认）→ `active`（生效，可被派发引用）→ `superseded`（已替代）/ `archived`（已归档）；`remember` 直接 active，`propose` 产生 candidate。不自动删除。
- 任务记忆：每个任务一份，随任务提交自动生成/更新，可在任务详情与记忆清单/图谱查看。
- 派发/创建任务时按范围与相关度引用生效中的项目记忆；提交结果可带一组 `memory_candidates`（JSON），重复提交时相同来源+标题+内容的候选不会重复生成；需求收口总结候选同样去重。
- 需求/任务来源取消时的「待复核」仅作用于候选项。

### 清理（默认开启，可在设置关闭）

触发：任务验收通过、需求关闭（完成/取消）。自动清理只处理：

1. **Worktree**：只有当共享同一路径的其他任务都已关闭，工作区干净，且分支未超前基线（或已合并到基线分支）时移除 checkout，保留分支/提交；共享任务的所有副本同步清理标记。保留项会在任务清理结果/收件箱里提示。
2. **任务专属会话**：必须是任务中心为该会话创建的（通过该会话承担过的任一任务判断 `createdByHub`），当前没有其他未关闭任务，且没有保留中的 worktree，才归档（不删除消息）。用户自己的会话不自动归档。

取消/失败不触发自动清理，但允许显式 `task.cleanup` 手动清理安全项。重开任务时，即使副本缺少 `cleanedAt` 但目录已缺失，也会尝试通过 worktree 服务恢复并同步共享任务副本。

### 独立会话与子代理

- 独立会话：`sessionController.create({ workspaceId })`，尝试用 `sessionTitle.rename` 命名为 `T-xx · 任务标题`（回退 `sessionController.rename`）；可选通过 `worktrees.create` 创建 worktree；通过 `agent.followup` 发送交接包后进入 `assigned`，执行者认领后转 `in_progress`。
- 子代理：`subagents.startActivation({provider:'spawn', ...})`，启动即视为接取，直接进入 `in_progress`；父会话为调用会话或 `parent_session`。
- 通知：所有通知在状态保存后 flush；来源为 `{ kind: 'workspace-hub' }`（若为任务结果卡片则附 `hub.cards` 元数据）。通知失败转为 warnings，不回滚已完成的状态变更。去重目标：同名发起会话与需求发起会话只发一次。
- 会话不可达/不存在时通知失败不影响任务状态；结果与记忆照常保留。

## 4. Agent 工具

| 工具 | 用途 |
|---|---|
| `hub_board` | 看板视图：`summary` / `tasks` / `requirements` / `memories` / `modules` / `events` / `task` / `requirement` / `memory`，支持状态、类型、模块、需求、级别、limit 过滤 |
| `hub_requirement` | 需求动作：create / update / confirm / start / complete / hold / resume / cancel / reopen / archive / restore |
| `hub_task` | 任务动作：create / update / claim / assign / dispatch_session / dispatch_subagent / attach / release / block / unblock / update_node / submit / accept / return / reopen / cancel / fail / retry / archive / restore / cleanup / checklist_add / checklist_toggle / checklist_remove |
| `hub_memory` | remember / propose / confirm / edit / supersede / archive / restore / search |
| `hub_module` | list / create / update / archive / restore |
| `hub_timeline` | 读取事件时间线（级别、类型、模块、任务/需求/记忆过滤） |
| `hub_history` | 会话检索（关键词、limit、模块、时间范围、是否含归档会话、搜索字段） |

工具层 `compactPayload` 保留显式传入的空字符串，使文档中的“空字符串清空/解除关联”生效。

## 5. HTTP 接口

- `GET /state`：返回 `{ ok, version, workspaces: [{id,title,path}] }`；`GET /state?workspaceId=...` 返回完整状态（工作区、需求/任务/记忆/事件后 800 条、会话摘要、Agent 状态、收件箱、设置、服务器时间）。
- `POST /action`：`{ workspaceId, action, payload }`；需要请求头 `x-workspace-hub: 1`；返回完整状态加 `result`；动作名以 `module.`、`requirement.`、`task.`、`memory.`、`settings.` 开头，对应 Host 方法。
- `POST /search`：`{ workspaceId, query, limit?, fields?, module_id?, time_range?, from?, to?, include_archived? }`；需要请求头 `x-workspace-hub: 1`；`time_range` 为 `24h / 7d / 30d`（或 `all`），`include_archived` 默认包含归档会话（传 `false` 排除），`fields` 限 `title / prompt / response / thinking / tool-call / tool-result`。返回命中条目（标题、cwd、时间、归档标记、`relations`：关联任务/需求/模块/记忆、匹配片段与高亮、`hasMore`、`complete`）。
- 请求体上限 2 MB；错误统一返回 `{ok:false,error}` 与 4xx/5xx。UI 的 POST 均带自定义头；认证/同源由 DSH 路由层承担。

## 6. Client 结构

- 顶层 `CSS`（DSH 主题 token，浅/深色自动跟随）；样式通过 `ctx.effect` 注入与清理，不替换 DSH 根界面。
- `sidebar.panellist`：`id=workspace-hub` 的「任务中心」入口；`HubIcon` 订阅模块级 `hubBadge` 计数并显示待处理徽标；`apply` 启动 6 秒轮询汇总所有工作区收件箱数量，作为侧栏徽标。
- `main` key `workspace-hub`：`HubPage` 全局面板（任务/需求/记忆/历史四页签、收件箱弹层、设置、新建/编辑弹窗、3 秒状态轮询；页面隐藏时暂停）。
- `sidebar.right.pane.tab` key `workspace-hub-tasks`：`SessionTasksTab` 会话右侧任务页签；引导卡由 `sidebarRightTabs.register` 注册；接收 `sessionId`，解析工作区并轮询状态。显示本会话发起/负责的任务、可认领池、当前需求、并入任务；待验收卡片可查看结果、验收并归集、退回修改。流程内「＋ 新建任务」会把当前会话作为来源传给全局面板（新建的任务/需求记录 `sourceSessionId`）。
- `conversation.chat.user.before`（chain，`select=taskResultSelector`）：当 `workspace-hub` 通知消息的 `source.hub.cards` 含 `task-result` 时，在消息气泡上方渲染「任务结果」卡片（任务编号、状态、标题、摘要、可展开的改动/测试/风险/下一步，按钮：查看结果 / 验收并归集 / 在任务中心查看）。验收调用 `POST /action` 的 `task.accept`，成功后本地状态改为已完成。
- `conversation.input.dock`（id `workspace-hub-req`，order 15）：`SessionRequirementDock` 在输入框上方显示当前会话关联需求的上下文条（需求编号、标题、任务数与任务状态摘要），点击通过 `sidebarRight.openTabIn(sessionId, 'workspace-hub-tasks')` 打开右侧任务面板；无法打开右栏时回退到任务中心页。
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

## 7. 当前已知边界

- 第一版不提供自动接取/邀请空闲会话、任务删除、自定义类型；验收/归档/完成需求属于人工或发起会话收口动作。
- 需求/任务/记忆的「删除」均未提供；归档/替代保留恢复能力。
- 非 git 工作区不能真实创建 worktree（会 warnings 并回退为工作区目录执行）；worktree 相关逻辑通过临时 git 仓库测试。
- 深色主题跟随 DSH token，但最近一次实际视觉走查主要覆盖浅色主题。
- 历史搜索依赖 DSH 索引覆盖；索引未完整时以 `complete:false` 提示。
- 右侧「任务」页签的“本会话发起”依赖任务/需求的 `sourceSessionId`；从全局面板直接新建且未经右侧面板进入时不归属某个会话。
- `%DSH_HOME%\workspace-hub` 是插件自己的数据域，不写进被管理的代码仓库；插件卸载不会自动删除这些数据文件。
