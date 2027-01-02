import { createHash, randomUUID } from 'node:crypto';
import { HubError, nowIso } from './constants.js';
import { collectedDelegatedReceipt, delegatedAdmissionReason, delegatedAdmissionView, delegatedPolicyOf, trustedOrdinarySession } from './delegated-policy.js';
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
]);

const positive = (value) => Number.isSafeInteger(value) && value > 0;
const text = (value) => typeof value === 'string' ? value : '';
const trimmed = (value) => text(value).trim();
const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (code, message, status = 409) => new HubError(message, `delegated-review/${code}`, status);
const criteriaCopy = (items) => items.map(({ id, expect, evidence, required }) => ({ id, expect, evidence, required }));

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

function reviewerEligible(service, ws, task, policy, sid) {
  if (!policy?.reviewerSessionIds.includes(sid) || !readable(service, task, sid)
    || !trustedOrdinarySession(service, ws, sid)) return false;
  const history = task.delegatedReview?.executorSessionIds;
  if (!Array.isArray(history)) return false;
  const executors = new Set([...history, task.executor?.sessionId, task.executor?.parentSessionId].filter(Boolean));
  if (executors.has(sid) || task.delegatedReview.criteria?.proposedBySessionId === sid || task.result?.submittedBySessionId === sid
    || (Array.isArray(task.submissions) && task.submissions.some((old) => old?.submittedBySessionId === sid))) return false;
  // If a past execution identity cannot be established as an independent
  // ordinary session, we cannot rule out that this reviewer is in its tree.
  return [...executors].every((id) => trustedOrdinarySession(service, ws, id));
}

function coordinatorEligible(service, state, task, sid) {
  const req = state.requirements.find((row) => row.id === task.requirementId);
  return Boolean(req && !req.archivedAt && service.requirementCoordinatorId(req) === sid && readable(service, task, sid));
}

function activeReason(state, task) {
  return delegatedAdmissionReason(state, task)
    || ((task.consensus?.required === true || (task.status === 'review' && task.result?.consensusBinding?.required === true))
      ? 'consensus-required' : null)
    || (task.status === 'review' && task.blocked ? 'blocked' : null);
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

function currentCriteria(policy, record) {
  const row = record?.criteria;
  return positive(row?.version) && criteriaMatch(policy, row.items) ? row : null;
}

function independentConfirmation(service, c, task, policy, criteria) {
  const row = criteria?.confirmation;
  return row?.version === criteria?.version && row?.at && reviewerEligible(service, c.ws, task, policy, row.sessionId) ? row : null;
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

export function requiresDelegatedClaimChoice(state, task) {
  return !task.startedAt && ['unclaimed', 'assigned'].includes(task.status) && !activeReason(state, task);
}

function confirmPreservedClaim(service, c, task) {
  if (task.executor?.kind !== 'session') throw cannotPreserveClaim();
  const policy = delegatedPolicyOf(c.state);
  const criteria = currentCriteria(policy, task.delegatedReview);
  const confirmation = !activeReason(c.state, task) && trustedOrdinarySession(service, c.ws, task.executor.sessionId)
    && independentConfirmation(service, c, task, policy, criteria);
  if (!confirmation) throw cannotPreserveClaim();
  return confirmation;
}

export function assertPreservedDelegatedClaim(service, c, task) {
  const confirmation = confirmPreservedClaim(service, c, task);
  const start = task.delegatedReview.firstStart;
  if (start?.criteriaVersion !== confirmation.version || start.confirmation?.sessionId !== confirmation.sessionId) throw cannotPreserveClaim();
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
  const policy = delegatedPolicyOf(c.state);
  const confirmation = !activeReason(c.state, task)
    ? independentConfirmation(service, c, task, policy, currentCriteria(policy, row)) : null;
  // One first-start decision, even if work is later returned to the pool.
  row.firstStart = { at: nowIso(), criteriaVersion: confirmation?.version || null, confirmation: confirmation ? { ...confirmation } : null };
  c.manageDelegated = true;
  if (confirmation) beforeCommit(c, () => {
    if (activeReason(c.state, task) || !reviewerEligible(service, c.ws, task, policy, confirmation.sessionId)) {
      row.firstStart.criteriaVersion = null;
      row.firstStart.confirmation = null;
    }
  });
}

export function stageDelegatedSubmission(service, c, task) {
  const row = task.delegatedReview;
  const result = task.result;
  const version = result?.submissionVersion;
  if (!row?.admissionVersion || task.status !== 'review' || !positive(version) || row.submission?.version >= version) return;
  const policy = delegatedPolicyOf(c.state);
  const criteria = currentCriteria(policy, row);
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

export function isDelegatedCompletion(task) {
  return Boolean(collectedDelegatedReceipt(task));
}

function submissionReason(service, ws, task, policy, submission) {
  if (submission?.manualReason && submission.version === task.result?.submissionVersion) return submission.manualReason;
  const result = task.result;
  const current = currentCriteria(policy, task.delegatedReview);
  if (!submission || !current || !positive(submission.version) || submission.version !== result?.submissionVersion
    || submission.policyVersion !== policy?.version || submission.criteriaVersion !== current.version
    || !Number.isSafeInteger(submission.lastClaimVersion) || submission.lastClaimVersion < 0
    || !criteriaMatch(policy, submission.criteria) || fingerprint(submission.criteria) !== fingerprint(current.items)
    || !submission.submittedAt || submission.submittedAt !== result.submittedAt) return 'submission-unverified';
  if (!trustedSubmitter(service, ws, task, submission.submitterSessionId)) return 'submitter-unverified';
  return inlineReason(result) || (submission.inlineFingerprint !== inlineFingerprint(result) ? 'submission-unverified' : null);
}

function activeClaim(service, ws, task, policy, submission) {
  const claim = submission.claim;
  return claim && positive(claim.version) && claim.version === submission.lastClaimVersion && claim.token
    && reviewerEligible(service, ws, task, policy, claim.sessionId) ? claim : null;
}

function reviewView(service, ws, state, task) {
  const row = task.delegatedReview;
  if (isDelegatedCompletion(task)) {
    const receipt = task.result.delegatedReviewReceipt;
    return { state: 'passed', reason: null, reasonLabel: null, admissionVersion: row?.admissionVersion || receipt.policyVersion,
      policyVersion: receipt.policyVersion, criteriaVersion: receipt.criteriaVersion, submissionVersion: receipt.submissionVersion };
  }
  if (!row) return null;
  const policy = delegatedPolicyOf(state);
  const criteria = currentCriteria(policy, row);
  const submission = task.status === 'review' ? row.submission : null;
  const reviewVersion = task.status === 'review' && positive(task.result?.submissionVersion) ? task.result.submissionVersion : 0;
  const versions = { admissionVersion: row.admissionVersion || null,
    policyVersion: row.admissionVersion || null,
    criteriaVersion: submission?.criteriaVersion || criteria?.version || 0, submissionVersion: reviewVersion };
  const reason = activeReason(state, task) || (task.status === 'review'
    ? submissionReason(service, ws, task, policy, submission)
    : task.startedAt && !positive(row.firstStart?.criteriaVersion) ? 'start-unconfirmed' : null);
  if (reason) return { state: 'manual', reason, reasonLabel: reasonLabel(state, task, reason), ...versions };
  if (task.status !== 'review') {
    const waiting = !criteria ? 'criteria-missing' : !independentConfirmation(service, { ws }, task, policy, criteria) ? 'criteria-unconfirmed' : null;
    return { state: 'eligible', reason: waiting, reasonLabel: waiting ? LABELS.get(waiting) : null, ...versions };
  }
  if (activeClaim(service, ws, task, policy, submission)) return { state: 'claimed', reason: null, reasonLabel: null, ...versions };
  const decision = submission.outcome?.decision;
  return decision === 'changes_requested' || decision === 'insufficient_evidence'
    ? { state: decision, reason: decision, reasonLabel: LABELS.get(decision), outcomeComment: text(submission.outcome.comment), ...versions }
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
    submission.criteriaVersion, claim.version, claim.sessionId, submission.inlineFingerprint, evidence]);
}

function observation(service, c, task, policy, { includeEvidence = false } = {}) {
  const metadata = taskMetadata(service, c, task);
  const view = metadata.delegatedReview;
  const criteria = view?.state === 'eligible' ? currentCriteria(policy, task.delegatedReview) : null;
  const submission = ['claimed', 'queued', 'changes_requested', 'insufficient_evidence'].includes(view?.state)
    ? task.delegatedReview.submission : null;
  const active = submission && activeClaim(service, c.ws, task, policy, submission);
  const claim = active?.sessionId === c.agent.id ? active : null;
  const verification = includeEvidence && claim ? externalReason(c.ws, task) : null;
  if (verification) throw fail(verification, reasonLabel(c.state, task, verification));
  const evidence = includeEvidence && claim ? inlineEvidence(task.result) : null;
  return { task: metadata, criteriaVersion: view?.criteriaVersion || 0, submissionVersion: view?.submissionVersion || 0,
    criteria: criteriaCopy(submission?.criteria || criteria?.items || []),
    claimVersion: claim?.version || 0,
    criteriaConfirmed: Boolean(claim?.confirmedAt || (criteria?.confirmation?.sessionId === c.agent.id && view?.reason !== 'criteria-unconfirmed')),
    scope: evidence ? inlineScope(task.result) : null,
    evidence, evidenceKey: evidence ? evidenceKey(c, task, submission, claim, evidence) : null };
}

function assertEditable(state, task) {
  if (!EDITABLE.has(task.status)) throw fail('criteria-locked', '准则已冻结；须先沿原流程撤回或退回修改。');
  if (task.startedAt && !positive(task.delegatedReview?.firstStart?.criteriaVersion)) {
    throw fail('start-unconfirmed', reasonLabel(state, task, 'start-unconfirmed'));
  }
}

function assertReviewer(service, c, task, policy) {
  if (!currentAgentHeader(service, c) || !reviewerEligible(service, c.ws, task, policy, c.agent?.id)) {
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
  const reason = submissionReason(service, c.ws, task, policy, submission) || externalReason(c.ws, task);
  if (reason) throw fail(reason, reasonLabel(c.state, task, reason));
  if (c.payload.submission_version !== submission.version || c.payload.criteria_version !== submission.criteriaVersion) {
    throw fail('stale-review', '提交或准则版次已变化，请重新读取。');
  }
  return submission;
}

function assertClaim(service, c, task, policy, submission) {
  const claim = activeClaim(service, c.ws, task, policy, submission);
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

export function runDelegatedReview(service, c, op) {
  if (!currentAgentHeader(service, c)) throw fail('session-required', '需要本工作区来源可核验的普通顶层会话。', 403);
  const sid = c.agent.id;
  const { state, payload: p } = c;
  const policy = delegatedPolicyOf(state);
  if (op === 'list') {
    if (!policy?.enabled) return { tasks: [] };
    if (!policy.reviewerSessionIds.includes(sid)) throw fail('reviewer-required', '仅评审池内的合资格会话可查看委托队列。', 403);
    const tasks = [];
    for (const submitted of [true, false]) {
      for (const task of state.tasks) {
        if ((task.status === 'review') !== submitted || !task.delegatedReview?.admissionVersion || activeReason(state, task)
          || !reviewerEligible(service, c.ws, task, policy, sid)) continue;
        const metadata = taskMetadata(service, c, task);
        if (metadata.delegatedReview.state === 'manual') continue;
        const { outcomeComment, ...delegatedReview } = metadata.delegatedReview;
        tasks.push({ ...metadata, delegatedReview });
        if (tasks.length === MAX_LIST) return { tasks };
      }
    }
    return { tasks };
  }

  const task = service.requireTask(state, p.id);
  if (!readable(service, task, sid)) throw fail('task-unreadable', '当前权限不能读取任务评审材料。', 403);
  const row = task.delegatedReview;
  if (op === 'read') {
    if (!coordinatorEligible(service, state, task, sid)) assertReviewer(service, c, task, policy);
    return observation(service, c, task, policy, { includeEvidence: true });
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
      proposedBySessionId: sid, confirmation: null };
    task.updatedAt = nowIso();
    beforeCommit(c, () => { assertActive(state, task); assertCoordinator(); });
    logReview(service, c, task, 'criteria-proposed', '已设置评审准则', `准则第 ${row.criteria.version} 版`);
    return observation(service, c, task, policy);
  }

  assertReviewer(service, c, task, policy);
  if (op === 'confirm_criteria' && task.status !== 'review') {
    assertEditable(state, task);
    const criteria = currentCriteria(policy, row);
    if (!criteria || p.criteria_version !== criteria.version || p.submission_version !== 0 || p.claim_version !== 0) {
      throw fail('stale-criteria', '请在确认开工准则时明确指定当前准则版次，并将提交版次和接单版次均设为 0。');
    }
    beforeCommit(c, () => { assertActive(state, task); assertReviewer(service, c, task, policy); });
    if (criteria.confirmation?.sessionId === sid) return { ...observation(service, c, task, policy), already: true };
    const at = nowIso();
    criteria.confirmation = { version: criteria.version, sessionId: sid, at };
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
    const existing = activeClaim(service, c.ws, task, policy, submission);
    if (existing?.sessionId === sid) {
      beforeCommit(c, finalReviewCheck);
      return { ...observation(service, c, task, policy), already: true };
    }
    if (existing) throw fail('claimed', '此稿已有有效接单，须先释放。');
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
    beforeCommit(c, finalReviewCheck);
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

  const evidence = inlineEvidence(task.result);
  const key = evidenceKey(c, task, submission, claim, evidence);
  if (p.evidence_key !== key) throw fail('stale-evidence', '评审材料或接单已变化，请重新读取该稿的证据。');
  const passed = p.decision === 'passed';
  if (passed && !claim.confirmedAt) throw fail('criteria-unconfirmed', '通过前，实际接单人须重新确认本稿冻结准则。');
  const comment = trimmed(p.comment);
  if ((!passed && !comment) || comment.length > 3000) throw fail('comment-required', '请说明需修改或缺证的原因（最多 3000 字）。', 400);
  const checks = reviewChecks(p, submission.criteria, evidence, passed);
  const at = nowIso();
  const observedRefs = { inlineFingerprint: submission.inlineFingerprint, supplementIds: evidence.lateEvidence.map((entry) => entry.id) };
  if (!passed) {
    submission.claim = null;
    submission.outcome = { decision: p.decision, comment, at, claimVersion: claim.version, evidenceKey: key, observedRefs };
    task.updatedAt = at;
    beforeCommit(c, finalReviewCheck);
    logReview(service, c, task, p.decision.replaceAll('_', '-'), p.decision === 'changes_requested' ? '独立评审需修改' : '独立评审证据不足', comment);
    return observation(service, c, task, policy);
  }

  const actorLabel = c.actor?.kind === 'agent' && c.actor.sessionId === sid ? trimmed(c.actor.label) : '';
  const receipt = { source: 'delegated', submissionVersion: submission.version, policyVersion: submission.policyVersion,
    criteriaVersion: submission.criteriaVersion, reviewerSessionId: sid, reviewerLabel: actorLabel || `会话 ${sid.replace(/^session-/, '').slice(0, 8)}`,
    at, criteria: criteriaCopy(submission.criteria), checks, evidenceKey: key, observedRefs };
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
      || evidenceKey(c, task, submission, currentClaim, inlineEvidence(task.result)) !== key) {
      throw fail('stale-evidence', '归集前证据或评审确认已变化，请重新读取。');
    }
    submission.claim = null;
    submission.outcome = { decision: 'passed', at, observedRefs };
  });
  return { ...observation(service, c, task, policy), receipt: structuredClone(receipt) };
}
