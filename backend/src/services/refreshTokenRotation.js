/** Revoke every active token in a family when a previously rotated token reappears. */
export async function revokeFamilyIfPreviouslyUsed(RefreshSession, tokenHash, now = new Date()) {
  const reused = await RefreshSession.findOne({ previousHashes: tokenHash });
  if (!reused) return false;
  await RefreshSession.updateMany(
    { familyId: reused.familyId, revokedAt: null },
    { $set: { revokedAt: now } },
  );
  return true;
}

/** Compare-and-swap miss may mean a concurrent refresh already consumed this token. */
export async function rotateRefreshToken(RefreshSession, { sessionId, tokenHash, nextTokenHash, now = new Date(), nextExpiry }) {
  const rotated = await RefreshSession.updateOne(
    { _id: sessionId, tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    {
      $set: { tokenHash: nextTokenHash, expiresAt: nextExpiry },
      $push: { previousHashes: { $each: [tokenHash], $slice: -10 } },
    },
  );
  if (rotated.modifiedCount === 1) return { rotated: true, reuseDetected: false };
  return { rotated: false, reuseDetected: await revokeFamilyIfPreviouslyUsed(RefreshSession, tokenHash, now) };
}
