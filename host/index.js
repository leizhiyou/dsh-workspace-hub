import { HubService } from './service.js';
import { installSharedActions } from './actions-shared.js';
import { installRequirementActions } from './actions-requirements.js';
import { installTaskActions } from './actions-tasks.js';
import { installMemoryActions } from './actions-memory.js';
import { installHttpRoute } from './http.js';
import { registerTools } from './tools.js';

installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);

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
    () =>
      ctx.systemPrompt.section({
        name: 'workspace-hub',
        order: 240,
        text: [
          '工作区任务中心已启用：需求（R-xx）、任务（T-xx）、模块（M-xx）、记忆（W-xx / TM-xx）与事件时间线。',
          '用户提到拆需求、拆任务、派发/认领/验收、并入任务、记忆、进度或时间线时：先调用 hub_board 读取当前状态，再用 hub_requirement / hub_task / hub_memory / hub_module / hub_timeline / hub_history 操作；需要派发建议时用 hub_route（只读建议，不自动派发）。不要编造对象编号。',
          '任务流转：创建后先派发（独立会话 / 子代理 / 待认领 / 并入）；执行者先 claim，再 update_node，完成后 submit；accept、return、complete 需求、archive 属于收口动作，只在用户明确要求或你作为发起会话被要求验收时执行。取消任务必须带 confirm=true。',
          '验收指引属于任务中心数据，不进插件仓库：任务用 acceptance_steps / acceptance_note，需求用 acceptance_guide / acceptance_order；提交后验收步骤锁定，退回或重开清空已确认勾选，待验收时用 toggle_acceptance_step 勾选。',
          '记忆：用户说「记住…」用 hub_memory action=remember；任务产出可沉淀的约定/决策用 hub_memory action=propose；候选需要用户确认，不要擅自替用户确认。',
        ].join('\n'),
      }),
    'workspace-hub: prompt guidance',
  );
}
