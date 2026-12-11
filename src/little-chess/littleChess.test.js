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

test("initial board has 10 pieces for each player", () => {
  const state = createInitialState();
  assert.equal(state.counts[1], 10);
  assert.equal(state.counts[2], 10);
  assert.equal(state.board.filter((piece) => piece === 1).length, 12);
  assert.equal(state.board.filter((piece) => piece === 2).length, 12);
});

test("cannot move to disconnected or occupied points", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
  state.board[0] = 1;
  const moves = getLegalMoves(state, 1);
  assert.equal(moves.some((move) => move.to === 29), false);
  assert.equal(moves.some((move) => move.to === 7), true);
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
  state.board[10] = 2;
  const options = getCompleteTurnOptions(state, 1);
  const triple = options.find((option) => option.piecesCaptured >= 3);
  assert.ok(triple);
  assert.deepEqual(triple.captures, [1, 3, 10]);
  const next = applyCompleteTurn(state, triple);
  assert.equal(next.board[16], 1);
  assert.equal(next.counts[2], 0);
});
