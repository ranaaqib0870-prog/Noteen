export const COLS = 5;
export const ROWS = 7;
export const POINT_COUNT = COLS * ROWS;

// Hard mode uses the familiar 5×7 board with four middle-row gaps: 31 playable points.
const HARD_INACTIVE = new Set([15, 16, 18, 19]);

function layoutFor(variant = "hard") {
  return variant === "fun"
    ? { cols: 5, rows: 5, activePoints: Array.from({ length: 25 }, (_, i) => i), pieceCount: 12 }
    : { cols: 5, rows: 7, activePoints: Array.from({ length: 35 }, (_, i) => i).filter((i) => !HARD_INACTIVE.has(i)), pieceCount: 15 };
}

function layoutOf(state) {
  const variant = state?.variant === "fun" ? "fun" : "hard";
  const fallback = layoutFor(variant);
  return {
    cols: Number(state?.cols) || fallback.cols,
    rows: Number(state?.rows) || fallback.rows,
    activePoints: Array.isArray(state?.activePoints) ? state.activePoints : fallback.activePoints
  };
}

export function createInitialState(variant = "hard") {
  const layout = layoutFor(variant);
  const board = Array(layout.cols * layout.rows).fill(0);
  const points = layout.activePoints;
  const count = layout.pieceCount;
  for (let i = 0; i < count; i++) board[points[i]] = 1;
  for (let i = 0; i < count; i++) board[points[points.length - count + i]] = 2;
  return {
    board,
    turn: 1,
    counts: { 1: count, 2: count },
    variant: variant === "fun" ? "fun" : "hard",
    cols: layout.cols,
    rows: layout.rows,
    activePoints: layout.activePoints
  };
}

export function rowOf(point, cols = COLS) {
  return Math.floor(point / cols);
}

export function colOf(point, cols = COLS) {
  return point % cols;
}

export function isConnected(from, to, state = null) {
  const layout = layoutOf(state || {});
  if (from < 0 || to < 0 || from >= layout.cols * layout.rows || to >= layout.cols * layout.rows) return false;
  if (!layout.activePoints.includes(from) || !layout.activePoints.includes(to)) return false;
  const dr = rowOf(to, layout.cols) - rowOf(from, layout.cols);
  const dc = colOf(to, layout.cols) - colOf(from, layout.cols);
  return Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr !== 0 || dc !== 0);
}

export function getCapturesForPiece(state, from) {
  const layout = layoutOf(state);
  const player = state.board[from];
  if (!player || !layout.activePoints.includes(from)) return [];
  const captures = [];
  for (let rowDelta = -1; rowDelta <= 1; rowDelta++) {
    for (let colDelta = -1; colDelta <= 1; colDelta++) {
      if (rowDelta === 0 && colDelta === 0) continue;
      const middleRow = rowOf(from, layout.cols) + rowDelta;
      const middleCol = colOf(from, layout.cols) + colDelta;
      const landingRow = rowOf(from, layout.cols) + rowDelta * 2;
      const landingCol = colOf(from, layout.cols) + colDelta * 2;
      if (middleRow < 0 || middleRow >= layout.rows || middleCol < 0 || middleCol >= layout.cols) continue;
      if (landingRow < 0 || landingRow >= layout.rows || landingCol < 0 || landingCol >= layout.cols) continue;
      const middle = middleRow * layout.cols + middleCol;
      const landing = landingRow * layout.cols + landingCol;
      if (!layout.activePoints.includes(middle) || !layout.activePoints.includes(landing)) continue;
      if (state.board[middle] !== 0 && state.board[middle] !== player && state.board[landing] === 0) {
        captures.push({ from, to: landing, captured: middle, path: [landing] });
      }
    }
  }
  return captures;
}

export function getLegalMoves(state, player = state.turn) {
  const layout = layoutOf(state);
  const moves = [];
  let allCaptures = [];
  for (const from of layout.activePoints) {
    if (state.board[from] !== player) continue;
    allCaptures.push(...getCapturesForPiece(state, from));
  }
  moves.push(...allCaptures);

  for (const from of layout.activePoints) {
    if (state.board[from] !== player) continue;
    for (const to of layout.activePoints) {
      if (state.board[to] === 0 && isConnected(from, to, state)) {
        moves.push({ from, to, captured: null, path: [to] });
      }
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const board = [...state.board];
  board[move.from] = 0;
  board[move.to] = state.turn;
  let capturedCount = 0;
  if (move.captured != null) {
    board[move.captured] = 0;
    capturedCount = 1;
  }
  const opponent = state.turn === 1 ? 2 : 1;
  return {
    ...state,
    board,
    turn: opponent,
    counts: {
      1: state.counts[1] - (capturedCount && state.turn === 2 ? 1 : 0),
      2: state.counts[2] - (capturedCount && state.turn === 1 ? 1 : 0)
    }
  };
}

export function getWinner(state) {
  if (state.counts[1] === 0) return 2;
  if (state.counts[2] === 0) return 1;
  if (getLegalMoves(state, state.turn).length === 0) return state.turn === 1 ? 2 : 1;
  return null;
}

function allCaptureSequences(state, piece, path = [], visited = new Set()) {
  const boardState = { ...state, board: [...state.board] };
  let captures = getCapturesForPiece(boardState, piece);
  captures = captures.filter((move) => {
    const key = `${piece}:${move.to}:${move.captured}`;
    return !visited.has(key);
  });
  if (!captures.length) {
    return path.length ? [{ moves: path, piecesCaptured: path.length }] : [];
  }
  const sequences = [];
  for (const move of captures) {
    const board = [...boardState.board];
    board[piece] = 0;
    board[move.captured] = 0;
    board[move.to] = state.turn;
    const nextState = { ...boardState, board };
    const nextVisited = new Set(visited);
    nextVisited.add(`${piece}:${move.to}:${move.captured}`);
    sequences.push(...allCaptureSequences(nextState, move.to, [...path, { ...move, from: piece }], nextVisited));
  }
  return sequences;
}

export function getCompleteTurnOptions(state, player = state.turn) {
  const layout = layoutOf(state);
  const options = [];
  for (const from of layout.activePoints) {
    if (state.board[from] !== player) continue;
    const sequences = allCaptureSequences({ ...state, turn: player }, from);
    if (sequences.length) {
      options.push(...sequences.map((sequence) => ({
        from,
        to: sequence.moves[sequence.moves.length - 1].to,
        captured: sequence.moves[0].captured,
        path: sequence.moves.map((move) => move.to),
        captures: sequence.moves.map((move) => move.captured),
        piecesCaptured: sequence.piecesCaptured
      })));
    }
  }
  const ordinaryMoves = getLegalMoves(state, player).filter((move) => move.captured == null);
  return [...options, ...ordinaryMoves];
}

export function applyCompleteTurn(state, option) {
  const board = [...state.board];
  board[option.from] = 0;
  const captured = option.captures || (option.captured != null ? [option.captured] : []);
  for (const point of captured) board[point] = 0;
  board[option.to] = state.turn;
  const opponent = state.turn === 1 ? 2 : 1;
  const capturedByOpponent = state.turn === 2 ? captured.length : 0;
  const capturedByPlayer = state.turn === 1 ? captured.length : 0;
  return {
    ...state,
    board,
    turn: opponent,
    counts: {
      1: state.counts[1] - capturedByOpponent,
      2: state.counts[2] - capturedByPlayer
    }
  };
}

function positionalScore(state, player) {
  const layout = layoutOf(state);
  let score = state.counts[player] * 100 - state.counts[player === 1 ? 2 : 1] * 100;
  for (const i of layout.activePoints) {
    if (state.board[i] === player) {
      const edgeRow = rowOf(i, layout.cols) === 0 || rowOf(i, layout.cols) === layout.rows - 1;
      const edgeCol = colOf(i, layout.cols) === 0 || colOf(i, layout.cols) === layout.cols - 1;
      if (edgeRow || edgeCol) score += 3;
    }
  }
  return score;
}

export function chooseAiMove(state, difficulty = "medium") {
  const options = getCompleteTurnOptions(state, 2);
  if (!options.length) return null;
  if (difficulty === "easy") {
    const captures = options.filter((option) => (option.piecesCaptured || option.captures?.length || 0) > 0);
    if (captures.length && Math.random() < 0.55) return captures[Math.floor(Math.random() * captures.length)];
    return options[Math.floor(Math.random() * options.length)];
  }
  const depth = difficulty === "hard" ? 3 : 2;
  let best = null;
  let bestScore = -Infinity;
  for (const option of options) {
    const next = applyCompleteTurn(state, option);
    const score = positionalScore(next, 2) - (difficulty === "hard" ? minimax(next, depth - 1, false) : 0);
    if (score > bestScore) { bestScore = score; best = option; }
  }
  return best;
}

function minimax(state, depth, maximizing) {
  if (depth <= 0 || getWinner(state)) return positionalScore(state, 2);
  const player = maximizing ? 2 : 1;
  const options = getCompleteTurnOptions(state, player);
  if (!options.length) return positionalScore(state, 2);
  let score = maximizing ? -Infinity : Infinity;
  for (const option of options) {
    const next = applyCompleteTurn(state, option);
    const value = minimax(next, depth - 1, !maximizing);
    score = maximizing ? Math.max(score, value) : Math.min(score, value);
  }
  return score;
}
