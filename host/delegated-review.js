import { createHash, randomUUID } from 'node:crypto';
import { HubError, nowIso } from './constants.js';
import { collectedDelegatedReceipt, delegatedAdmissionReason, delegatedAdmissionView, delegatedPolicyForTask, delegatedPolicyOf, developmentPolicyOf, trustedOrdinarySession } from './delegated-policy.js';
import { developmentAcceptanceView, developmentCoverageOf, developmentDecisionToken, developmentEvidenceReason, developmentPrimaryForMember, developmentReadiness, developmentUnitFor, developmentUnitView, normalizeWorkspaceReviewOperations, projectScopeForDevelopment, proposeDevelopmentUnit } from './delegated-development.js';
import { isWorkspaceReviewPolicy, sameWorkspaceReviewAnchor, workspaceReviewProjects, workspaceReviewSubject } from './review-workspace-policy.js';
import { assignedReview, hasReviewConflict, reviewReservations, transitionReview } from './review-reservations.js';
import { currentLocalReviewDirectory, withinReviewProject } from './review-session-location.js';
import { captureCodeReviewSource, readCodeReviewSource } from './artifact-source.js';
import { listArtifactDrafts, listArtifactSnapshots } from './store.js';

const EVIDENCE = new Set(['summary', 'tests']);
const DECISIONS = new Set(['passed', 'changes_requested', 'insufficient_evidence']);
const EDITABLE = new Set(['unclaimed', 'assigned', 'in_progress', 'blocked']);
const MAX_EVIDENCE_CHARS = 36_000;
const MAX_SUPPLEMENTS = 32;
const MAX_SCOPE_CHARS = 4_000;
const MAX_LIST = 60;
const EXTERNAL_REFERENCE = /(?:\b[a-z][a-z\d+.-]*:\/\/|\b[a-z]:[\\/]|\\\\[^\s]|(?:^|[\s('"`<（「【：])(?:~|\.\.?)?[\\/]\S|\]\(\S)/i;
const LABELS = new Map([
  ['criteria-missing', '需求协调者尚未设置本任务的评审准则。'],
  ['criteria-unconfirmed', '当前准则尚未由独立评审会话确认。'],
  ['start-unconfirmed', '首轮开工前没有合资格的独立评审确认准则。'],
  ['submission-unverified', '无法核对这次委托评审的冻结稿件。'],
  ['submitter-unverified', '无法核验本次提交者是当前执行任务的普通顶层会话。'],
  ['release-not-applicable-required', '只有明确声明不涉及发布的交付可委托评审。'],
  ['external-evidence', '有外部成果或草稿，首版只评审可读的内联证据。'],
  ['external-evidence-unverified', '无法核对是否存在外部成果，需人工验收。'],
  ['coverage-unconfirmed', '提交明确存在未交或未验证范围，需要人工核对。'],
  ['inline-evidence-too-large', '内联材料超出首版可完整查看的范围，需要人工核对。'],
  ['consensus-required', '此任务含双方确认，须沿用原人工验收流程。'],
  ['blocked', '此任务仍有阻断，须先人工处理。'],
  ['changes_requested', '独立评审要求修改，任务仍待验收。'],
  ['insufficient_evidence', '独立评审认为证据不足，任务仍待验收。'],
  ['development-unit-missing', '需先由需求协调会话登记整个功能及成员。'],
  ['development-scope-invalid', '开发委托的功能范围、成员或授权已变化。'],
  ['development-owner-decision', '跨链路功能需要用户确认是否委托。'],
  ['development-manual', '此功能保留人工验收或触及不可委托的边界。'],
  ['development-member-only', '这是功能成员任务，请在整功能的验收任务查看评审。'],
  ['development-evidence-missing', '缺可核对的同稿固定代码差异或验证记录。'],
  ['development-integration-unverified', '整功能缺当前固定稿的正常与异常验证，不能用成员测试代替。'],
  ['development-evidence-outside-scope', '固定改动超出已确认的功能范围。'],
  ['development-members-pending', '请让所有成员提交同一整合版本及其同版证据，再提交整功能。'],
  ['development-observed-boundary', '独立评审确认实际业务影响超出已批准范围，或发现须人工处理的风险。先核对差异，再登记新的功能范围或保留人工。'],
]);

const positive = (value) => Number.isSafeInteger(value) && value > 0;
const text = (value) => typeof value === 'string' ? value : '';
const trimmed = (value) => text(value).trim();
const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (code, message, status = 409) => new HubError(message, `delegated-review/${code}`, status);
const criteriaCopy = (items) => items.map(({ id, expect, evidence, required }) => ({ id, expect, evidence, required }));
const codeLane = (task) => task?.delegatedReview?.lane === 'development';

function reasonLabel(state, task, reason) {
  return LABELS.get(reason) || delegatedAdmissionView(state, task)?.reasonLabel || '此任务须人工验收。';
}

function appWorkspace(service, state) {
  try { return service.findWorkspace(state.workspaceId); }
  catch { return null; }
}

function currentAgentHeader(service, c) {
  const agent = c.agent;
  if (!agent?.id || !c.ws || (c.state.workspaceId && c.state.workspaceId !== c.ws.id)
    || agent.parentId || agent.parentSessionId || service.isSubagentAgent?.(agent)) return null;
  const header = agent.session?.header;
  if (header?.parentSession != null || header?.origin !== undefined
    || (header?.delegationDepth !== undefined && header.delegationDepth !== 0)) return null;
  return trustedOrdinarySession(service, c.ws, agent.id);
}

function readable(service, task, sid) {
  // Delegation cannot grant the missing ordinary task-content permission.
  return Boolean(sid) && service.taskContentRestricted?.(task, sid) === false;
}

export function reviewerIndependent(service, ws, task, policy, sid, state) {
  if ((!isWorkspaceReviewPolicy(policy) && !policy?.reviewerSessionIds.includes(sid)) || !readable(service, task, sid)
    || !trustedOrdinarySession(service, ws, sid)) return false;
  const group = codeLane(task) && state ? developmentUnitFor(state, task.id) : null;
  if (codeLane(task) && !group) return false;
  if (isWorkspaceReviewPolicy(policy) && hasReviewConflict(state, task, group, sid)) return false;
  const members = group ? group.members.map(({ id }) => id === task.id ? task : state.tasks.find((member) => member.id === id)) : [task];
  const executors = new Set();
  for (const member of members) {
    const history = member?.delegatedReview?.executorSessionIds;
    if (!Array.isArray(history) || !readable(service, member, sid)
      || member.delegatedReview.criteria?.proposedBySessionId === sid || member.result?.submittedBySessionId === sid
      || (Array.isArray(member.submissions) && member.submissions.some((old) => old?.submittedBySessionId === sid))) return false;
    for (const id of [...history, member.executor?.sessionId, member.executor?.parentSessionId]) if (id) executors.add(id);
  }
  if (executors.has(sid)) return false;
  // If a past execution identity cannot be established as an independent
  // ordinary session, we cannot rule out that this reviewer is in its tree.
  return [...executors].every((id) => trustedOrdinarySession(service, ws, id));
}

function currentReviewAssignment(state, task, policy, sid) {
  const binding = workspaceReviewBinding(state, task, policy);
  return binding && assignedReview(state, { ...binding, sessionId: sid });
}

function reviewerEligible(service, ws, task, policy, sid, state) {
  return reviewerIndependent(service, ws, task, policy, sid, state)
    && (!isWorkspaceReviewPolicy(policy) || Boolean(currentReviewAssignment(state, task, policy, sid)
      && withinReviewProject(developmentUnitFor(state, task.id)?.baselineStamp?.repositoryRoot,
        currentLocalReviewDirectory(service, service.ctx.agents.get(sid)))));
}

function coordinatorEligible(service, state, task, sid) {
  const req = state.requirements.find((row) => row.id === task.requirementId);
  if (task?.delegatedReview?.configuration === 'workspace' && !task.requirementId) {
    return task.sourceSessionId === sid && Boolean(workspaceReviewSubject(state, task)) && readable(service, task, sid);
  }
  return Boolean(req && !req.archivedAt && service.requirementCoordinatorId(req) === sid && readable(service, task, sid));
}

function activeReason(state, task) {
  return delegatedAdmissionReason(state, task)
    || ((task.consensus?.required === true || (task.status === 'review' && task.result?.consensusBinding?.required === true))
      ? 'consensus-required' : null)
    || (task.status === 'review' && task.blocked ? 'blocked' : null)
    || (codeLane(task) ? developmentOpeningReason(state, task) : null);
}

function developmentOpeningReason(state, task) {
  const { reason, unit } = developmentReadiness(state, developmentPolicyOf(state), task);
  if (!unit || (reason && !['development-member-only', 'development-owner-decision'].includes(reason))) return reason;
  const primary = task.id === unit.primaryTaskId ? task : state.tasks.find(({ id }) => id === unit.primaryTaskId);
  const boundary = primary?.delegatedReview?.observedBoundary;
  return boundary && (boundary.finding === 'manual_boundary' || boundary.scopeVersion === unit.revision) ? 'development-observed-boundary' : reason;
}

function criteriaMatch(policy, criteria) {
  const hard = policy?.hardRules;
  if (!Array.isArray(hard) || !hard.length || !Array.isArray(criteria) || criteria.length < hard.length
    || criteria.length > hard.length + 12 || !Array.from(criteria).every((item) => trimmed(item?.expect)
      && EVIDENCE.has(item?.evidence) && typeof item.required === 'boolean')) return false;
  return hard.every((rule, index) => {
    const item = criteria[index];
    return Boolean(rule && item.id === rule.id && item.expect === rule.expect && item.evidence === rule.evidence && item.required === true);
  }) && criteria.slice(hard.length).every((item, index) => item.id === `A${index + 1}`);
}

function currentCriteria(policy, task, state) {
  const row = task.delegatedReview?.criteria;
  if (codeLane(task)) {
    const unit = developmentUnitFor(state, task.id);
    if (!unit || row?.unitKey !== developmentDecisionToken(unit)) return null;
  }
  return positive(row?.version) && criteriaMatch(policy, row.items) ? row : null;
}

function independentConfirmation(service, c, task, policy, criteria) {
  const row = criteria?.confirmation;
  return row?.version === criteria?.version && row?.at
    && (!isWorkspaceReviewPolicy(policy) || row.reviewRequestId)
    && reviewerIndependent(service, c.ws, task, policy, row.sessionId, c.state) ? row : null;
}

function trustedSubmitter(service, ws, task, sid) {
  return Boolean(sid && task.executor?.kind === 'session' && task.executor.sessionId === sid
    && task.result?.submittedBySessionId === sid && trustedOrdinarySession(service, ws, sid));
}

function externalReason(ws, task, staged) {
  const version = task.result?.submissionVersion;
  if (!ws || !positive(version)) return 'external-evidence-unverified';
  if (staged) {
    if (staged.kind !== 'freeze' || staged.taskId !== task.id || staged.submissionVersion !== version
      || !Array.isArray(staged.entries)) return 'external-evidence-unverified';
    if (staged.entries.length) return 'external-evidence';
  }
  try {
    // Only metadata is queried. Never open a selected result, its source, or
    // any owner-only draft/snapshot; this path does not extend artifact ACLs.
    if (listArtifactDrafts(ws.id, task.id).some((row) => !row.removedAt && !row.revokedAt)
      || (!staged && listArtifactSnapshots(ws.id, task.id, version).length)) return 'external-evidence';
    return null;
  } catch {
    return 'external-evidence-unverified';
  }
}

function inlineScope(result) {
  const disclosure = result.deliveryDisclosure;
  return { changes: text(result.changes), risks: text(result.risks), deliveryDisclosure: {
    releaseDeclaration: text(disclosure?.releaseDeclaration), notDelivered: text(disclosure?.notDelivered),
    unverified: text(disclosure?.unverified),
  } };
}

function inlineReason(result) {
  const { changes, risks, deliveryDisclosure } = inlineScope(result);
  if (deliveryDisclosure.releaseDeclaration !== 'not_applicable') return 'release-not-applicable-required';
  if (trimmed(deliveryDisclosure.notDelivered) || trimmed(deliveryDisclosure.unverified)) return 'coverage-unconfirmed';
  const late = Array.isArray(result.lateEvidence) ? result.lateEvidence : [];
  const inline = [text(result.summary), text(result.tests), changes, risks];
  // Do not claim the reviewer saw a clipped subset. Explicit references whose
  // contents cannot be shown inside this review are outside the first pilot.
  if (late.length > MAX_SUPPLEMENTS || changes.length > MAX_SCOPE_CHARS || risks.length > MAX_SCOPE_CHARS) return 'inline-evidence-too-large';
  for (const entry of late) inline.push(text(entry?.content));
  if (inline.reduce((size, value) => size + value.length, 0) > MAX_EVIDENCE_CHARS) return 'inline-evidence-too-large';
  return inline.some((value) => EXTERNAL_REFERENCE.test(value)) ? 'external-evidence' : null;
}

function inlineFingerprint(result) {
  return fingerprint([text(result.summary), text(result.tests), inlineScope(result)]);
}

function beforeCommit(c, guard) {
  const previous = c.beforeDelegatedCommit;
  c.beforeDelegatedCommit = () => { previous?.(); guard(); };
}

const cannotPreserveClaim = () => fail('claim-would-require-manual', '以该会话认领不能保留委托资格。请核对开工准则及评审独立性，或明确选择人工验收。');
const DEVELOPMENT_WAIT = new Set(['development-unit-missing', 'development-owner-decision']);

export function requiresDelegatedClaimChoice(state, task) {
  const reason = activeReason(state, task);
  // Merely allowing a class of work does not block unrelated new tasks from
  // ordinary work. They must be explicitly registered before the first start.
  if (task.delegatedReview?.configuration === 'workspace' && reason === 'development-unit-missing') return false;
  return !task.startedAt && ['unclaimed', 'assigned'].includes(task.status)
    && (!reason || (codeLane(task) && (DEVELOPMENT_WAIT.has(reason) || reason === 'development-member-only')));
}

function confirmPreservedClaim(service, c, task) {
  if (task.executor?.kind !== 'session') throw cannotPreserveClaim();
  const state = codeLane(task) ? { ...c.state, tasks: c.state.tasks.map((entry) => entry.id === task.id ? task : entry) } : c.state;
  const target = developmentPrimaryForMember(state, task) || task;
  const policy = delegatedPolicyForTask(state, target);
  const criteria = currentCriteria(policy, target, state);
  const memberReason = target !== task && activeReason(state, task);
  const confirmation = (!memberReason || memberReason === 'development-member-only') && !activeReason(state, target)
    && trustedOrdinarySession(service, c.ws, task.executor.sessionId) && independentConfirmation(service, { ...c, state }, target, policy, criteria);
  if (!confirmation) throw cannotPreserveClaim();
  return confirmation;
}

export function assertPreservedDelegatedClaim(service, c, task) {
  const confirmation = confirmPreservedClaim(service, c, task);
  const start = task.delegatedReview.firstStart;
  if (start?.criteriaVersion !== confirmation.version || start.confirmation?.sessionId !== confirmation.sessionId) throw cannotPreserveClaim();
  if (codeLane(task) && start.developmentUnitKey !== developmentDecisionToken(developmentUnitFor(c.state, task.id))) {
    throw cannotPreserveClaim();
  }
}

export function preserveDelegatedFirstClaim(service, c, task, executor) {
  const previousExecutors = task.delegatedReview?.executorSessionIds;
  if (!requiresDelegatedClaimChoice(c.state, task) || !Array.isArray(previousExecutors)) throw cannotPreserveClaim();
  const history = [...previousExecutors, task.executor?.sessionId, task.executor?.parentSessionId, executor.sessionId];
  confirmPreservedClaim(service, c, { ...task, executor, delegatedReview: { ...task.delegatedReview, executorSessionIds: history } });
  return () => assertPreservedDelegatedClaim(service, c, task);
}

export function markDelegatedStart(service, c, task) {
  const row = task.delegatedReview;
  if (!row?.admissionVersion || task.startedAt || row.firstStart) return;
  const policy = delegatedPolicyForTask(c.state, task);
  const unit = codeLane(task) ? developmentUnitFor(c.state, task.id) : null;
  const target = unit && unit.primaryTaskId !== task.id ? c.state.tasks.find(({ id }) => id === unit.primaryTaskId) : task;
  const initial = target && currentCriteria(policy, target, c.state);
  const confirmation = target && !activeReason(c.state, target)
    ? independentConfirmation(service, c, target, policy, initial) : null;
  // One first-start decision, even if work is later returned to the pool.
  row.firstStart = { at: nowIso(), criteriaVersion: confirmation?.version || null, confirmation: confirmation ? { ...confirmation } : null,
    ...(unit && confirmation ? { developmentUnitKey: developmentDecisionToken(unit) } : {}) };
  c.manageDelegated = true;
  if (confirmation) beforeCommit(c, () => {
    if (activeReason(c.state, target) || !reviewerIndependent(service, c.ws, target, policy, confirmation.sessionId, c.state)) {
      row.firstStart.criteriaVersion = null;
      row.firstStart.confirmation = null;
      delete row.firstStart.developmentUnitKey;
    }
  });
}

export async function stageDelegatedSubmission(service, c, task) {
  const row = task.delegatedReview;
  const result = task.result;
  const version = result?.submissionVersion;
  if (!row?.admissionVersion || task.status !== 'review' || !positive(version) || row.submission?.version >= version) return;
  if (codeLane(task)) return stageDevelopmentSubmission(service, c, task);
  const policy = delegatedPolicyForTask(c.state, task);
  const criteria = currentCriteria(policy, task, c.state);
  const submitterSessionId = c.agent?.id;
  const stageReason = () => activeReason(c.state, task)
    || (!currentAgentHeader(service, c) || !trustedSubmitter(service, c.ws, task, submitterSessionId) ? 'submitter-unverified' : null)
    || (!positive(row.firstStart?.criteriaVersion) ? 'start-unconfirmed' : null)
    || (!independentConfirmation(service, c, task, policy, criteria) ? 'criteria-unconfirmed' : null)
    || inlineReason(result)
    || (!c.artifactWrite ? 'external-evidence-unverified' : externalReason(c.ws, task, c.artifactWrite));
  const reason = stageReason();
  c.manageDelegated = true;
  if (reason) {
    row.submission = { version, manualReason: reason };
    return;
  }
  row.submission = {
    version,
    policyVersion: policy.version,
    criteriaVersion: criteria.version,
    criteria: criteriaCopy(criteria.items),
    submitterSessionId,
    submittedAt: result.submittedAt,
    inlineFingerprint: inlineFingerprint(result),
    lastClaimVersion: 0,
    claim: null,
    outcome: null,
  };
  // A change to host facts must not block the ordinary submit. Keep the
  // submission and remove only its uncommitted delegation if that happens.
  beforeCommit(c, () => {
    const lateReason = stageReason();
    if (lateReason) row.submission = { version, manualReason: lateReason };
  });
}

function soundCodeEvidence(state, task, policy, unit, head) {
  const result = task.result;
  const source = task.delegatedReview?.codeEvidence;
  return source && result && task.status === 'review' && !delegatedAdmissionReason(state, task) && source.version === result.submissionVersion
    && positive(source.version) && source.unitKey === developmentDecisionToken(unit) && source.stamp?.head === head
    && source.inlineFingerprint === inlineFingerprint(result) && source.submitterSessionId === result.submittedBySessionId
    && source.submittedAt === result.submittedAt && trimmed(result.tests) && !inlineReason(result)
    && !developmentEvidenceReason(state, policy, task, { stamp: source.stamp, files: source.paths }, { member: true }) ? source : null;
}

function developmentVerification(input) {
  const success = trimmed(input?.success);
  const failure = trimmed(input?.failure);
  return success && failure && success !== failure && [success, failure].every((item) => item.length <= 2400 && !EXTERNAL_REFERENCE.test(item))
    ? { success, failure } : null;
}

function groupEvidence(state, service, ws, task, policy, unit, head) {
  const members = [];
  const verification = developmentVerification(task.delegatedReview?.codeEvidence?.verification);
  if (!verification) return null;
  let size = verification.success.length + verification.failure.length;
  for (const { id } of unit.members) {
    const member = id === task.id ? task : state.tasks.find((entry) => entry.id === id);
    const source = member && soundCodeEvidence(state, member, policy, unit, head);
    if (!source || !trustedSubmitter(service, ws, member, source.submitterSessionId)
      || externalReason(ws, member)) return null;
    const { tests, lateEvidence } = inlineEvidence(member.result);
    size += tests.length + lateEvidence.reduce((total, entry) => total + entry.content.length, 0);
    if (size > MAX_EVIDENCE_CHARS) return null;
    members.push({ id, submissionVersion: source.version, verification: tests, supplements: lateEvidence,
      fixedFingerprint: source.stamp.fingerprint, inlineFingerprint: source.inlineFingerprint });
  }
  return { scopeVersion: unit.revision, impact: unit.impact, chainIds: [...unit.chainIds],
    verificationPlan: { ...unit.verificationPlan }, verification, members,
    ...(unit.projectId ? { operations: structuredClone(unit.operations), manualExceptions: projectScopeForDevelopment(policy, task, unit)?.manualExceptions || [] } : {}) };
}

function groupEvidenceKey(state, service, ws, task, policy, unit, head) {
  const evidence = groupEvidence(state, service, ws, task, policy, unit, head);
  return evidence ? fingerprint(evidence) : null;
}

function validDevelopmentOpening(task, unit, criteria) {
  const row = task.delegatedReview;
  if (!unit || !criteria || !positive(row.firstStart?.criteriaVersion) || !row.firstStart?.developmentUnitKey) return false;
  const key = developmentDecisionToken(unit);
  return row.firstStart.developmentUnitKey === key
    || (row.developmentResumed?.unitKey === key && row.developmentResumed.criteriaVersion === criteria.version);
}

// A revised scope is not a retroactive first-start approval. A reviewer may
// explicitly renew eligible already-started members only under the newly
// authorized scope and criteria; tasks that began without approval stay manual.
function recordDevelopmentResume(state, task, criteria) {
  const unit = developmentUnitFor(state, task.id);
  if (!unit || unit.primaryTaskId !== task.id) return;
  const unitKey = developmentDecisionToken(unit);
  for (const { id } of unit.members) {
    const member = state.tasks.find((row) => row.id === id);
    const admission = member?.delegatedReview;
    if (!member?.startedAt || !positive(admission?.firstStart?.criteriaVersion) || !admission.firstStart.developmentUnitKey
      || admission.firstStart.developmentUnitKey === unitKey) continue;
    admission.developmentResumed = { unitKey, criteriaVersion: criteria.version };
  }
}

const sameCodeRepository = (baseline, candidate) => baseline && candidate && baseline.base === candidate.base
  && ['workspaceId', 'environmentId', 'workspaceRoot', 'workspaceIdentity', 'repositoryRoot', 'repositoryIdentity', 'gitIdentity']
    .every((key) => typeof baseline[key] === 'string' && baseline[key] === candidate[key]);

async function stageDevelopmentSubmission(service, c, task) {
  const row = task.delegatedReview;
  const { state, ws, payload } = c;
  const version = task.result.submissionVersion;
  const policy = developmentPolicyOf(state);
  const readiness = developmentReadiness(state, policy, task);
  const { unit } = readiness;
  const target = unit && (unit.primaryTaskId === task.id ? task : state.tasks.find(({ id }) => id === unit.primaryTaskId));
  const criteria = target && currentCriteria(policy, target, state);
  const submitterSessionId = c.agent?.id;
  const verification = target === task ? developmentVerification(payload.code_verification) : null;
  const stageReason = () => {
    const reason = activeReason(state, task);
    return (reason !== 'development-member-only' ? reason : null)
      || (!currentAgentHeader(service, c) || !trustedSubmitter(service, ws, task, submitterSessionId) ? 'submitter-unverified' : null)
      || (!validDevelopmentOpening(task, unit, criteria) ? 'start-unconfirmed' : null)
      || (!target || !independentConfirmation(service, c, target, policy, criteria) ? 'criteria-unconfirmed' : null)
      || inlineReason(task.result)
      || (!trimmed(task.result.tests) || typeof payload.code_commit !== 'string' ? 'development-evidence-missing' : null)
      || (target === task && !verification ? 'development-integration-unverified' : null)
      || (!c.artifactWrite ? 'external-evidence-unverified' : externalReason(ws, task, c.artifactWrite));
  };
  const refuse = (manualReason) => {
    delete row.codeEvidence;
    row.submission = { version, manualReason };
  };
  c.manageDelegated = true;
  const initial = stageReason();
  if (initial) return refuse(initial);
  let code;
  try {
    const { repository } = projectScopeForDevelopment(policy, task, unit);
    code = await captureCodeReviewSource(service, c, { repository, base: unit.baseline, head: payload.code_commit });
  } catch (error) {
    if (!(error instanceof HubError)) throw error;
    return refuse('development-evidence-missing');
  }
  if (!sameCodeRepository(unit.baselineStamp, code.stamp)) return refuse('development-evidence-missing');
  const invalid = developmentEvidenceReason(state, policy, task, code, { member: true }) || stageReason();
  if (invalid) return refuse(invalid);
  const unitKey = developmentDecisionToken(unit);
  row.codeEvidence = {
    version, unitKey, stamp: code.stamp, paths: code.files.map(({ path, change }) => ({ path, change })),
    inlineFingerprint: inlineFingerprint(task.result), submitterSessionId, submittedAt: task.result.submittedAt,
    ...(verification ? { verification } : {}),
  };
  const binding = task.id === unit.primaryTaskId && groupEvidenceKey(state, service, ws, task, policy, unit, code.stamp.head);
  row.submission = binding ? {
    version, policyVersion: policy.version, criteriaVersion: criteria.version, criteria: criteriaCopy(criteria.items),
    submitterSessionId, submittedAt: task.result.submittedAt, inlineFingerprint: row.codeEvidence.inlineFingerprint,
    unitKey, groupEvidence: binding, lastClaimVersion: 0, claim: null, outcome: null,
  } : { version, manualReason: task.id === unit.primaryTaskId ? 'development-members-pending' : 'development-member-only' };
  beforeCommit(c, () => {
    const late = stageReason();
    if (late) refuse(late);
    else if (binding && groupEvidenceKey(state, service, ws, task, policy, unit, code.stamp.head) !== binding) {
      row.submission = { version, manualReason: 'development-members-pending' };
    }
  });
}

export function isDelegatedCompletion(task) {
  return Boolean(collectedDelegatedReceipt(task));
}

export function isDelegatedProtectedCompletion(task) {
  return isDelegatedCompletion(task) || Boolean(developmentCoverageOf(task));
}

function completeReviewedDevelopmentMembers(service, c, primary, members, at) {
  for (const { id, submissionVersion } of members) {
    if (id === primary.id) continue;
    const member = c.state.tasks.find((task) => task.id === id);
    if (member?.status !== 'review' || member.result?.submissionVersion !== submissionVersion) {
      throw fail('development-members-pending', LABELS.get('development-members-pending'));
    }
    member.delegatedReview.developmentCoverage = { source: 'delegated', primaryTaskId: primary.id,
      primarySubmissionVersion: primary.result.submissionVersion, memberSubmissionVersion: submissionVersion, at };
    member.status = 'done';
    member.completedAt = at;
    member.updatedAt = at;
    member.lastProgressAt = at;
    member.nextStep = null;
    service.completeNodes(member);
    logReview(service, c, member, 'covered', '随整功能归集', '本记录无单独的用户签收或独立评审回执。');
  }
}

function submissionReason(service, ws, task, policy, submission, state) {
  if (submission?.manualReason && submission.version === task.result?.submissionVersion) return submission.manualReason;
  const result = task.result;
  const current = currentCriteria(policy, task, state);
  if (!submission || !current || !positive(submission.version) || submission.version !== result?.submissionVersion
    || submission.policyVersion !== policy?.version || submission.criteriaVersion !== current.version
    || !Number.isSafeInteger(submission.lastClaimVersion) || submission.lastClaimVersion < 0
    || !criteriaMatch(policy, submission.criteria) || fingerprint(submission.criteria) !== fingerprint(current.items)
    || !submission.submittedAt || submission.submittedAt !== result.submittedAt) return 'submission-unverified';
  if (!trustedSubmitter(service, ws, task, submission.submitterSessionId)) return 'submitter-unverified';
  if (codeLane(task)) {
    const unit = developmentUnitFor(state, task.id);
    const source = task.delegatedReview.codeEvidence;
    if (!unit || !source || unit.primaryTaskId !== task.id || submission.unitKey !== developmentDecisionToken(unit)
      || groupEvidenceKey(state, service, ws, task, policy, unit, source.stamp?.head) !== submission.groupEvidence
      || !submission.groupEvidence) return 'development-members-pending';
  }
  return inlineReason(result) || (submission.inlineFingerprint !== inlineFingerprint(result) ? 'submission-unverified' : null);
}

function activeClaim(service, ws, task, policy, submission, state) {
  const claim = submission.claim;
  return claim && positive(claim.version) && claim.version === submission.lastClaimVersion && claim.token
    && reviewerEligible(service, ws, task, policy, claim.sessionId, state) ? claim : null;
}

/** Identifies one specific opening or final review. A changed scope, rule or evidence never inherits a seat. */
export function workspaceReviewBinding(state, task, policy = developmentPolicyOf(state)) {
  if (!task || task.archivedAt || task.blocked || task.status === 'blocked' || !isWorkspaceReviewPolicy(policy)
    || policy.enabled !== true || !codeLane(task) || activeReason(state, task)) return null;
  const unit = developmentUnitFor(state, task.id);
  const criteria = currentCriteria(policy, task, state);
  if (!unit || !criteria || unit.primaryTaskId !== task.id) return null;
  const phase = task.status === 'review' ? 'submission' : 'opening';
  if (phase === 'opening' && !EDITABLE.has(task.status)) return null;
  const review = phase === 'submission' ? task.delegatedReview?.submission : null;
  if (phase === 'submission' && (!positive(review?.version) || !review.groupEvidence || review.version !== task.result?.submissionVersion)) return null;
  return { taskId: task.id, generation: policy.generation, phase,
    key: fingerprint([developmentDecisionToken(unit), criteria.version, review?.version, review?.groupEvidence]) };
}

export function waitingWorkspaceReview(service, ws, state, task) {
  const policy = developmentPolicyOf(state);
  const binding = workspaceReviewBinding(state, task, policy);
  if (!binding) return null;
  if (binding.phase === 'opening') return independentConfirmation(service, { ws, state }, task, policy, currentCriteria(policy, task, state)) ? null : binding;
  const row = task.delegatedReview.submission;
  if (row.outcome || submissionReason(service, ws, task, policy, row, state) || externalReason(ws, task)) return null;
  return binding;
}

export async function checkWorkspaceReviewReader(service, ws, state, task, agent, binding) {
  const policy = developmentPolicyOf(state);
  const unit = developmentUnitFor(state, task.id);
  const directory = currentLocalReviewDirectory(service, agent);
  if (!unit || !withinReviewProject(unit.baselineStamp?.repositoryRoot, directory)
    || !reviewerIndependent(service, ws, task, policy, agent?.id, state)) return false;
  const context = { ws, state, agent };
  try {
    if (binding.phase === 'opening') await readCodeReviewSource(service, context, unit.baselineStamp);
    else await readDevelopmentEvidence(service, context, task);
    return directory === currentLocalReviewDirectory(service, agent) && reviewerIndependent(service, ws, task, policy, agent.id, state);
  } catch (error) {
    if (!(error instanceof HubError)) throw error;
    return false;
  }
}

function completeWorkspaceReview(c, assignment, at) {
  if (!assignment) return;
  transitionReview(c.state, assignment.id, 'done', at);
}

function reviewView(service, ws, state, task) {
  const row = task.delegatedReview;
  if (developmentCoverageOf(task)) return delegatedAdmissionView(state, task);
  if (isDelegatedCompletion(task)) {
    const receipt = task.result.delegatedReviewReceipt;
    return { state: 'passed', reason: null, reasonLabel: null, admissionVersion: row?.admissionVersion || receipt.policyVersion,
      policyVersion: receipt.policyVersion, criteriaVersion: receipt.criteriaVersion, submissionVersion: receipt.submissionVersion };
  }
  if (!row) return null;
  const policy = delegatedPolicyForTask(state, task);
  const criteria = currentCriteria(policy, task, state);
  const submission = task.status === 'review' ? row.submission : null;
  const reviewVersion = task.status === 'review' && positive(task.result?.submissionVersion) ? task.result.submissionVersion : 0;
  const featureAcceptance = codeLane(task) ? developmentAcceptanceView(state, task) : null;
  const primary = codeLane(task) && developmentPrimaryForMember(state, task);
  const versions = { admissionVersion: row.admissionVersion || null,
    ...(codeLane(task) ? { lane: 'development', ...(featureAcceptance ? { featureAcceptance } : {}), ...(primary ? { memberOfFeature: true } : {}) } : {}),
    ...(isWorkspaceReviewPolicy(policy) ? { workspaceMode: true } : {}),
    policyVersion: row.admissionVersion || null,
    criteriaVersion: submission?.criteriaVersion || criteria?.version || 0, submissionVersion: reviewVersion };
  const pendingDispatch = isWorkspaceReviewPolicy(policy) && waitingWorkspaceReview(service, ws, state, task);
  if (pendingDispatch) {
    const bookings = reviewReservations(state);
    const current = bookings.find((entry) => entry.taskId === task.id && entry.phase === pendingDispatch.phase
      && entry.key === pendingDispatch.key && entry.generation === pendingDispatch.generation && !['done', 'closed'].includes(entry.status));
    const olderAttempt = bookings.some((entry) => entry.taskId === task.id && !['done', 'closed'].includes(entry.status));
    const stopped = bookings.some((entry) => entry.taskId === task.id && entry.phase === pendingDispatch.phase
      && entry.key === pendingDispatch.key && ['done', 'closed'].includes(entry.status) && entry.neverSent !== true);
    const dispatchLabels = {
      reserved: '已预留评审席位，尚未投递。', sending: '评审派发结果待确认；系统不会重复发送。',
      unknown: '评审派发结果待确认；系统不会重复发送。', queued: '评审通知已入队，等待接收会话确认。',
      running: '独立会话已确认接收本版评审。', received: '本次接收未获得评审资格，等待释放席位。',
    };
    versions.dispatchReasonLabel = current ? dispatchLabels[current.status]
      : olderAttempt ? '旧阶段或旧稿仍占用评审席位；当前版本尚未派发。'
        : stopped ? '本版评审已结束但未完成核对。请协调会话核对后重提，或保留人工。'
          : bookings.filter((entry) => !['done', 'closed'].includes(entry.status)).length >= 2 ? '评审名额已满，等待可用席位。'
            : '等待有权限且未参与本功能的空闲会话；不会自动新建会话。';
  }
  const reason = activeReason(state, task) || (task.status === 'review'
    ? submissionReason(service, ws, task, policy, submission, state)
    : task.startedAt && !positive(row.firstStart?.criteriaVersion) ? 'start-unconfirmed' : null);
  if (reason === 'development-member-only' && primary && ['unclaimed', 'assigned'].includes(task.status) && !task.startedAt) {
    const opening = currentCriteria(policy, primary, state);
    const waiting = !opening ? 'criteria-missing' : !independentConfirmation(service, { ws, state }, primary, policy, opening) ? 'criteria-unconfirmed' : null;
    return { state: 'eligible', reason: waiting, reasonLabel: waiting ? LABELS.get(waiting) : LABELS.get(reason), ...versions };
  }
  if (reason) return { state: codeLane(task) && DEVELOPMENT_WAIT.has(reason)
    && !(isWorkspaceReviewPolicy(policy) && reason === 'development-unit-missing') ? 'eligible' : 'manual',
    reason, reasonLabel: reasonLabel(state, task, reason), ...versions };
  if (task.status !== 'review') {
    const waiting = !criteria ? 'criteria-missing' : !independentConfirmation(service, { ws, state }, task, policy, criteria) ? 'criteria-unconfirmed' : null;
    return { state: 'eligible', reason: waiting, reasonLabel: waiting ? LABELS.get(waiting) : null, ...versions };
  }
  if (activeClaim(service, ws, task, policy, submission, state)) return { state: 'claimed', reason: null, reasonLabel: null, ...versions };
  const decision = submission.outcome?.decision;
  return decision === 'changes_requested' || decision === 'insufficient_evidence'
    ? { state: decision, reason: decision, reasonLabel: LABELS.get(decision),
      ...(codeLane(task) ? {} : { outcomeComment: text(submission.outcome.comment) }), ...versions }
    : { state: 'queued', reason: null, reasonLabel: null, ...versions };
}

export function delegatedReviewView(service, state, task) {
  if (!task?.delegatedReview && !isDelegatedCompletion(task)) return null;
  return reviewView(service, appWorkspace(service, state), state, task);
}

function taskMetadata(service, c, task) {
  return { id: task.id, title: task.title, type: task.type, status: task.status, requirementId: task.requirementId || null,
    delegatedReview: reviewView(service, c.ws, c.state, task) };
}

function inlineEvidence(result) {
  const lateEvidence = Array.isArray(result.lateEvidence) ? result.lateEvidence
    .map((entry) => ({ id: text(entry?.id), content: text(entry?.content), addedAt: text(entry?.addedAt) })) : [];
  return { summary: text(result.summary), tests: text(result.tests), lateEvidence };
}

function evidenceKey(c, task, submission, claim, evidence) {
  // The claim token is never projected. Keys from another reviewer, another
  // claim, another submission or a pre-supplement evidence view won't match.
  return fingerprint([claim.token, c.ws.id, task.id, submission.policyVersion, submission.version,
    submission.criteriaVersion, claim.version, claim.sessionId, submission.inlineFingerprint, evidence,
    ...(codeLane(task) ? [submission.unitKey, submission.groupEvidence] : [])]);
}

function observation(service, c, task, policy, { includeEvidence = false, code = null } = {}) {
  const metadata = taskMetadata(service, c, task);
  const view = metadata.delegatedReview;
  const criteria = view?.state === 'eligible' ? currentCriteria(policy, task, c.state) : null;
  const submission = ['claimed', 'queued', 'changes_requested', 'insufficient_evidence'].includes(view?.state)
    ? task.delegatedReview.submission : null;
  const active = submission && activeClaim(service, c.ws, task, policy, submission, c.state);
  const claim = active?.sessionId === c.agent.id ? active : null;
  const verification = includeEvidence && claim ? externalReason(c.ws, task) : null;
  if (verification) throw fail(verification, reasonLabel(c.state, task, verification));
  const evidence = includeEvidence && claim ? reviewEvidence(task, code) : null;
  const unit = codeLane(task) ? developmentUnitFor(c.state, task.id) : null;
  const developmentScope = unit && unit.members.every(({ id }) => {
    const member = c.state.tasks.find((entry) => entry.id === id);
    return member && readable(service, member, c.agent.id);
  }) ? { version: unit.revision, expectedToken: developmentDecisionToken(unit), impact: unit.impact, baseline: unit.baseline,
    ...(unit.projectId ? { projectId: unit.projectId, operations: structuredClone(unit.operations),
      manualExceptions: projectScopeForDevelopment(policy, task, unit)?.manualExceptions || [] } : {}),
    chainIds: [...unit.chainIds], memberIds: unit.members.map(({ id }) => id), verificationPlan: { ...unit.verificationPlan } } : null;
  return { task: metadata, criteriaVersion: view?.criteriaVersion || 0, submissionVersion: view?.submissionVersion || 0,
    ...(codeLane(task) && coordinatorEligible(service, c.state, task, c.agent.id)
      ? { criteriaHeadVersion: task.delegatedReview?.criteria?.version ?? 0 } : {}),
    ...(isWorkspaceReviewPolicy(policy) && coordinatorEligible(service, c.state, task, c.agent.id)
      ? { developmentProjects: workspaceReviewProjects(policy) } : {}),
    criteria: criteriaCopy(submission?.criteria || criteria?.items || []),
    claimVersion: claim?.version || 0,
    criteriaConfirmed: Boolean(claim?.confirmedAt || (criteria?.confirmation?.sessionId === c.agent.id && view?.reason !== 'criteria-unconfirmed')),
    scope: evidence ? inlineScope(task.result) : null, ...(codeLane(task) ? { developmentScope } : {}),
    evidence, evidenceKey: evidence ? evidenceKey(c, task, submission, claim, evidence) : null };
}

function reviewEvidence(task, code) {
  const evidence = inlineEvidence(task.result);
  if (codeLane(task)) {
    if (!code) throw fail('development-evidence-missing', LABELS.get('development-evidence-missing'));
    evidence.code = { base: code.stamp.base, head: code.stamp.head, fingerprint: code.stamp.fingerprint, files: code.files };
    evidence.development = code.development;
  }
  return evidence;
}

async function readDevelopmentEvidence(service, c, task) {
  try {
    const { state, ws } = c;
    const policy = developmentPolicyOf(state);
    const unit = developmentUnitFor(state, task.id);
    const code = await readCodeReviewSource(service, c, task.delegatedReview.codeEvidence.stamp);
    const development = unit && groupEvidence(state, service, ws, task, policy, unit, code.stamp.head);
    if (!development || fingerprint(development) !== task.delegatedReview.submission?.groupEvidence) {
      throw fail('development-members-pending', LABELS.get('development-members-pending'));
    }
    return { ...code, development };
  }
  catch (error) {
    if (!(error instanceof HubError)) throw error;
    throw fail('development-evidence-missing', LABELS.get('development-evidence-missing'));
  }
}

function assertEditable(state, task) {
  if (!EDITABLE.has(task.status)) throw fail('criteria-locked', '准则已冻结；须先沿原流程撤回或退回修改。');
  if (task.startedAt && !positive(task.delegatedReview?.firstStart?.criteriaVersion)) {
    throw fail('start-unconfirmed', reasonLabel(state, task, 'start-unconfirmed'));
  }
}

function assertReviewer(service, c, task, policy) {
  if (!currentAgentHeader(service, c) || !reviewerEligible(service, c.ws, task, policy, c.agent?.id, c.state)) {
    throw fail('reviewer-required', '仅本工作区合资格、可读该任务且与执行独立的评审会话可操作。', 403);
  }
}

function assertActive(state, task) {
  const reason = activeReason(state, task);
  if (reason) throw fail(reason, reasonLabel(state, task, reason));
}

function assertReview(service, c, task, policy) {
  if (task.status !== 'review') throw fail('no-current-submission', '此任务没有当前待评稿。请重新查看。');
  assertActive(c.state, task);
  const submission = task.delegatedReview.submission;
  const reason = submissionReason(service, c.ws, task, policy, submission, c.state) || externalReason(c.ws, task);
  if (reason) throw fail(reason, reasonLabel(c.state, task, reason));
  if (c.payload.submission_version !== submission.version || c.payload.criteria_version !== submission.criteriaVersion) {
    throw fail('stale-review', '提交或准则版次已变化，请重新读取。');
  }
  return submission;
}

function assertClaim(service, c, task, policy, submission) {
  const claim = activeClaim(service, c.ws, task, policy, submission, c.state);
  if (!claim || claim.sessionId !== c.agent.id || c.payload.claim_version !== claim.version) {
    throw fail('stale-claim', '接单已变化，请重新核对当前接单和版本。');
  }
  return claim;
}

function logReview(service, c, task, action, label, description) {
  return service.log(c.state, c, { type: 'task', action: `delegated-review-${action}`, level: 'key',
    label: `委托评审 · ${label}`, title: `${task.id} ${label}`, description,
    taskId: task.id, requirementId: task.requirementId || undefined });
}

function additionalCriteria(items) {
  if (!Array.isArray(items) || items.length > 12) throw fail('invalid-criteria', '附加项应为数组，最多十二项。', 400);
  return Array.from(items, (item, index) => {
    const expect = trimmed(item?.expect);
    if (!expect || expect.length > 500 || !EVIDENCE.has(item?.evidence) || typeof item?.required !== 'boolean') {
      throw fail('invalid-criteria', '附加项须明确可观察预期、证据类型和是否必过。', 400);
    }
    return { id: `A${index + 1}`, expect, evidence: item.evidence, required: item.required };
  });
}

function reviewChecks(payload, criteria, evidence, passed) {
  const items = payload.checks ?? [];
  if (!Array.isArray(items) || items.length > 24) throw fail('invalid-checks', '请逐项填写核对记录。', 400);
  const targets = new Map(criteria.map((item) => [item.id, item]));
  const seen = new Set();
  const checks = Array.from(items, (item) => {
    const target = targets.get(item?.id);
    const note = trimmed(item?.note);
    if (!target || seen.has(target.id) || item.evidence !== target.evidence || !note || note.length > 1600) {
      throw fail('invalid-checks', '核对编号不能重复，必须指向当前准则及其指定证据，并写明所见。', 400);
    }
    // Supplementary material is visible and bound to the view, but is not
    // the verification evidence that the executor attached to this submission.
    const material = item.evidence === 'summary' ? trimmed(evidence.summary) : trimmed(evidence.tests);
    if (passed && !material) throw fail('evidence-missing', `准则 ${target.id} 没有可核对的指定材料。`);
    seen.add(target.id);
    return { id: target.id, evidence: item.evidence, note };
  });
  if (passed && criteria.some((item) => item.required && !seen.has(item.id))) {
    throw fail('required-checks-missing', '通过前须逐项核对全部必过项并记录实际所见。');
  }
  return checks;
}

function codeObservations(input, material) {
  const scope = trimmed(input?.scope);
  const success = trimmed(input?.success);
  const failure = trimmed(input?.failure);
  if ([scope, success, failure].some((item) => !item || item.length > 1600) || success === failure
    || !Array.isArray(input?.members) || input.members.length !== material.members.length) {
    throw fail('development-observation-missing', '通过前须记录实际影响、正常及异常验证和每个成员同版证据的观察。', 400);
  }
  const observedChainIds = Array.isArray(input?.observedChainIds) ? [...input.observedChainIds].sort() : [];
  if (input?.manualBoundary !== 'not_touched' || JSON.stringify(observedChainIds) !== JSON.stringify(material.chainIds)) {
    throw fail('development-observed-boundary', '实际链路不一致、触及人工底线或无法排除风险时不能通过。请报告需修改及边界发现。', 409);
  }
  const observedOperations = material.operations && normalizeWorkspaceReviewOperations(input?.observedOperations,
    material.operations.map(({ chainId, names }) => ({ id: chainId, operations: names })), material.chainIds);
  if (material.operations && (!observedOperations || JSON.stringify(observedOperations) !== JSON.stringify(material.operations))) {
    throw fail('development-observed-boundary', '实际操作和本次获准的业务操作不一致，不能通过。', 409);
  }
  const pending = new Set(material.members.map(({ id }) => id));
  const members = Array.from(input.members, (item) => {
    const note = trimmed(item?.note);
    if (!pending.delete(item?.id) || !note || note.length > 1600) {
      throw fail('development-observation-missing', '成员观察必须对应当前冻结的功能成员且不能重复。', 400);
    }
    return { id: item.id, note };
  });
  return { scope, success, failure, members, observedChainIds, manualBoundary: input.manualBoundary,
    ...(observedOperations ? { observedOperations } : {}) };
}

export async function runDelegatedReview(service, c, op) {
  if (!currentAgentHeader(service, c)) throw fail('session-required', '需要本工作区来源可核验的普通顶层会话。', 403);
  const sid = c.agent.id;
  const { state, payload: p } = c;
  if (op === 'list') {
    const policies = [delegatedPolicyOf(state), developmentPolicyOf(state)].filter((rule) => rule?.enabled);
    if (!policies.length) return { tasks: [] };
    if (!policies.some((rule) => isWorkspaceReviewPolicy(rule) || rule.reviewerSessionIds.includes(sid))) {
      throw fail('reviewer-required', '仅已安排的独立评审会话可查看委托队列。', 403);
    }
    const tasks = [];
    for (const submitted of [true, false]) {
      for (const task of state.tasks) {
        if ((task.status === 'review') !== submitted || !task.delegatedReview?.admissionVersion || activeReason(state, task)
          || !reviewerEligible(service, c.ws, task, delegatedPolicyForTask(state, task), sid, state)) continue;
        const metadata = taskMetadata(service, c, task);
        if (metadata.delegatedReview.state === 'manual') continue;
        const { outcomeComment, ...delegatedReview } = metadata.delegatedReview;
        tasks.push({ ...metadata, delegatedReview });
        if (tasks.length === MAX_LIST) return { tasks };
      }
    }
    return { tasks };
  }

  if (op === 'acknowledge_dispatch') {
    const booking = reviewReservations(state).find((entry) => entry.sessionId === sid && entry.requestId === p.request_id);
    if (!booking || !['sending', 'unknown', 'queued', 'running', 'received'].includes(booking.status)) {
      throw fail('stale-review-dispatch', '没有与本会话匹配的评审派发。', 409);
    }
    const current = state.tasks.find(({ id }) => id === booking.taskId);
    const policy = developmentPolicyOf(state);
    const binding = current && workspaceReviewBinding(state, current, policy);
    const retired = booking.status === 'received' || !binding || binding.key !== booking.key
      || binding.generation !== booking.generation || binding.phase !== booking.phase
      || !await checkWorkspaceReviewReader(service, c.ws, state, current, c.agent, binding);
    c.manageDelegated = true;
    const next = retired ? 'received' : 'running';
    if (booking.status !== next) transitionReview(state, booking.id, next, nowIso());
    else c.skipStateSave = true;
    // Receipt of the exact already-delivered notice remains useful after a
    // rotation. It is not permission to identify or review the retired task.
    if (retired) return { acknowledged: true, retired: true };
    return { acknowledged: true, taskId: current.id, phase: binding.phase };
  }

  const task = service.requireTask(state, p.id);
  if (!readable(service, task, sid)) throw fail('task-unreadable', '当前权限不能读取任务评审材料。', 403);
  const row = task.delegatedReview;
  const policy = delegatedPolicyForTask(state, task);
  if (op === 'propose_development_unit') {
    const assertCoordinator = () => {
      if (!currentAgentHeader(service, c) || !coordinatorEligible(service, state, task, sid)) {
        throw fail('coordinator-required', '只有该需求的当前协调会话可登记整功能范围。', 403);
      }
    };
    assertCoordinator();
    const { record, changed } = proposeDevelopmentUnit(state, policy, { ...p.unit, primaryTaskId: task.id });
    if (record.members.some(({ id }) => !readable(service, service.requireTask(state, id), sid))) {
      throw fail('task-unreadable', '不能登记当前会话无权查看的功能成员。', 403);
    }
    c.manageDelegated = true;
    if (changed) {
      const previous = developmentUnitFor(state, task.id);
      const { repository, anchor } = projectScopeForDevelopment(policy, task, record);
      let baseline;
      try { baseline = await captureCodeReviewSource(service, c, { repository, base: record.baseline, head: record.baseline }); }
      catch (error) {
        if (!(error instanceof HubError)) throw error;
        throw fail('development-baseline-unverified', '整功能开工前须能在已授权的仓库核对固定基线。');
      }
      assertCoordinator();
      if (baseline.files.length || (isWorkspaceReviewPolicy(policy) && !sameWorkspaceReviewAnchor(anchor, baseline.stamp))
        || (previous && !sameCodeRepository(previous.baselineStamp, baseline.stamp))) {
        throw fail('development-baseline-unverified', '基线仓库已变化，不能沿用旧功能范围。');
      }
      record.baselineStamp = baseline.stamp;
      state.delegatedReviewPolicies = [...state.delegatedReviewPolicies.filter(({ id }) => id !== record.id), record];
      if (isWorkspaceReviewPolicy(policy)) {
        // Registering the concrete unit, not just a generic class checkbox,
        // takes it out of ordinary automatic execution routing.
        for (const { id } of record.members) {
          const member = service.requireTask(state, id);
          member.autoDispatch = false;
          member.allowSubagentDelegation = false;
        }
      }
      logReview(service, c, task, 'unit-proposed', '已登记整功能范围', `影响范围第 ${record.revision} 版`);
    } else c.skipStateSave = true;
    beforeCommit(c, assertCoordinator);
    return { task: taskMetadata(service, c, task), unit: developmentUnitView(record), unchanged: !changed };
  }
  if (op === 'read') {
    if (!coordinatorEligible(service, state, task, sid)) assertReviewer(service, c, task, policy);
    let code = null;
    if (codeLane(task) && task.status === 'review' && !activeReason(state, task)
      && !submissionReason(service, c.ws, task, policy, row.submission, state)
      && activeClaim(service, c.ws, task, policy, row.submission, state)?.sessionId === sid) {
      assertReviewer(service, c, task, policy);
      code = await readDevelopmentEvidence(service, c, task);
      assertReviewer(service, c, task, policy);
    }
    return observation(service, c, task, policy, { includeEvidence: true, code });
  }
  c.manageDelegated = true;
  assertActive(state, task);

  if (op === 'propose_criteria') {
    const assertCoordinator = () => {
      if (!currentAgentHeader(service, c) || !coordinatorEligible(service, state, task, sid)) {
        throw fail('coordinator-required', '只有该需求的当前协调会话能设置附加评审准则。', 403);
      }
    };
    assertCoordinator();
    assertEditable(state, task);
    const prior = row.criteria?.version ?? 0;
    if (p.expected_criteria_version !== prior || !positive(prior + 1)) throw fail('stale-criteria', '准则版次已变化，请重新读取。');
    row.criteria = { version: prior + 1, items: [...criteriaCopy(policy.hardRules), ...additionalCriteria(p.items)],
      proposedBySessionId: sid, confirmation: null,
      ...(codeLane(task) ? { unitKey: developmentDecisionToken(developmentUnitFor(state, task.id)) } : {}) };
    task.updatedAt = nowIso();
    beforeCommit(c, () => { assertActive(state, task); assertCoordinator(); });
    logReview(service, c, task, 'criteria-proposed', '已设置评审准则', `准则第 ${row.criteria.version} 版`);
    return observation(service, c, task, policy);
  }

  assertReviewer(service, c, task, policy);
  const assignment = isWorkspaceReviewPolicy(policy) ? currentReviewAssignment(state, task, policy, sid) : null;
  if (op === 'confirm_criteria' && task.status !== 'review') {
    assertEditable(state, task);
    const criteria = currentCriteria(policy, task, state);
    if (!criteria || p.criteria_version !== criteria.version || p.submission_version !== 0 || p.claim_version !== 0) {
      throw fail('stale-criteria', '请在确认开工准则时明确指定当前准则版次，并将提交版次和接单版次均设为 0。');
    }
    if (codeLane(task) && p.development_unit_key !== criteria.unitKey) {
      throw fail('stale-development-unit', '请先读取整功能的影响与成员，再按所见范围确认准则。');
    }
    if (assignment && !await checkWorkspaceReviewReader(service, c.ws, state, task, c.agent, assignment)) {
      throw fail('development-baseline-unverified', '评审会话已不能核对当前项目基线，不保存开工确认。');
    }
    beforeCommit(c, () => { assertActive(state, task); assertReviewer(service, c, task, policy); completeWorkspaceReview(c, assignment, nowIso()); });
    if (criteria.confirmation?.sessionId === sid) return { ...observation(service, c, task, policy), already: true };
    const at = nowIso();
    criteria.confirmation = { version: criteria.version, sessionId: sid, at, ...(assignment ? { reviewRequestId: assignment.requestId } : {}) };
    if (codeLane(task)) recordDevelopmentResume(state, task, criteria);
    task.updatedAt = at;
    logReview(service, c, task, 'criteria-confirmed', '已确认开工准则', `准则第 ${criteria.version} 版`);
    return observation(service, c, task, policy);
  }

  const submission = assertReview(service, c, task, policy);
  const finalReviewCheck = (reviewingTask = task) => {
    assertReviewer(service, c, reviewingTask, policy);
    if (assertReview(service, c, reviewingTask, policy) !== submission) throw fail('stale-review', '待评稿已变化。');
  };
  if (op === 'claim') {
    const existing = activeClaim(service, c.ws, task, policy, submission, state);
    if (existing && existing.sessionId !== sid) throw fail('claimed', '此稿已有有效接单，须先释放。');
    if (codeLane(task)) {
      await readDevelopmentEvidence(service, c, task);
      finalReviewCheck();
    }
    if (existing?.sessionId === sid) {
      beforeCommit(c, finalReviewCheck);
      return { ...observation(service, c, task, policy), already: true };
    }
    const version = submission.lastClaimVersion + 1;
    if (!positive(version)) throw fail('stale-claim', '接单版次无效，请联系用户处理。');
    submission.lastClaimVersion = version;
    submission.claim = { version, sessionId: sid, token: randomUUID(), confirmedAt: null };
    submission.outcome = null;
    task.updatedAt = nowIso();
    beforeCommit(c, finalReviewCheck);
    logReview(service, c, task, 'claimed', '独立评审已接单', `提交第 ${submission.version} 稿`);
    return observation(service, c, task, policy);
  }

  const claim = assertClaim(service, c, task, policy, submission);
  if (op === 'release') {
    submission.claim = null;
    task.updatedAt = nowIso();
    beforeCommit(c, () => { finalReviewCheck(); completeWorkspaceReview(c, assignment, nowIso()); });
    logReview(service, c, task, 'released', '独立评审已释放接单', `提交第 ${submission.version} 稿`);
    return observation(service, c, task, policy);
  }
  if (op === 'confirm_criteria') {
    beforeCommit(c, () => { finalReviewCheck(); assertClaim(service, c, task, policy, submission); });
    if (claim.confirmedAt) return { ...observation(service, c, task, policy), already: true };
    claim.confirmedAt = nowIso();
    task.updatedAt = claim.confirmedAt;
    logReview(service, c, task, 'criteria-confirmed', '接单人已确认冻结准则', `提交第 ${submission.version} 稿 · 准则第 ${submission.criteriaVersion} 版`);
    return observation(service, c, task, policy);
  }
  if (op !== 'decide' || !DECISIONS.has(p.decision)) throw fail('invalid-decision', '需要明确选择通过、需修改或证据不足。', 400);

  const code = codeLane(task) ? await readDevelopmentEvidence(service, c, task) : null;
  if (code) finalReviewCheck();
  const evidence = reviewEvidence(task, code);
  const key = evidenceKey(c, task, submission, claim, evidence);
  if (p.evidence_key !== key) throw fail('stale-evidence', '评审材料或接单已变化，请重新读取该稿的证据。');
  const passed = p.decision === 'passed';
  if (passed && !claim.confirmedAt) throw fail('criteria-unconfirmed', '通过前，实际接单人须重新确认本稿冻结准则。');
  const comment = trimmed(p.comment);
  if ((!passed && !comment) || comment.length > 3000) throw fail('comment-required', '请说明需修改或缺证的原因（最多 3000 字）。', 400);
  const checks = reviewChecks(p, submission.criteria, evidence, passed);
  const developmentObservations = passed && code ? codeObservations(p.code_observations, evidence.development) : null;
  const boundaryFinding = p.development_finding;
  if (boundaryFinding !== undefined && (!code || passed || !['scope_changed', 'manual_boundary', 'unclear'].includes(boundaryFinding))) {
    throw fail('invalid-development-finding', '只有不通过的开发评审可报告实际影响越界或人工风险。', 400);
  }
  const at = nowIso();
  const observedRefs = { inlineFingerprint: submission.inlineFingerprint, supplementIds: evidence.lateEvidence.map((entry) => entry.id),
    ...(code ? { code: { fingerprint: code.stamp.fingerprint, scopeVersion: evidence.development.scopeVersion, members: evidence.development.members.length,
      groupFingerprint: submission.groupEvidence } } : {}) };
  if (!passed) {
    submission.claim = null;
    submission.outcome = { decision: p.decision, comment, at, claimVersion: claim.version, evidenceKey: key, observedRefs };
    task.updatedAt = at;
    beforeCommit(c, () => { finalReviewCheck(); completeWorkspaceReview(c, assignment, at); });
    if (boundaryFinding) beforeCommit(c, () => {
      row.observedBoundary = { scopeVersion: evidence.development.scopeVersion, finding: boundaryFinding,
        submissionVersion: submission.version, reviewerSessionId: sid, at };
    });
    logReview(service, c, task, p.decision.replaceAll('_', '-'), p.decision === 'changes_requested' ? '独立评审需修改' : '独立评审证据不足',
      code ? '详细意见保存在受限评审材料中。' : comment);
    return observation(service, c, task, policy);
  }

  const actorLabel = c.actor?.kind === 'agent' && c.actor.sessionId === sid ? trimmed(c.actor.label) : '';
  const receipt = { source: 'delegated', submissionVersion: submission.version, policyVersion: submission.policyVersion,
    criteriaVersion: submission.criteriaVersion, reviewerSessionId: sid, reviewerLabel: actorLabel || `会话 ${sid.replace(/^session-/, '').slice(0, 8)}`,
    at, criteria: criteriaCopy(submission.criteria), checks: code ? checks.map(({ id, evidence }) => ({ id, evidence })) : checks, evidenceKey: key, observedRefs };
  task.result.delegatedReviewReceipt = receipt;
  task.status = 'done';
  task.completedAt = at;
  task.lastProgressAt = at;
  task.nextStep = null;
  task.updatedAt = at;
  service.completeNodes(task);
  const event = logReview(service, c, task, 'passed', '独立评审验收通过', `提交第 ${submission.version} 稿 · 准则第 ${submission.criteriaVersion} 版`);
  const requirement = state.requirements.find((req) => req.id === task.requirementId);
  service.createInboxMessage(c, { kind: 'delegated-review', event: 'delegated-review-passed', source: 'delegated',
    title: `${task.id} 独立评审验收通过：${task.title}`, summary: '已归集为独立评审通过，未记录用户验收签收。',
    requirementId: task.requirementId, taskId: task.id, coordinatorSessionId: service.requirementCoordinatorId(requirement),
    sourceEventId: event?.id });
  beforeCommit(c, () => {
    // Validate the exact review-to-done transition without treating our own
    // staged completion as a closed-input error. No external effect here.
    const reviewing = { ...task, status: 'review' };
    finalReviewCheck(reviewing);
    const currentClaim = assertClaim(service, c, reviewing, policy, submission);
    if (!isDelegatedCompletion(task) || task.result.delegatedReviewReceipt !== receipt || !currentClaim.confirmedAt
      || evidenceKey(c, task, submission, currentClaim, reviewEvidence(task, code)) !== key) {
      throw fail('stale-evidence', '归集前证据或评审确认已变化，请重新读取。');
    }
    submission.claim = null;
    submission.outcome = { decision: 'passed', at, observedRefs };
    completeWorkspaceReview(c, assignment, at);
    if (developmentObservations) {
      const members = evidence.development.members.map(({ id, submissionVersion, fixedFingerprint }) => ({ id, submissionVersion, fixedFingerprint }));
      // Reopening or writing a later submission may replace row.submission, but
      // not the private audit of what the earlier formal receipt covered.
      const history = task.delegatedReview.developmentReceiptHistory || [];
      if (history.some((item) => item.submissionVersion === receipt.submissionVersion)) {
        throw fail('stale-review', '此提交的功能评审回执已保存。');
      }
      task.delegatedReview.developmentReceiptHistory = [...history, {
        submissionVersion: receipt.submissionVersion, criteriaVersion: receipt.criteriaVersion, at,
        reviewerSessionId: receipt.reviewerSessionId, unitKey: submission.unitKey, observedRefs,
        fixedCode: { base: code.stamp.base, head: code.stamp.head, fingerprint: code.stamp.fingerprint },
        scope: { version: evidence.development.scopeVersion, impact: evidence.development.impact,
          chainIds: evidence.development.chainIds, verificationPlan: evidence.development.verificationPlan,
          ...(evidence.development.operations ? { operations: evidence.development.operations, manualExceptions: evidence.development.manualExceptions } : {}) },
        verification: evidence.development.verification, observations: developmentObservations, checks, members,
      }];
      completeReviewedDevelopmentMembers(service, c, task, members, at);
    }
  });
  return { ...observation(service, c, task, policy), receipt: structuredClone(receipt) };
}
