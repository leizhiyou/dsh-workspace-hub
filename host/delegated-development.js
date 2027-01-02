import { createHash } from 'node:crypto';
import path from 'node:path';
import { HubError } from './constants.js';
import { consensusSubmissionInfo } from './consensus-submission.js';
import { isWorkspaceReviewPolicy, workspaceProjectForReview, workspaceReviewSubject } from './review-workspace-policy.js';

const PREFIX = 'delegated-development:';
const DEV_TYPES = new Set(['feature', 'bug']);
const RISK_STATES = new Set(['bounded', 'unknown', 'manual']);
const CHANGE_TYPES = new Set(['added', 'modified', 'deleted']);
const MEMBER_STATES = new Set(['unclaimed', 'assigned', 'in_progress', 'blocked', 'review', 'done']);
const TERMINAL = new Set(['done', 'cancelled', 'failed']);
const BASE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const HASH = /^[0-9a-f]{64}$/u;
const CHAIN = /^[a-z0-9][a-z0-9_-]{0,47}$/u;
const TASK = /^T-\d{1,14}$/u;
const RESERVED_COMPONENT = /^(?:\.git|con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu;
const MAX_UNITS = 256;
const MAX_MEMBERS = 24;
const MAX_CHAINS = 12;
const MAX_PATHS = 40;
const MAX_FILES = 128;

const positive = (n) => Number.isSafeInteger(n) && n > 0;
const string = (value) => typeof value === 'string' ? value.trim() : '';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const boundary = (code, message, status = 409) => new HubError(message, `delegated-review/${code}`, status);
const invalid = () => boundary('invalid-development-scope', '开发委托范围需包含明确的仓库、链路及互不重叠的路径。', 400);
const invalidUnit = () => boundary('invalid-development-unit', '需明确整功能的成员、业务影响、固定基线及正常和异常验证计划。', 400);
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const configuredScope = (policy, id) => policy?.developmentScopes?.find((scope) => scope.requirementId === id) || null;
const unitId = (primaryTaskId) => `${PREFIX}${primaryTaskId}`;
const requirementFingerprint = (req) => hash([req.id, req.title, req.description, req.acceptance, req.moduleId || null]);

export const isDevelopmentReviewType = (type) => DEV_TYPES.has(type);
export const hasDevelopmentScope = (policy, requirementId) => Boolean(configuredScope(policy, requirementId));
export const projectScopeForDevelopment = (policy, task, unit) => isWorkspaceReviewPolicy(policy)
  ? workspaceProjectForReview(policy, unit?.projectId) : configuredScope(policy, task?.requirementId);

export function developmentCoverageOf(task) {
  const coverage = task?.delegatedReview?.developmentCoverage;
  return task?.status === 'done' && ['delegated', 'user'].includes(coverage?.source)
    && positive(coverage.memberSubmissionVersion) && coverage.memberSubmissionVersion === task.result?.submissionVersion
    ? coverage : null;
}

// These are logical repository names, not filesystem/argv paths. Never silently
// normalize aliases: overlap checks fold case, but authorization matches literal spelling.
function relativeName(value, rootAllowed = false) {
  if (rootAllowed && value === '.') return value;
  if (typeof value !== 'string' || !value || value.length > 400 || value !== value.trim() || value.normalize('NFC') !== value
    || /[\\:\x00-\x1f\x7f<>"|?*]/u.test(value)) throw invalid();
  if (value.split('/').some((part) => !part || part === '.' || part === '..' || /[ .]$/u.test(part)
    || RESERVED_COMPONENT.test(part))) throw invalid();
  return value;
}

const within = (root, name) => name === root || name.startsWith(`${root}/`);
const folded = (path) => path.toLowerCase().normalize('NFC');
const overlaps = (a, b) => within(folded(a), folded(b)) || within(folded(b), folded(a));
const compareById = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function strictList(input, max, normalize, fault = invalid, allowEmpty = false) {
  if (!Array.isArray(input) || (!allowEmpty && !input.length) || input.length > max) throw fault();
  const out = Array.from(input, normalize);
  if (new Set(out).size !== out.length) throw fault();
  return out.sort();
}

/** Called only after the policy caller authenticates as Owner. Missing configuration stays disabled. */
export function normalizeDevelopmentScopes(input, authorizedRequirements) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 16) throw invalid();
  const ids = new Set();
  const configured = new Set(authorizedRequirements);
  return Array.from(input, (raw) => {
    if (!isPlainObject(raw) || !configured.has(raw.requirementId) || ids.has(raw.requirementId)) throw invalid();
    const { requirementId } = raw;
    ids.add(requirementId);
    const repository = relativeName(raw.repository, true);
    if (!Array.isArray(raw.chains) || !raw.chains.length || raw.chains.length > MAX_CHAINS) throw invalid();
    const used = new Set();
    const approvedPaths = [];
    const chains = Array.from(raw.chains, (chain) => {
      const title = string(chain?.title);
      if (!isPlainObject(chain) || typeof chain.id !== 'string' || !CHAIN.test(chain.id) || used.has(chain.id)
        || !title || title.length > 100) throw invalid();
      used.add(chain.id);
      const paths = strictList(chain.paths, MAX_PATHS, (name) => relativeName(name));
      for (const name of paths) {
        if (approvedPaths.some((earlier) => overlaps(earlier, name))) throw invalid();
        approvedPaths.push(name);
      }
      return { id: chain.id, title, paths };
    }).sort(compareById);
    const manualPaths = strictList(raw.manualPaths ?? [], MAX_PATHS, (name) => relativeName(name), invalid, true);
    return { requirementId, repository, chains, manualPaths };
  }).sort((a, b) => compareById({ id: a.requirementId }, { id: b.requirementId }));
}

function configuredTask(state, policy, task) {
  const record = task?.delegatedReview;
  const req = state.requirements?.find((row) => row.id === task?.requirementId);
  const workspace = isWorkspaceReviewPolicy(policy);
  const subject = workspace && workspaceReviewSubject(state, task);
  const configured = workspace ? Boolean(subject && record?.configuration === 'workspace' && record.workspaceSubject === subject)
    : Boolean(configuredScope(policy, task?.requirementId) && req && !req.archivedAt && ['confirmed', 'active'].includes(req.status)
      && policy.scopes?.some(({ id, fingerprint }) => id === task.requirementId && fingerprint === requirementFingerprint(req)));
  return policy?.enabled === true && isDevelopmentReviewType(task?.type) && policy.types?.includes(task.type)
    && configured
    && !task.archivedAt && MEMBER_STATES.has(task.status)
    && !task.relatedTo && !task.attachedToTaskId && !task.worktree && !task.executor?.createdByHub && task.executor?.kind !== 'subagent'
    && !string(task.acceptanceNote) && !(task.acceptanceSteps?.length) && !task.consensus?.required
    && Boolean(record?.lane === 'development' && record.admissionVersion === policy.version && record.generation === policy.generation
      && typeof record.scope === 'string' && !record.manualReason);
}

const sameDevelopmentSubject = (workspace, primary, task) => (task?.requirementId || null) === (primary?.requirementId || null)
  && (!workspace || (task?.delegatedReview.workspaceSubject === primary?.delegatedReview.workspaceSubject));

function chainsIncludeKind(config, chainIds, kind) {
  return chainIds.every((id) => config.chains.some((chain) => chain.id === id && chain.taskTypes.includes(kind)));
}

export function normalizeWorkspaceReviewOperations(input, chains, chainIds) {
  if (!Array.isArray(input) || input.length !== chainIds.length || !Array.isArray(chains)
    || input.some((entry) => !entry || !chainIds.includes(entry.chainId)) || new Set(input.map(({ chainId }) => chainId)).size !== input.length) return null;
  const operations = [];
  for (const chainId of [...chainIds].sort()) {
    const names = input.find((entry) => entry.chainId === chainId)?.names;
    const allowed = chains.find(({ id }) => id === chainId)?.operations;
    if (!Array.isArray(names) || !names.length || !Array.isArray(allowed) || names.length > allowed.length
      || new Set(names).size !== names.length || names.some((name) => typeof name !== 'string' || !allowed.includes(name))) return null;
    operations.push({ chainId, names: [...names].sort() });
  }
  return operations;
}

function units(state) {
  return (state.delegatedReviewPolicies || []).filter((row) => row?.kind === 'development-unit'
    && typeof row.id === 'string' && row.id.startsWith(PREFIX));
}

export function developmentUnitFor(state, taskId) {
  const found = units(state).filter((row) => Array.isArray(row.members) && row.members.some((member) => member.id === taskId));
  return found.length === 1 ? found[0] : null;
}

export function developmentPrimaryForMember(state, task) {
  if (task?.delegatedReview?.lane !== 'development') return null;
  const unit = developmentUnitFor(state, task.id);
  if (!unit || unit.primaryTaskId === task.id) return null;
  const primary = state.tasks.find(({ id }) => id === unit.primaryTaskId);
  return primary && !primary.archivedAt && !['done', 'cancelled'].includes(primary.status) ? primary : null;
}

/** Validate a proposed complete unit. The caller checks the actual coordinator and persists under the workspace lock. */
export function proposeDevelopmentUnit(state, policy, input) {
  if (!isPlainObject(input) || typeof input.primaryTaskId !== 'string' || !TASK.test(input.primaryTaskId)
    || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0
    || !RISK_STATES.has(input.risk) || typeof input.baseline !== 'string' || !BASE.test(input.baseline)) throw invalidUnit();
  const description = string(input.impact);
  if (!description || description.length > 1200) throw invalidUnit();
  const verificationPlan = Object.fromEntries(['unchanged', 'success', 'failure'].map((key) => [key, string(input.verificationPlan?.[key])]));
  if (Object.values(verificationPlan).some((item) => !item || item.length > 600)) throw invalidUnit();
  const primary = state.tasks?.find(({ id }) => id === input.primaryTaskId);
  if (!configuredTask(state, policy, primary) || TERMINAL.has(primary.status)) throw invalidUnit();
  const workspace = isWorkspaceReviewPolicy(policy);
  const config = projectScopeForDevelopment(policy, primary, input);
  if (!config) throw boundary('development-project-unverified', '请登记已授权的项目与实际业务链路，不能从任务名称推定。');
  const rows = units(state);
  const previous = rows.find(({ id }) => id === unitId(primary.id));
  if ((previous?.revision ?? 0) !== input.expectedRevision) {
    throw boundary('stale-development-unit', '功能范围已变化，请重新载入后再修改。');
  }
  if (!previous && rows.filter((row) => row.generation === policy.generation
    && state.tasks.some((entry) => entry.id === row.primaryTaskId && !entry.archivedAt && !TERMINAL.has(entry.status))).length >= MAX_UNITS) {
    throw boundary('development-unit-limit', '在途功能范围已达上限，请先处理已登记的在途功能。');
  }
  if (previous && (previous.generation !== policy.generation || previous.requirementId !== primary.requirementId
    || previous.baseline !== input.baseline || (workspace && previous.projectId !== config.id))) throw invalidUnit();
  const memberIds = strictList(input.memberIds, MAX_MEMBERS, (id) => {
    if (typeof id !== 'string' || !TASK.test(id)) throw invalidUnit();
    return id;
  }, invalidUnit);
  if (!memberIds.includes(primary.id) || previous?.members.some(({ id }) => !memberIds.includes(id))) throw invalidUnit();
  const chainIds = strictList(input.chainIds, MAX_CHAINS, (id) => {
    if (typeof id !== 'string' || !config.chains.some((entry) => entry.id === id)) throw invalidUnit();
    return id;
  }, invalidUnit);
  const operations = workspace && normalizeWorkspaceReviewOperations(input.operations, config.chains, chainIds);
  if (workspace && !operations) throw boundary('development-operations-unverified', '每条业务链路必须明确登记这次涉及的已授权操作。', 400);
  const members = memberIds.map((id) => {
    const task = state.tasks?.find((item) => item.id === id);
    const alreadyGrouped = previous?.members.some((member) => member.id === id);
    // Membership does not backfill a task that has already begun independently.
    if (!configuredTask(state, policy, task) || !sameDevelopmentSubject(workspace, primary, task)
      || (workspace && !chainsIncludeKind(config, chainIds, task.type))
      || (!alreadyGrouped && (!['unclaimed', 'assigned'].includes(task.status) || task.startedAt || task.result))
      || rows.some((row) => row.id !== previous?.id && row.members?.some((member) => member.id === id))) throw invalidUnit();
    return { id, scope: task.delegatedReview.scope };
  });
  const scope = hash([primary.id, primary.requirementId, input.baseline, description, input.risk, members, chainIds, verificationPlan,
    ...(workspace ? [config.id, primary.delegatedReview.workspaceSubject, operations] : [])]);
  if (previous?.scope === scope) return { record: previous, changed: false };
  const revision = (previous?.revision ?? 0) + 1;
  if (!positive(revision)) throw invalidUnit();
  return { record: {
    id: unitId(primary.id), kind: 'development-unit', revision, scope, primaryTaskId: primary.id,
    requirementId: primary.requirementId, generation: policy.generation, policyVersion: policy.version,
    baseline: input.baseline, impact: description, risk: input.risk, members, chainIds, verificationPlan,
    ...(workspace ? { projectId: config.id, operations } : {}),
    requiresOwnerDecision: chainIds.length > 1 || Boolean(primary.delegatedReview.observedBoundary),
    ...(previous ? { previousScope: { version: previous.revision, impact: previous.impact, chainIds: [...previous.chainIds],
      memberIds: previous.members.map(({ id }) => id), verificationPlan: { ...previous.verificationPlan },
      ...(previous.operations ? { operations: structuredClone(previous.operations) } : {}) } } : {}),
    // Refining a proposal may invalidate the old grant, never restore power
    // that the Owner explicitly reserved for manual acceptance.
    decision: previous?.decision?.choice === 'manual' ? { ...previous.decision, retained: true } : null,
    decisionRevision: 0,
  }, changed: true };
}

export function developmentDecisionToken(unit) {
  return hash([unit.id, unit.generation, unit.revision, unit.scope, unit.decisionRevision]);
}

/** A user signs the current integrated task and exactly the members they saw. */
export function developmentAcceptanceSnapshot(state, task) {
  if (task?.status !== 'review' || task.delegatedReview?.lane !== 'development') return null;
  const unit = developmentUnitFor(state, task.id);
  if (!unit || unit.primaryTaskId !== task.id || unit.members.length < 2) return null;
  const subjects = [];
  let pending = 0;
  for (const { id, scope } of unit.members) {
    if (id === task.id) continue;
    const member = state.tasks.find((entry) => entry.id === id);
    const steps = (member?.acceptanceSteps || []).map((step) => [step.id, step.action, step.expect, step.done === true]);
    const version = member?.result?.submissionVersion;
    const status = member?.status || '';
    const excluded = status === 'cancelled' && member.requirementId === unit.requirementId && member.delegatedReview?.scope === scope;
    const consensus = status === 'review' && consensusSubmissionInfo(member, member.consensus?.required === true, member.consensus?.draft);
    let issue = '';
    if (!excluded) {
      if (!member || member.archivedAt || member.requirementId !== unit.requirementId || member.delegatedReview?.scope !== scope) issue = '成员的归属或范围已变化';
      else if (member.blocked || !['review', 'done'].includes(status) || !positive(version)) issue = '尚未提交可验收的版本';
      else if (status === 'review' && steps.some((step) => !step[3])) issue = '请先核对该成员的人工步骤';
      else if (status === 'review' && consensus.state === 'unverifiable') issue = '成员共识稿还不可核对';
      else if (state.tasks.some((entry) => entry.attachedToTaskId === id && !['done', 'cancelled'].includes(entry.status))) issue = '还有未处理的并入任务';
    }
    if (issue) pending++;
    subjects.push({ id, version: version ?? 0, status, steps, issue, excluded, consensus,
      evidence: hash([member?.title, member?.result?.submittedAt, member?.result?.tests, member?.result?.lateEvidence]) });
  }
  return { key: hash([developmentDecisionToken(unit), task.result?.submissionVersion, subjects]),
    scopeVersion: unit.revision, pending, subjects, memberCount: subjects.filter(({ excluded }) => !excluded).length };
}

export function developmentAcceptanceView(state, task, owner = false) {
  const snapshot = developmentAcceptanceSnapshot(state, task);
  if (!snapshot) return null;
  return { scopeVersion: snapshot.scopeVersion, memberCount: snapshot.memberCount, pending: snapshot.pending,
    ...(owner ? { key: snapshot.key, members: snapshot.subjects.map(({ id, version, status, issue, excluded }) => ({ id, version, status, issue, excluded })) } : {}) };
}

/** Caller must authenticate the Owner before calling. It is not a proof of review or a task acceptance. */
export function decideDevelopmentUnit(state, policy, input, by, at) {
  const unit = developmentUnitFor(state, input?.primaryTaskId);
  if (!unit || unit.primaryTaskId !== input.primaryTaskId || unit.generation !== policy?.generation
    || unit.policyVersion !== policy?.version || input.expectedToken !== developmentDecisionToken(unit)) {
    throw boundary('stale-development-unit', '看到的功能范围或选择已变化，请刷新。');
  }
  const primary = state.tasks.find(({ id }) => id === unit.primaryTaskId);
  if (input.confirm !== true || !['delegate', 'manual'].includes(input.choice) || !configuredTask(state, policy, primary)
    || TERMINAL.has(primary.status) || developmentReadiness(state, policy, primary).reason === 'development-scope-invalid'
    || (input.choice === 'delegate' && (unit.risk !== 'bounded' || primary.delegatedReview?.observedBoundary?.finding === 'manual_boundary'
      || primary.delegatedReview?.observedBoundary?.scopeVersion === unit.revision))) {
    throw boundary('invalid-development-choice', '需明确确认；高风险或未核对影响的功能不能委托。', 400);
  }
  if (unit.decision?.choice === input.choice) return { record: unit, changed: false };
  const decisionRevision = unit.decisionRevision + 1;
  if (!positive(decisionRevision)) throw invalidUnit();
  return { record: { ...unit, decisionRevision, decision: { choice: input.choice, by, at } }, changed: true };
}

export function developmentReadiness(state, policy, task) {
  if (!configuredTask(state, policy, task)) return { reason: 'development-scope-invalid', unit: null };
  const unit = developmentUnitFor(state, task.id);
  if (!unit) return { reason: 'development-unit-missing', unit: null };
  const workspace = isWorkspaceReviewPolicy(policy);
  const primary = state.tasks.find(({ id }) => id === unit.primaryTaskId);
  const config = projectScopeForDevelopment(policy, primary, unit);
  if (unit.generation !== policy.generation || unit.policyVersion !== policy.version || unit.requirementId !== task.requirementId
    || !config || !configuredTask(state, policy, primary)
    || (workspace && !normalizeWorkspaceReviewOperations(unit.operations, config.chains, unit.chainIds))
    || unit.members.some((member) => {
      const entry = state.tasks.find(({ id }) => id === member.id);
      return !configuredTask(state, policy, entry) || entry.delegatedReview.scope !== member.scope
        || !sameDevelopmentSubject(workspace, primary, entry) || (workspace && !chainsIncludeKind(config, unit.chainIds, entry.type))
        || developmentUnitFor(state, member.id)?.id !== unit.id;
    })) return { reason: 'development-scope-invalid', unit };
  if (unit.risk !== 'bounded' || unit.decision?.choice === 'manual') return { reason: 'development-manual', unit };
  if ((unit.chainIds.length > 1 || unit.requiresOwnerDecision) && unit.decision?.choice !== 'delegate') return { reason: 'development-owner-decision', unit };
  if (task.id !== unit.primaryTaskId) return { reason: 'development-member-only', unit };
  return { reason: null, unit };
}

/** Accept only server-captured complete evidence, never a list of filenames from an executor. */
export function developmentEvidenceReason(state, policy, task, evidence, { member = false } = {}) {
  const { reason, unit } = developmentReadiness(state, policy, task);
  if (reason && !(member && reason === 'development-member-only')) return reason;
  const config = projectScopeForDevelopment(policy, task, unit);
  const { stamp, files } = evidence || {};
  if (stamp?.workspaceId !== state.workspaceId || stamp?.base !== unit.baseline || typeof stamp?.head !== 'string'
    || !BASE.test(stamp.head) || stamp.head.length !== unit.baseline.length || stamp.head === unit.baseline
    || typeof stamp.fingerprint !== 'string' || !HASH.test(stamp.fingerprint)
    || !Array.isArray(files) || !files.length || files.length > MAX_FILES
    || typeof stamp.workspaceRoot !== 'string' || !path.isAbsolute(stamp.workspaceRoot)
    || typeof stamp.repositoryRoot !== 'string' || !path.isAbsolute(stamp.repositoryRoot)) return 'development-evidence-missing';
  const observedRepo = path.relative(stamp.workspaceRoot, stamp.repositoryRoot).split(path.sep).join('/') || '.';
  if (observedRepo !== config.repository) return 'development-evidence-outside-scope';
  const seen = new Set();
  for (const file of files) {
    let name;
    try { name = relativeName(file?.path); } catch { return 'development-evidence-outside-scope'; }
    if (seen.has(folded(name)) || !CHANGE_TYPES.has(file.change)) return 'development-evidence-missing';
    seen.add(folded(name));
    if (isWorkspaceReviewPolicy(policy) && folded(name) === '.dsh-review-scope.json') return 'development-manual';
    // For mandatory manual paths use a case-fold to avoid alternate spellings bypassing the restriction.
    if (config.manualPaths.some((root) => within(folded(root), folded(name)))) return 'development-manual';
    const chain = config.chains.find((entry) => entry.paths.some((root) => within(root, name)));
    if (!chain || !unit.chainIds.includes(chain.id)) return 'development-evidence-outside-scope';
  }
  return null;
}

/** Owner-only view; intentionally omits absolute repository anchors and witness bodies. */
export function developmentUnitView(unit) {
  return { primaryTaskId: unit.primaryTaskId, version: unit.revision, expectedToken: developmentDecisionToken(unit),
    memberIds: unit.members.map(({ id }) => id), chainIds: [...unit.chainIds], impact: unit.impact, risk: unit.risk,
    verificationPlan: { ...unit.verificationPlan }, baseline: unit.baseline, choice: unit.decision?.choice || null,
    requiresOwnerDecision: unit.requiresOwnerDecision === true,
    ...(unit.projectId ? { projectId: unit.projectId, operations: structuredClone(unit.operations) } : {}),
    ...(unit.previousScope ? { previousScope: structuredClone(unit.previousScope) } : {}) };
}
