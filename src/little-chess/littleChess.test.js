import test from "node:test";
import assert from "node:assert/strict";
import {
  COLS,
  ROWS,
  POINT_COUNT,
  createInitialState,
  getCapturesForPiece,
  getLegalMoves,
  applyMove,
  getWinner,
  getCompleteTurnOptions,
  applyCompleteTurn
} from "./littleChess.js";

test("initial board has 15 pieces for each player", () => {
  const state = createInitialState();
  assert.equal(state.counts[1], 15);
  assert.equal(state.counts[2], 15);
  assert.equal(state.board.filter((piece) => piece === 1).length, 15);
  assert.equal(state.board.filter((piece) => piece === 2).length, 15);
});

test("cannot move to disconnected or occupied points", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
  state.board[0] = 1;
  const moves = getLegalMoves(state, 1);
  assert.equal(moves.some((move) => move.to === 29), false);
  assert.equal(moves.some((move) => move.to === 6), true);
});

test("capture jumps over opponent and removes it", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
  state.board[0] = 1;
  state.board[1] = 2;
  const captures = getCapturesForPiece(state, 0);
  assert.equal(captures.length, 1);
  const next = applyMove(state, captures[0]);
  assert.equal(next.board[2], 1);
  assert.equal(next.board[1], 0);
  assert.equal(next.counts[2], 0);
  assert.equal(getWinner(next), 1);
});

test("multi-jump sequence can capture three pieces", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 3 } };
  state.board[0] = 1;
  state.board[1] = 2;
  state.board[3] = 2;
  state.board[8] = 2;
  const options = getCompleteTurnOptions(state, 1);
  const triple = options.find((option) => option.piecesCaptured >= 3);
  assert.ok(triple);
  assert.deepEqual(triple.captures, [1, 3, 8]);
  const next = applyCompleteTurn(state, triple);
  assert.equal(next.board[12], 1);
  assert.equal(next.counts[2], 0);
});


test("ordinary moves remain available even when a capture is possible", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 2, 2: 1 } };
  state.board[0] = 1;
  state.board[1] = 2;
  state.board[6] = 1;
  const options = getCompleteTurnOptions(state, 1);
  assert.ok(options.some((move) => move.captured != null || (move.captures && move.captures.length)));
  assert.ok(options.some((move) => move.from === 6 && move.to === 7 && move.captured == null));
});

test("one turn captures with only one chosen piece, even when another piece can also capture", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 2, 2: 4 } };
  // Piece at 0 can make a three-capture chain: 1, then 3, then 8.
  state.board[0] = 1;
  state.board[1] = 2;
  state.board[3] = 2;
  state.board[8] = 2;
  // A separate friendly piece at 20 can independently capture piece 21.
  state.board[20] = 1;
  state.board[21] = 2;

  const options = getCompleteTurnOptions(state, 1);
  const chainFromFirstPiece = options.find((option) => option.from === 0 && option.piecesCaptured === 3);
  const captureFromSecondPiece = options.find((option) => option.from === 20 && option.piecesCaptured === 1);

  assert.ok(chainFromFirstPiece);
  assert.ok(captureFromSecondPiece);
  assert.deepEqual(chainFromFirstPiece.captures, [1, 3, 8]);
  assert.deepEqual(captureFromSecondPiece.captures, [21]);

  const afterFirstPieceTurn = applyCompleteTurn(state, chainFromFirstPiece);
  assert.equal(afterFirstPieceTurn.board[20], 1, "the other friendly piece must not move during this turn");
  assert.equal(afterFirstPieceTurn.board[21], 2, "the other piece's possible capture must wait for a later turn");
  assert.equal(afterFirstPieceTurn.counts[2], 1);
  assert.equal(afterFirstPieceTurn.turn, 2);
});



test("player may stop a multi-capture chain after choosing only one capture", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 3 } };
  state.board[0] = 1;
  state.board[1] = 2;
  state.board[3] = 2;
  state.board[8] = 2;

  const afterOneChosenCapture = applyCompleteTurn(state, {
    from: 0, to: 2, captured: 1, captures: [1], path: [2], piecesCaptured: 1
  });

  assert.equal(afterOneChosenCapture.board[2], 1);
  assert.equal(afterOneChosenCapture.board[1], 0);
  assert.equal(afterOneChosenCapture.board[3], 2);
  assert.equal(afterOneChosenCapture.board[8], 2);
  assert.equal(afterOneChosenCapture.counts[2], 2);
  assert.equal(afterOneChosenCapture.turn, 2);
});

test("Hard Mode has 15 pieces per player and 31 playable points", () => {
  const state = createInitialState("hard");
  assert.equal(state.counts[1], 15);
  assert.equal(state.counts[2], 15);
  assert.equal(state.activePoints.length, 31);
  assert.equal(state.board.filter((piece) => piece === 1).length, 15);
  assert.equal(state.board.filter((piece) => piece === 2).length, 15);
  assert.equal(state.activePoints.includes(17), true);
  assert.equal(state.activePoints.includes(15), false);
});

test("Fun Mode has 12 pieces per player and 25 playable points", () => {
  const state = createInitialState("fun");
  assert.equal(state.counts[1], 12);
  assert.equal(state.counts[2], 12);
  assert.equal(state.activePoints.length, 25);
  assert.equal(state.board.length, 25);
  assert.equal(state.board.filter((piece) => piece === 1).length, 12);
  assert.equal(state.board.filter((piece) => piece === 2).length, 12);
  assert.equal(state.board.filter((piece) => piece === 0).length, 1);
});
