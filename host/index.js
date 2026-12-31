import { HubService } from './service.js';
import { installSharedActions } from './actions-shared.js';
import { installRequirementActions } from './actions-requirements.js';
import { installTaskActions } from './actions-tasks.js';
import { installMemoryActions } from './actions-memory.js';
import { installSessionActions } from './actions-sessions.js';
import { installHttpRoute } from './http.js';
import { registerTools } from './tools.js';
import { installSessionBridge } from './session-bridge.js';

installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);
installSessionActions(HubService);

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
          '归档：需求归档要求需求已完成或已取消；已完成需求的未归档任务必须全部验收通过，已取消需求的未归档任务必须全部处理完。归档需求会连同其下未归档任务一起归档；恢复需求只恢复随需求自动归档的任务，单独归档的任务保持归档。',
          '说明文字：任务与需求的标题、目标/描述、验收标准要写给没看过前文的人看，讲清为什么做、要解决什么、做完是什么样；不要只堆编号、版本号或内部简称。多要点描述请用小节标题（如“任务目标”“背景描述”“功能描述”）和 1. 2. 3. 编号列表，每个要点单独一行；引用编号时必须带上对象标题或一句解释；提交结果摘要也要说明对用户的可见变化。',
          '记忆：用户说「记住…」可用 hub_memory action=remember 写项目记忆；任务产出可沉淀的约定/决策用 hub_memory action=propose。会话私有笔记用 hub_session action=note；共享到关联任务用 hub_session action=share（只有执行者/协作者可写任务笔记，协作者不能改状态或提交结果）；把私有笔记提议为项目候选用 hub_session action=propose。项目记忆候选必须由用户确认后才生效，不要擅自替用户确认；候选不得当作事实。其他会话的私有记忆不可见。',
          '会话私有记忆写法：每条都要有能看懂的短标题，正文按短小节和 1. 2. 3. 编号列出重点，不要把许多事实挤成一段；发现按“结论 / 依据 / 影响”，决策按“决定 / 原因 / 影响”，待办按“要做 / 条件 / 下一步”，存疑按“问题 / 已知 / 待确认”。摘要使用“本轮概要 / 关键点 / 下一步”，只保留当前任务或最近工作的重点，不要把全部旧任务和旧笔记都塞进来。提议为项目记忆前先让用户看到可修改的标题和精炼内容，仍是候选。',
          '验收指引属于任务中心数据，不进插件仓库：任务用 acceptance_steps / acceptance_note，需求用 acceptance_guide / acceptance_order；提交后验收步骤锁定，退回或重开清空已确认勾选，待验收时用 toggle_acceptance_step 勾选。',
        ].join('\n'),
      }),
    'workspace-hub: prompt guidance',
  );
}
