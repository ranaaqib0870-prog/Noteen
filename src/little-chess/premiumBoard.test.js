import test from "node:test";
import assert from "node:assert/strict";
import {
  createPremiumBoardState,
  getPremiumBoardStatus,
  recordCompletedPremiumMatch,
  PREMIUM_BOARD_PRICE_PKR,
  PREMIUM_BOARD_MATCH_LIMIT
} from "./premiumBoard.js";

test("premium board defaults to Rs 10 and four shared matches", () => {
  const board = createPremiumBoardState({ id: "board-1", ownerId: "host-1" });
  assert.equal(PREMIUM_BOARD_PRICE_PKR, 10);
  assert.equal(PREMIUM_BOARD_MATCH_LIMIT, 4);
  assert.equal(board.matchesUsed, 0);
  assert.equal(getPremiumBoardStatus(board, "guest-2").matchesRemaining, 4);
});

test("host and opponent see the same remaining match allowance", () => {
  const board = createPremiumBoardState({ id: "board-1", ownerId: "host-1", matchesUsed: 2 });
  assert.equal(getPremiumBoardStatus(board, "host-1").matchesRemaining, 2);
  assert.equal(getPremiumBoardStatus(board, "guest-2").matchesRemaining, 2);
  assert.equal(getPremiumBoardStatus(board, "guest-2").canPlay, true);
});

test("abandoned or unfinished room does not consume a match", () => {
  const board = createPremiumBoardState({ id: "board-1", ownerId: "host-1" });
  assert.equal(recordCompletedPremiumMatch(board, "room-1").matchesUsed, 0);
  assert.equal(recordCompletedPremiumMatch(board, "room-1", { naturalFinish: false }).matchesUsed, 0);
});

test("one naturally completed room consumes exactly one match, idempotently", () => {
  const board = createPremiumBoardState({ id: "board-1", ownerId: "host-1" });
  const once = recordCompletedPremiumMatch(board, "room-1", { naturalFinish: true });
  const twice = recordCompletedPremiumMatch(once, "room-1", { naturalFinish: true });
  assert.equal(once.matchesUsed, 1);
  assert.deepEqual(twice, once);
});

test("fourth completed match expires the board", () => {
  let board = createPremiumBoardState({ id: "board-1", ownerId: "host-1" });
  for (let i = 1; i <= 4; i++) {
    board = recordCompletedPremiumMatch(board, `room-${i}`, { naturalFinish: true });
  }
  assert.equal(board.matchesUsed, 4);
  assert.equal(board.status, "expired");
  assert.equal(getPremiumBoardStatus(board, "host-1").canPlay, false);
});

test("duplicate room ids and invalid input cannot inflate usage", () => {
  const board = createPremiumBoardState({
    id: "board-1",
    ownerId: "host-1",
    matchesUsed: 1,
    completedRoomIds: ["room-1", "room-1", "", null]
  });
  assert.deepEqual(board.completedRoomIds, ["room-1"]);
  assert.equal(board.matchesUsed, 1);
});
