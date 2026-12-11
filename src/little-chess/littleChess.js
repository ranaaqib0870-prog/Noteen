export const COLS = 5;
export const ROWS = 7;
export const POINT_COUNT = COLS * ROWS;

export function createInitialState() {
  const board = Array(POINT_COUNT).fill(0);
  // 15 pieces per side: three full rows at each end, with a clear centre row.
  for (let i = 0; i < 15; i++) board[i] = 1;
  for (let i = POINT_COUNT - 15; i < POINT_COUNT; i++) board[i] = 2;
  return { board, turn: 1, counts: { 1: 15, 2: 15 } };
}

export function rowOf(point) {
  return Math.floor(point / COLS);
}

export function colOf(point) {
  return point % COLS;
}

export function isConnected(from, to) {
  if (from < 0 || to < 0 || from >= POINT_COUNT || to >= POINT_COUNT) return false;
  const dr = rowOf(to) - rowOf(from);
  const dc = colOf(to) - colOf(from);
  return Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr !== 0 || dc !== 0);
}

export function getCapturesForPiece(state, from) {
  const player = state.board[from];
  if (!player) return [];
  const captures = [];
  for (let rowDelta = -1; rowDelta <= 1; rowDelta++) {
    for (let colDelta = -1; colDelta <= 1; colDelta++) {
      if (rowDelta === 0 && colDelta === 0) continue;
      const middleRow = rowOf(from) + rowDelta;
      const middleCol = colOf(from) + colDelta;
      const landingRow = rowOf(from) + rowDelta * 2;
      const landingCol = colOf(from) + colDelta * 2;
      if (middleRow < 0 || middleRow >= ROWS || middleCol < 0 || middleCol >= COLS) continue;
      if (landingRow < 0 || landingRow >= ROWS || landingCol < 0 || landingCol >= COLS) continue;
      const middle = middleRow * COLS + middleCol;
      const landing = landingRow * COLS + landingCol;
      if (state.board[middle] !== 0 && state.board[middle] !== player && state.board[landing] === 0) {
        captures.push({ from, to: landing, captured: middle, path: [landing] });
      }
    }
  }
  return captures;
}

export function getLegalMoves(state, player = state.turn) {
  const moves = [];
  let allCaptures = [];
  for (let from = 0; from < POINT_COUNT; from++) {
    if (state.board[from] !== player) continue;
    allCaptures.push(...getCapturesForPiece(state, from));
  }
  moves.push(...allCaptures);

  for (let from = 0; from < POINT_COUNT; from++) {
    if (state.board[from] !== player) continue;
    for (let to = 0; to < POINT_COUNT; to++) {
      if (state.board[to] === 0 && isConnected(from, to)) {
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
    sequences.push(...allCaptureSequences(
      nextState,
      move.to,
      [...path, { ...move, from: piece }],
      nextVisited
    ));
  }
  return sequences;
}

export function getCompleteTurnOptions(state, player = state.turn) {
  const options = [];
  for (let from = 0; from < POINT_COUNT; from++) {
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
      continue;
    }
  }
  // Captures are optional: retain capture sequences and ordinary adjacent moves.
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
    board,
    turn: opponent,
    counts: {
      1: state.counts[1] - capturedByOpponent,
      2: state.counts[2] - capturedByPlayer
    }
  };
}

function positionalScore(state, player) {
  let score = state.counts[player] * 100 - state.counts[player === 1 ? 2 : 1] * 100;
  for (let i = 0; i < POINT_COUNT; i++) {
    if (state.board[i] === player) {
      const edgeRow = rowOf(i) === 0 || rowOf(i) === ROWS - 1;
      const edgeCol = colOf(i) === 0 || colOf(i) === COLS - 1;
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
    if (score > bestScore) {
      bestScore = score;
      best = option;
    }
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
