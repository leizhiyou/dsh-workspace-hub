import { createHash, randomUUID } from 'node:crypto';
import { HubError, nowIso } from './constants.js';
import { reviewCoordinatorHistory } from './review-reservations.js';

export const WORKSPACE_REVIEW_MODE = 'workspace';
export const WORKSPACE_REVIEW_LIMIT = 2;
const MAX_SCOPES = 96;
const hex = /^[a-f0-9]{64}$/u;
const types = new Set(['feature', 'bug']);
const anchorKeys = ['workspaceId', 'environmentId', 'workspaceRoot', 'workspaceIdentity', 'repositoryRoot', 'repositoryIdentity', 'gitIdentity'];
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const error = (code, message, status = 409) => new HubError(message, `delegated-review/${code}`, status);

const DEFAULTS = Object.freeze([
  Object.freeze({ evidence: 'summary', expect: '提交摘要逐项对应约定的交付、实际业务影响和不变边界。独立评审以固定代码差异为准；漏交或超出授权范围不得通过。' }),
  Object.freeze({ evidence: 'tests', expect: '同一个固定整合稿有可核对的正常和异常或边界场景：验证方式、预期与实际结果。多成员或跨链路功能还须核对整合后的联动。' }),
]);

export const workspaceReviewDefaults = () => DEFAULTS.map((row) => ({ ...row }));
export const isWorkspaceReviewPolicy = (policy) => policy?.configuration === WORKSPACE_REVIEW_MODE;
export const workspaceReviewProjectId = (workspaceId, repository) => digest([workspaceId, repository]);
export const sameWorkspaceReviewAnchor = (expected, actual) => Boolean(expected && actual && anchorKeys.every((key) =>
  typeof expected[key] === 'string' && expected[key].length > 0 && expected[key] === actual[key]));

function validGrant(grant) {
  return Boolean(grant && hex.test(grant.id) && hex.test(grant.confirmationToken) && hex.test(grant.projectId)
    && typeof grant.repository === 'string' && grant.repository.length > 0
    && typeof grant.project === 'string' && grant.project.length > 0
    && typeof grant.business === 'string' && grant.business.length > 0
    && typeof grant.chain?.id === 'string' && Array.isArray(grant.chain.paths) && grant.chain.paths.length > 0
    && Array.isArray(grant.manualPaths) && Array.isArray(grant.manualExceptions)
    && Array.isArray(grant.operations) && grant.operations.length > 0
    && Array.isArray(grant.taskTypes) && grant.taskTypes.length > 0 && grant.taskTypes.every((type) => types.has(type))
    && sameWorkspaceReviewAnchor(grant.anchor, grant.anchor));
}

export function validWorkspaceReviewPolicy(row, workspaceId) {
  return isWorkspaceReviewPolicy(row) && Array.isArray(row.grants) && row.grants.length <= MAX_SCOPES
    && (row.enabled !== true || row.grants.length > 0)
    && new Set(row.grants.map((entry) => entry?.id)).size === row.grants.length
    && row.grants.every((grant) => validGrant(grant) && grant.anchor.workspaceId === workspaceId
      && grant.projectId === workspaceReviewProjectId(workspaceId, grant.repository));
}

/** Send business terms and opaque bindings to the Owner, not Git or filesystem anchors. */
export function workspaceReviewChoices(discovered) {
  return discovered.map(({ id, project, business, repository, chain, operations, taskTypes, manualPaths, manualExceptions, confirmationToken }) => ({
    id, label: `${project} · ${business}`, project, business, operations: [...operations], taskTypes: [...taskTypes],
    location: repository, chainId: chain.id, coverage: [...chain.paths], manualPaths: [...manualPaths], manualExceptions: [...manualExceptions], confirmationToken,
  }));
}

export function workspaceReviewPolicyView(row) {
  const managed = isWorkspaceReviewPolicy(row);
  return { version: row?.version ?? 0, enabled: row?.enabled === true,
    configuration: row && !managed ? 'legacy' : WORKSPACE_REVIEW_MODE,
    selectedIds: managed ? row.grants.map(({ id }) => id) : [], hardRules: structuredClone(row?.hardRules || []),
    approvedScopes: managed ? workspaceReviewChoices(row.grants) : [],
    updatedAt: row?.updatedAt ?? null };
}

/** This function only builds a policy. Its caller must authenticate and persist it under the workspace lock. */
export function buildWorkspaceReviewPolicy({ workspaceId, policyId, previous, input, discovered, makeRules }) {
  if (input?.confirm !== true || typeof input.enabled !== 'boolean') {
    throw error('confirm-required', '请明确核对并确认开发委托授权。', 400);
  }
  const version = previous?.version ?? 0;
  if (input.expected_version !== version || !Number.isSafeInteger(version + 1)) {
    throw error('stale-policy', '开发委托规则已变化，请重读并核对。');
  }
  const row = { id: policyId, configuration: WORKSPACE_REVIEW_MODE, version: version + 1, generation: randomUUID(),
    enabled: input.enabled, scopes: [], types: [], reviewerSessionIds: [], hardRules: [], developmentScopes: [], grants: [], updatedAt: nowIso() };
  if (input.enabled) {
    const seen = input.selected_scopes;
    const available = new Map(discovered.map((entry) => [entry.id, entry]));
    const stale = () => error('stale-workspace-scope', '业务范围已变化、缺少声明或未核对，请重新查看授权范围。');
    if (!Array.isArray(seen) || !seen.length || seen.length > MAX_SCOPES || available.size !== discovered.length
      || seen.some((entry) => !entry || typeof entry.id !== 'string' || typeof entry.token !== 'string')
      || new Set(seen.map((entry) => entry?.id)).size !== seen.length) throw stale();
    const previousGrants = new Map((isWorkspaceReviewPolicy(previous) ? previous.grants : []).map((entry) => [entry.id, entry]));
    row.grants = seen.map(({ id, token, previous_token } = {}) => {
      const entry = available.get(id);
      if (!entry || typeof token !== 'string' || token !== entry.confirmationToken) throw stale();
      const old = previousGrants.get(id);
      if (old && old.confirmationToken !== token && previous_token !== old.confirmationToken) {
        throw error('development-scope-reconfirmation-required', '此业务声明与已授权范围不同。请明确核对并确认新范围，不能随必过项一起更新。');
      }
      return { ...structuredClone(entry), projectId: workspaceReviewProjectId(workspaceId, entry.repository) };
    }).sort((a, b) => a.id.localeCompare(b.id, 'en'));
    if (!validWorkspaceReviewPolicy(row, workspaceId)) throw stale();
    row.types = [...new Set(row.grants.flatMap((entry) => entry.taskTypes))].sort();
    row.hardRules = makeRules(input.hard_rules);
  } else if (isWorkspaceReviewPolicy(previous)) {
    // Inactive rules may be displayed as drafts. Nothing is re-enabled without fresh confirmation.
    row.grants = structuredClone(previous.grants);
    row.hardRules = structuredClone(previous.hardRules);
  }
  const signature = (entry) => entry.enabled ? JSON.stringify([entry.grants, entry.hardRules]) : 'disabled';
  return isWorkspaceReviewPolicy(previous) && signature(previous) === signature(row) ? { row: previous, unchanged: true } : { row };
}

export function workspaceProjectForReview(policy, projectId) {
  if (!isWorkspaceReviewPolicy(policy) || !hex.test(projectId)) return null;
  const grants = policy.grants.filter((entry) => entry.projectId === projectId);
  const first = grants[0];
  if (!first || !grants.every((entry) => entry.repository === first.repository && sameWorkspaceReviewAnchor(entry.anchor, first.anchor))) return null;
  return { id: projectId, repository: first.repository, label: first.project, anchor: first.anchor,
    manualPaths: [...new Set(grants.flatMap((entry) => entry.manualPaths))],
    manualExceptions: [...new Set(grants.flatMap((entry) => entry.manualExceptions))],
    chains: grants.map(({ chain, taskTypes, operations }) => ({ ...chain, taskTypes, operations })) };
}

export function workspaceReviewProjects(policy) {
  if (!isWorkspaceReviewPolicy(policy) || !policy.enabled) return [];
  return [...new Set(policy.grants.map(({ projectId }) => projectId))].map((id) => workspaceProjectForReview(policy, id))
    .filter(Boolean).map(({ id, label, repository, chains, manualExceptions }) => ({ id, label, location: repository, manualExceptions,
      chains: chains.map(({ id, title, taskTypes, operations }) => ({ id, title, taskTypes: [...taskTypes], operations: [...operations] })) }));
}

/** A requirement is an accountability relation, not an Owner configuration choice. Standalone units use their creator. */
export function workspaceReviewSubject(state, task) {
  if (!task) return null;
  if (!task.requirementId) return typeof task.sourceSessionId === 'string' && task.sourceSessionId
    ? digest(['standalone', task.sourceSessionId, task.moduleId || null]) : null;
  const req = state.requirements?.find(({ id }) => id === task.requirementId);
  if (!req || req.archivedAt || !['confirmed', 'active'].includes(req.status) || !reviewCoordinatorHistory(req)) return null;
  const coordinator = req.coordinatorSessionId || req.sourceSessionId;
  return coordinator ? digest([req.id, coordinator, req.title, req.description, req.acceptance, req.moduleId || null]) : null;
}
