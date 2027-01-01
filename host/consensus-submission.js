const RECOVER_SUBMISSION = '请显式撤回或退回修改，发布新稿并重新复核后再提交。';

export function isPositiveVersion(value) {
  return Number.isSafeInteger(value) && value > 0;
}

export function makeConsensusBinding(consensus) {
  if (!consensus.required) return { required: false };
  return {
    required: true,
    draftId: consensus.draft.id,
    draftVersion: consensus.draft.version,
    draftLabel: consensus.draft.label,
    approvals: consensus.latestReviews
      .filter((review) => review.decision === 'agree' && review.explicitDraft)
      .map((review) => ({ id: review.id, reviewerLabel: review.reviewerLabel, reviewedAt: review.createdAt })),
  };
}

// A legacy task may have had consensus disabled while it was already in review.
// Its retained draft/reviews aren't proof of what was submitted.
export function consensusSubmissionInfo(task, required, draft) {
  const result = task.result;
  const binding = result && result.consensusBinding;
  const hasBinding = result && Object.hasOwn(result, 'consensusBinding');
  const unverified = () => ({
    state: 'unverifiable',
    blocker: `无法核对这次提交绑定的共识稿件。${RECOVER_SUBMISSION}`,
  });
  if (!hasBinding) {
    const raw = task.consensus;
    return required || raw?.draft || (Array.isArray(raw?.reviews) && raw.reviews.length)
      ? unverified() : { state: 'not_required' };
  }
  if (binding?.required === false && !required) return { state: 'not_required' };
  if (binding?.required !== true || !required || !draft
      || !isPositiveVersion(binding.draftVersion) || binding.draftVersion !== draft.version
      || typeof binding.draftId !== 'string' || !binding.draftId.trim() || binding.draftId !== draft.id
      || !Array.isArray(binding.approvals) || !binding.approvals.length
      || !binding.approvals.every((review) => typeof review?.id === 'string' && review.id.trim()
          && typeof review.reviewedAt === 'string' && review.reviewedAt.trim())) {
    return unverified();
  }
  return {
    state: 'bound',
    draft: { id: binding.draftId, version: binding.draftVersion, label: binding.draftLabel || binding.draftId },
    approvals: binding.approvals.map((review) => ({ ...review })),
  };
}
