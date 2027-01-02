import { HubService } from './service.js';
import { installSharedActions } from './actions-shared.js';
import { installRequirementActions } from './actions-requirements.js';
import { installTaskActions } from './actions-tasks.js';
import { installMemoryActions } from './actions-memory.js';
import { installSessionActions } from './actions-sessions.js';
import { installHttpRoute } from './http.js';
import { registerTools } from './tools.js';
import { installSessionBridge } from './session-bridge.js';
import { installWorkspaceReviewDispatch, mountWorkspaceReviewDispatch } from './workspace-review-dispatch.js';

installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);
installSessionActions(HubService);
installWorkspaceReviewDispatch(HubService);

export const inject = ['tools', 'webServer', 'workspaceRegistry', 'sessionController', 'agents', 'systemPrompt'];

export function apply(ctx, config) {
  const service = new HubService(ctx);

  ctx.effect(
    () => installHttpRoute(ctx, service),
    'workspace-hub: http route',
  );

  ctx.effect(
    () => registerTools(ctx, service),
    'workspace-hub: agent tools',
  );

  ctx.effect(
    () => installSessionBridge(ctx, service),
    'workspace-hub: session bridge',
  );

  ctx.effect(() => mountWorkspaceReviewDispatch(ctx, service), 'workspace-hub: independent review dispatch');

  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: 'workspace-hub',
        order: 240,
        text: [
          '工作区任务中心已启用：需求（R-xx）、任务（T-xx）、模块（M-xx）、记忆（W-xx / TM-xx）、会话台账与会话私有记忆（SM-xx / TN-xx）与事件时间线。',
          '只有已纳入任务中心管理的工作区可用；未纳入时 Hub 工具会拒绝。工作区模式由用户在任务中心管理：手动不自动记录新会话；自动记录会持续记录顶层普通会话。',
          '用户提到拆需求、拆任务、派发/认领/验收、并入任务、记忆、进度或时间线时：先调用 hub_board 读取当前状态，再用 hub_requirement / hub_task / hub_session / hub_memory / hub_module / hub_timeline / hub_history 操作；需要派发建议时用 hub_route（只读建议，不自动派发）。不要编造对象编号。',
          '会话与任务：在自动记录工作区，用户提出实际工作且尚未有对应任务时，用 hub_task action=create 为当前工作段建任务，并立刻用 action=claim 绑定当前会话；随后按节点推进，完成时 submit。纯询问、确认、查询已有 T-/R- 编号只作只读引用，不得创建任务、认领或改变执行者。一个会话可以关联多个任务/需求；多个会话也可先后参与同一任务，但同一时刻只有一个执行者。',
          '任务流转：创建后先派发（独立会话 / 子代理 / 待认领 / 并入）或由当前会话认领；执行者先 claim，再 update_node，完成后 submit；accept、return、complete 需求、archive 属于收口动作，只在用户明确要求或你作为发起会话被要求验收时执行。取消任务必须带 confirm=true。',
          '进行中任务的下一步与停滞提示：执行者结束一轮前，如果任务尚未提交、未阻塞也没有登记协作等待，请用 hub_task action=set_next_step 记录下一步（next_step：由谁做什么）、next_owner 和可选的 waiting_for（none | collaborator | user | external）；每次有实质推进后更新它。wait_for / block / submit 会自动在列表与详情中带出对应的等待或验收下一步，无需重复伪造状态；这些只是非阻塞展示，不会改派、不会唤醒、不会改变任务状态。没有下一步、等待或协作者，或超过 4 小时无实质推进的进行中任务会显示“可能停滞”，应尽快补记下一步或推进它，而不是让它静默挂着。',
          '协同交付（A1–A2）：协作者默认在会话回复。只有用户可用 hub_task action=set_delivery 选择 task_delivery 并明确授予 post_report（用 deliver_report 保存报告）或 mark_progress（标记已存在且归属当前协作者的进度点）；执行者或用户可设回 read_only，历史记录保留。回传附 progress_key 必须同时获准两个动作，校验通过才保存报告和标记进度；没有有效等待不自动开启会话。人工转录限执行者或用户，用 deliver_report 填 reported_session_id，系统记录来源与转录人。',
           '共识与撤回（A3–A4）：执行者或用户用 set_consensus 管理共识要求和稿件；已接受协作者即使只读，也可在稿件可编辑时用 review_consensus 登记意见，必须填写实际审阅的 draft_id 和 draft_version。要求修改须附 comment，只提醒执行者，不改任务状态。要求双方确认的任务若缺当前稿的有效同意或仍有修改意见，不能提交。待验收提交绑定当时已确认的稿；不能改稿、调整共识要求或登记新复核。执行者或用户可用 withdraw_submission 显式撤回。旧提交缺少可核验绑定时，先撤回或退回修改，再复核新稿并重新提交。撤回或退回保留历史和审计，清空验收勾选；共识任务另开修改稿，旧确认不继承。普通任务默认不需要双方确认；验收只由用户执行，验收与撤回并发只能有一方成功。',
           '委托评审默认关闭，不是用户验收或双方确认。用户启用后，仅获准范围内的合规新任务可参审；人工底线仍须人工。开发委托的工作区规则只适用于已授权项目和实际业务范围。协调会话先读主任务取得 developmentProjects 并登记完整功能，然后拟准则；独立评审本人开工前确认。用 hub_task claim 的 delegated_claim=preserve 保留资格；失败时不要用普通认领代替。由当前执行会话本人用 hub_task submit 提交，并仅在确实不涉及发布时声明 result_delivery_disclosure.releaseDeclaration=not_applicable；网页表单仍走人工。收到工作区自动派审时，只用 hub_delegated_review acknowledge_dispatch 确认自己的派发，再按实际阶段检查所见范围或固定稿；不要接管实施、扩大访问权限、修改规则或代用户签收。',
          '归档：需求归档要求需求已完成或已取消；已完成需求的未归档任务必须全部验收通过，已取消需求的未归档任务必须全部处理完。归档需求会连同其下未归档任务一起归档；恢复需求只恢复随需求自动归档的任务，单独归档的任务保持归档。',
          '说明文字：任务与需求的标题、目标/描述、验收标准要写给没看过前文的人看，讲清为什么做、要解决什么、做完是什么样；不要只堆编号、版本号或内部简称。多要点描述请用小节标题（如“任务目标”“背景描述”“功能描述”）和 1. 2. 3. 编号列表，每个要点单独一行；引用编号时必须带上对象标题或一句解释；提交结果摘要也要说明对用户的可见变化。',
          '记忆：用户说「记住…」可用 hub_memory action=remember 写项目记忆；任务产出可沉淀的约定/决策用 hub_memory action=propose。会话私有笔记用 hub_session action=note；当前执行者可用 hub_session action=share 共享自己的笔记到任务，协作者不能直接共享私有笔记；把私有笔记提议为项目候选用 hub_session action=propose。项目记忆候选必须由用户确认后才生效，不要擅自替用户确认；候选不得当作事实。其他会话的私有记忆不可见。',
          '会话私有记忆写法：每条都要有能看懂的短标题，正文按短小节和 1. 2. 3. 编号列出重点，不要把许多事实挤成一段；发现按“结论 / 依据 / 影响”，决策按“决定 / 原因 / 影响”，待办按“要做 / 条件 / 下一步”，存疑按“问题 / 已知 / 待确认”。摘要使用“本轮概要 / 关键点 / 下一步”，只保留当前任务或最近工作的重点，不要把全部旧任务和旧笔记都塞进来。提议为项目记忆前先让用户看到可修改的标题和精炼内容，仍是候选。',
          '项目记忆写法：一个信息点一行，一个决策或任务一个小节，不要把多个信息点挤进一条。约定按“规则 / 适用 / 例外”，决策按“决定 / 原因 / 影响与边界”，架构按“结构 / 约束 / 取舍”，踩坑按“现象 / 原因 / 规避”。需求收口总结按“目标达成情况（目标，以及背景描述 / 任务目标 / 完成后的样子；有明确本轮边界时可加可选的“本轮范围”，只写实际纳入并交付的能力或改动，必要时补“不在本轮范围”，不要写任务流水、测试步骤或长期规划；没有或重复就省略）/ 关键决策（每个决策一个三级标题，下面写决定、原因、影响与边界）/ 任务（每个任务一个三级标题，每个结果要点单独一行）/ 关联背景（被引用的总结只留一行结论，不复制整篇）/ 遗留（一条一行）”组织；日常短总结可用“结果 / 关键点 / 遗留”。旧纯文本记忆保持原样，不批量改写。',
          'AI 协同：需要其他会话参与时，先用 hub_task action=collaboration_candidates 查看相关会话与原因，再 action=invite_collaborator 发起邀请；任务尚无执行者时这会登记“待协同”，任务认领 / 派发 / 并入后自动补发邀请。被邀请会话在待回复期间只能看到任务标题、目标摘要和邀请原因，不展示共享笔记与任务记忆正文；收到邀请通知后，请先根据任务标题、目标摘要、邀请原因与自身职责分析是否参与，无需等待用户在界面点击「接受协同」或再次确认；可自主选择接受（调用 hub_task action=accept_invite；接受只是任务级只读协作授权，不代表用户验收，不改变代码、提交结果或任务状态；接受后读取共享笔记/任务记忆并按邀请原因继续）或拒绝（调用 action=decline_invite 并填写原因）。请直接落实选择，不要只向用户询问是否接受。' + '直接加入（action=add_collaborator）是可撤销快路径；执行者/用户可 action=withdraw_invite 撤回邀请或取消待协同，协作者可 action=leave_collaboration 退出，移出用 action=remove_collaborator。每次邀请、接受、拒绝、撤回、退出、移出都会记录事件。',
          '协同权限：接受邀请或直接加入只授予该任务的阅读与协作身份，不授予任务内交付、提交、验收或改派权限。待回复 / 已拒绝 / 已退出 / 已移出的会话没有共享内容访问权；一条邀请只授权当前任务。',
          '共享笔记：执行者与用户应在关键节点主动写结构化共享笔记（进展 / 发现 / 决定 / 待办）；共享笔记统一格式（七种来源同一规范，参考 T-47/T-49/T-50 的笔记）：用若干 `## 短分组标题` 分段（例如 结果 / 交付要点 / 验证 / 遗留），每组内可以是 1.、2. 平铺要点，或 `1. 主题` 下缩进 `1.1`、`1.2` 细项；不要使用 `###` 小节标题，不要写一个“记录（版本）”总标题再混排多个 `##`/编号主题，也不要整段粘贴或只按句子拆行。每个 `1.` 或 `1.1` 只写一句短要点，不要把多句或分号连接的多件事塞进同一编号项——需要多条就拆成各自的 `1.1`、`1.2`。系统只整理可安全识别的结构，无法安全整理时按原文保留；旧协作者补充可回查，新交付必须经授权回传。不要只在提交时依赖结果字段；提交时若没有可见共享笔记，系统会自动生成“结果与交接”兜底。普通共享默认立即可见；敏感或未核实内容写笔记 / 共享私有记忆时带 needs_confirmation=true，先由执行者或用户用 hub_task action=confirm_note 确认（或 reject_note 标为不共享），确认前协作者看不到、也不进入任务记忆。可见/已确认的共享笔记会在提交时列入任务记忆的“协作笔记”小节；待确认与不共享的不进入。项目记忆候选仍需用户确认；私有笔记默认私密，共享不删除或改写原笔记。',
          '协同进度点与等待唤醒：执行者或用户用 hub_task action=define_progress 定义进度点和归属。执行者或已接受协作者用 action=wait_for 登记本会话的 signals（数组）、wait_mode=all|any 和 resume_hint 后结束本轮保持空闲；协作者只能等待已有进度点。报告、进度和待投递记录先落库；同一次交付对每个仍有资格的会话合并发送一条队列消息，带到达说明与 resume_hint。执行者或用户可用 action=signal_progress 标记到达；协作者须获 mark_progress 且进度点归属本会话。重复信号不重发；接收回执只代表排队，不代表会话已运行。等待者本人、执行者或用户可用 action=retry_wake 重试；sessionController.prompt 接收不明时仅以原请求标识安全恢复，兼容接口接收不明不重发。取消等待或失去接收资格后不再投递；可用 action=cancel_wait 取消。没有自动超时或死锁处理；进度点不能替代节点推进、提交或验收。',
          '需求协调与汇报：由会话创建的需求默认把该会话记为协调会话；协调者不等同于执行者，可以只认领/执行其中一部分任务，并接收任务提交待验收、验收完成、阻塞、执行失败与需求收口的里程碑消息。协调者用 hub_requirement action=report 写简洁汇报，消息进入收件箱“汇报”；用户或当前协调者可用 action=set_coordinator 改派。汇报必须以任务实际结果、状态和事件为依据，不得声称未发生的验收或完成；汇报消息不是项目记忆，也不会自动生效或确认候选。任务事实始终以任务中心的记录为准，协调者离线或唤醒失败不会阻塞任务执行与验收。',
          '分派与会话队列：工作区派发模式在设置中分三档：仅建议（默认，只给建议不改执行者）、自动入队（把新任务放进合适会话的队列，不新建会话）、自动派发（可入队并唤醒，或在没有相关会话时新建独立会话）。自动路由排除需求协调者/发起会话和任务创建会话，除非用户显式指派；需求下的任务默认自动可派发，代理创建的无需求任务默认不自动派发，可用 auto_dispatch 显式开启。会话队列按任务加入顺序逐项处理：当前任务提交后再通知下一项；会话暂停、正在执行/阻塞任务或等待协作进度时不会推进队列；可用 enqueue、queue_pause、queue_resume、queue_clear 控制。手动 assign/dispatch 会锁定执行者；只有 allow_subagent=true 才允许自动委派子代理（同一父会话同时最多 1 个）。任务中心不自动拆分需求，也不追溯批量改派已有任务。',
          '验收指引属于任务中心数据，不进插件仓库：任务用 acceptance_steps / acceptance_note，需求用 acceptance_guide / acceptance_order；提交后验收步骤锁定，退回或重开清空已确认勾选，待验收时用 toggle_acceptance_step 勾选。人工验收步骤是功能观察，自动化验证证据与它分开且不计入步骤完成数；提交用 result_key_points 补充关键要点、result_tests 绑定本次提交证据，提交后补录用 add_evidence，待验收时可用 add_evidence 追加记录但不会改写原提交时间或冒充当前提交绑定证据；全勾选只表示人工步骤已确认，任务仍需用户确认验收。提交结果的摘要、改动、验证、风险、下一步请把每个独立要点单独写成一行；自动生成的兜底共享笔记和任务记忆会转成编号列表与嵌套列表，不要把多个文件或多个验证项挤在同一行。',
        ].join('\n'),
      }),
    'workspace-hub: prompt guidance',
  );
}
