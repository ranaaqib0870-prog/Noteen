/**
 * Premium Board entitlement rules.
 *
 * Pure client-side helpers only: never use these helpers as authorization.
 * The authoritative balance and match consumption must be enforced by
 * Supabase RPCs before this feature is enabled for real users.
 */

export const PREMIUM_BOARD_PRICE_PKR = 10;
export const PREMIUM_BOARD_MATCH_LIMIT = 4;

export function createPremiumBoardState({
  id,
  ownerId,
  matchesUsed = 0,
  completedRoomIds = [],
  status = "active"
}) {
  if (!id || !ownerId) throw new Error("A board id and owner id are required.");
  const safeUsed = Math.max(0, Math.min(PREMIUM_BOARD_MATCH_LIMIT, Number(matchesUsed) || 0));
  const safeRooms = Array.isArray(completedRoomIds)
    ? [...new Set(completedRoomIds.filter((value) => typeof value === "string" && value))]
    : [];

  return {
    id,
    ownerId,
    pricePkr: PREMIUM_BOARD_PRICE_PKR,
    matchLimit: PREMIUM_BOARD_MATCH_LIMIT,
    matchesUsed: Math.max(safeUsed, Math.min(PREMIUM_BOARD_MATCH_LIMIT, safeRooms.length)),
    completedRoomIds: safeRooms,
    status: status === "active" ? "active" : "expired"
  };
}

export function getPremiumBoardStatus(board, userId) {
  if (!board || board.status !== "active") {
    return { active: false, owner: false, matchesRemaining: 0, canPlay: false, reason: "expired" };
  }

  const used = Math.max(0, Math.min(PREMIUM_BOARD_MATCH_LIMIT, Number(board.matchesUsed) || 0));
  const remaining = Math.max(0, PREMIUM_BOARD_MATCH_LIMIT - used);
  const owner = Boolean(userId && board.ownerId === userId);

  return {
    active: remaining > 0,
    owner,
    matchesRemaining: remaining,
    canPlay: remaining > 0,
    reason: remaining > 0 ? null : "matches_exhausted"
  };
}

/**
 * Apply a naturally completed match once. The caller must only invoke this
 * after the trusted server confirms a natural finish. Abandoned/forfeited
 * rooms must not consume a match.
 */
export function recordCompletedPremiumMatch(board, roomId, { naturalFinish = false } = {}) {
  if (!board || board.status !== "active") return board;
  if (!naturalFinish || typeof roomId !== "string" || !roomId) return board;

  const completedRoomIds = Array.isArray(board.completedRoomIds) ? board.completedRoomIds : [];
  if (completedRoomIds.includes(roomId)) return board;

  const nextUsed = Math.min(PREMIUM_BOARD_MATCH_LIMIT, (Number(board.matchesUsed) || 0) + 1);
  return {
    ...board,
    matchesUsed: nextUsed,
    completedRoomIds: [...completedRoomIds, roomId],
    status: nextUsed >= PREMIUM_BOARD_MATCH_LIMIT ? "expired" : "active"
  };
}
