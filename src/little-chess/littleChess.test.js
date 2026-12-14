import test from "node:test";
import assert from "node:assert/strict";
import {
  POINT_COUNT,
  createInitialState,
  getLayoutIdForDifficulty,
  getLayoutIdForSeed,
  getCapturesForPiece,
  getLegalMoves,
  applyMove,
  getWinner,
  getCompleteTurnOptions,
  applyCompleteTurn,
  chooseAiMove
} from "./littleChess.js";

test("initial Hard Mode has 15 pieces for each player", () => {
  const state = createInitialState();
  assert.equal(state.counts[1], 15);
  assert.equal(state.counts[2], 15);
  assert.equal(state.board.filter((piece) => piece === 1).length, 15);
  assert.equal(state.board.filter((piece) => piece === 2).length, 15);
  assert.equal(state.activePoints.length, 31);
});

test("cannot move to disconnected or inactive points", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
  state.board[1] = 1;
  const moves = getLegalMoves(state, 1);
  assert.equal(moves.some((move) => move.to === 29), false);
  assert.equal(moves.some((move) => move.to === 7), true);
  assert.equal(moves.some((move) => move.to === 0), false);
});

test("capture jumps over opponent and removes it", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
  state.board[1] = 1;
  state.board[2] = 2;
  const captures = getCapturesForPiece(state, 1);
  assert.equal(captures.length, 1);
  const next = applyMove(state, captures[0]);
  assert.equal(next.board[3], 1);
  assert.equal(next.board[2], 0);
  assert.equal(next.counts[2], 0);
  assert.equal(getWinner(next), 1);
});

test("multi-jump sequence can capture three pieces", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 3 } };
  state.board[6] = 1;
  state.board[7] = 2;
  state.board[13] = 2;
  state.board[23] = 2;
  const options = getCompleteTurnOptions(state, 1);
  const triple = options.find((option) => option.piecesCaptured >= 3);
  assert.ok(triple);
  assert.deepEqual(triple.captures, [7, 13, 23]);
  const next = applyCompleteTurn(state, triple);
  assert.equal(next.board[28], 1);
  assert.equal(next.counts[2], 0);
});

test("ordinary moves remain available even when a capture is possible", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 2, 2: 1 } };
  state.board[1] = 1;
  state.board[2] = 2;
  state.board[6] = 1;
  const options = getCompleteTurnOptions(state, 1);
  assert.ok(options.some((move) => move.captured != null || (move.captures && move.captures.length)));
  assert.ok(options.some((move) => move.from === 6 && move.to === 5 && move.captured == null));
});

test("one turn captures with only one chosen piece, even when another piece can also capture", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 2, 2: 4 } };
  state.board[6] = 1;
  state.board[7] = 2;
  state.board[13] = 2;
  state.board[23] = 2;
  state.board[20] = 1;
  state.board[21] = 2;

  const options = getCompleteTurnOptions(state, 1);
  const chainFromFirstPiece = options.find((option) => option.from === 6 && option.piecesCaptured === 3);
  const captureFromSecondPiece = options.find((option) => option.from === 20 && option.captures?.[0] === 21);

  assert.ok(chainFromFirstPiece);
  assert.ok(captureFromSecondPiece);
  assert.deepEqual(chainFromFirstPiece.captures, [7, 13, 23]);
  assert.deepEqual(captureFromSecondPiece.captures, [21, 23]);

  const afterFirstPieceTurn = applyCompleteTurn(state, chainFromFirstPiece);
  assert.equal(afterFirstPieceTurn.board[20], 1, "the other friendly piece must not move during this turn");
  assert.equal(afterFirstPieceTurn.board[21], 2, "the other piece's possible capture must wait for a later turn");
  assert.equal(afterFirstPieceTurn.counts[2], 1);
  assert.equal(afterFirstPieceTurn.turn, 2);
});

test("player may stop a multi-capture chain after choosing only one capture", () => {
  const state = { board: Array(POINT_COUNT).fill(0), turn: 1, counts: { 1: 1, 2: 3 } };
  state.board[6] = 1;
  state.board[7] = 2;
  state.board[13] = 2;
  state.board[23] = 2;

  const afterOneChosenCapture = applyCompleteTurn(state, {
    from: 6, to: 8, captured: 7, captures: [7], path: [8], piecesCaptured: 1
  });

  assert.equal(afterOneChosenCapture.board[8], 1);
  assert.equal(afterOneChosenCapture.board[7], 0);
  assert.equal(afterOneChosenCapture.board[13], 2);
  assert.equal(afterOneChosenCapture.board[23], 2);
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
  assert.equal(state.activePoints.includes(0), false);
  assert.equal(state.activePoints.includes(34), false);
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


test("Hard Mode dynamic layouts preserve board size, colors-independent rules, and 15 pieces", () => {
  for (const layoutId of ["classic", "offset", "slash", "woven", "arc", "maze"]) {
    const state = createInitialState("hard", layoutId);
    assert.equal(state.layoutId, layoutId);
    assert.equal(state.board.length, 35);
    assert.equal(state.activePoints.length, 31);
    assert.equal(state.counts[1], 15);
    assert.equal(state.counts[2], 15);
    assert.equal(state.board.filter((piece) => piece === 1).length, 15);
    assert.equal(state.board.filter((piece) => piece === 2).length, 15);
    assert.ok(state.pointPositions.length === 35);
    assert.ok(state.connections.length > 0);
    assert.ok(state.captureTriples.length > 0);
    assert.ok(getLegalMoves(state, 1).length > 0);
    assert.ok(getLegalMoves(state, 2).length > 0);
    for (const [from, to] of state.connections) {
      assert.ok(state.activePoints.includes(from));
      assert.ok(state.activePoints.includes(to));
    }
  }
});

test("dynamic capture paths follow the selected layout graph", () => {
  for (const layoutId of ["classic", "offset", "slash", "woven", "arc", "maze"]) {
    const initial = createInitialState("hard", layoutId);
    const triple = initial.captureTriples.find(([from, middle, landing]) =>
      initial.activePoints.includes(from) && initial.activePoints.includes(middle) && initial.activePoints.includes(landing)
    );
    assert.ok(triple, "each layout should contain at least one valid capture path");
    const [from, middle, landing] = triple;
    const state = { ...initial, board: Array(35).fill(0), turn: 1, counts: { 1: 1, 2: 1 } };
    state.board[from] = 1;
    state.board[middle] = 2;
    assert.ok(getCapturesForPiece(state, from).some((move) => move.to === landing && move.captured === middle));
  }
});

test("computer difficulty selects layouts from its own tier and avoids immediate repeats", () => {
  for (let i = 0; i < 20; i++) {
    const easy = getLayoutIdForDifficulty("easy", "classic");
    const medium = getLayoutIdForDifficulty("medium", "offset");
    const hard = getLayoutIdForDifficulty("hard", "slash");
    assert.ok(["arc"].includes(easy));
    assert.ok(["slash"].includes(medium));
    assert.ok(["woven", "maze"].includes(hard));
  }
});

test("online room layout selection is deterministic and avoids the previous layout", () => {
  const first = getLayoutIdForSeed("room-123");
  assert.equal(first, getLayoutIdForSeed("room-123"));
  const next = getLayoutIdForSeed("room-456", first);
  assert.notEqual(next, first);
  assert.equal(next, getLayoutIdForSeed("room-456", first));
});


test("strong computer takes a winning capture instead of making an unrelated move", () => {
  const base = createInitialState("hard", "classic");
  const [from, middle, landing] = base.captureTriples.find(([a, b, c]) =>
    base.activePoints.includes(a) && base.activePoints.includes(b) && base.activePoints.includes(c)
  );
  const state = {
    ...base,
    board: Array(35).fill(0),
    turn: 2,
    counts: { 1: 1, 2: 1 },
    kingPoints: null,
    kingKillPower: null,
    captureTotals: null,
    killStreak: null
  };
  state.board[from] = 2;
  state.board[middle] = 1;
  const move = chooseAiMove(state, "hard");
  assert.ok(move);
  assert.equal(move.from, from);
  assert.ok((move.captures || [move.captured]).includes(middle));
  assert.equal(move.to, landing);
});

test("computer only returns a legal complete-turn option", () => {
  const state = createInitialState("hard", "maze");
  const move = chooseAiMove(state, "hard");
  assert.ok(move);
  assert.ok(getCompleteTurnOptions(state, 2).some((option) =>
    option.from === move.from && option.to === move.to &&
    JSON.stringify(option.captures || [option.captured]) === JSON.stringify(move.captures || [move.captured])
  ));
});
