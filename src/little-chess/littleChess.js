export const COLS = 5;
export const ROWS = 7;
export const POINT_COUNT = COLS * ROWS;

const HARD_INACTIVE = new Set([0, 4, 30, 34]);

function layoutFor(variant = "hard") {
  return variant === "fun"
    ? { cols: 5, rows: 5, activePoints: Array.from({ length: 25 }, (_, i) => i), pieceCount: 12 }
    : { cols: 5, rows: 7, activePoints: Array.from({ length: 35 }, (_, i) => i).filter((i) => !HARD_INACTIVE.has(i)), pieceCount: 15 };
}
function layoutOf(state) {
  const variant = state?.variant === "fun" ? "fun" : "hard";
  const fallback = layoutFor(variant);
  return { cols: Number(state?.cols) || fallback.cols, rows: Number(state?.rows) || fallback.rows, activePoints: Array.isArray(state?.activePoints) ? state.activePoints : fallback.activePoints };
}
export function createInitialState(variant = "hard") {
  const layout = layoutFor(variant), board = Array(layout.cols * layout.rows).fill(0), points = layout.activePoints, count = layout.pieceCount;
  for (let i = 0; i < count; i++) board[points[i]] = 1;
  for (let i = 0; i < count; i++) board[points[points.length - count + i]] = 2;
  const kingsEnabled = variant !== "fun";
  return {
    board, turn: 1, counts: { 1: count, 2: count }, variant: variant === "fun" ? "fun" : "hard",
    cols: layout.cols, rows: layout.rows, activePoints: layout.activePoints,
    kingPoints: kingsEnabled ? { 1: points[7], 2: points[points.length - count + 7] } : null,
    kingKillPower: kingsEnabled ? { 1: 0, 2: 0 } : null,
    captureTotals: kingsEnabled ? { 1: 0, 2: 0 } : null,
    killStreak: kingsEnabled ? { 1: 0, 2: 0 } : null
  };
}
export function rowOf(point, cols = COLS) { return Math.floor(point / cols); }
export function colOf(point, cols = COLS) { return point % cols; }
export function isConnected(from, to, state = null) {
  const layout = layoutOf(state || {});
  if (from < 0 || to < 0 || from >= layout.cols * layout.rows || to >= layout.cols * layout.rows) return false;
  if (!layout.activePoints.includes(from) || !layout.activePoints.includes(to)) return false;
  const dr = rowOf(to, layout.cols) - rowOf(from, layout.cols), dc = colOf(to, layout.cols) - colOf(from, layout.cols);
  return Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr !== 0 || dc !== 0);
}
export function getCapturesForPiece(state, from) {
  const layout = layoutOf(state), player = state.board[from];
  if (!player || !layout.activePoints.includes(from)) return [];
  const captures = [];
  for (let rd = -1; rd <= 1; rd++) for (let cd = -1; cd <= 1; cd++) {
    if (!rd && !cd) continue;
    const mr = rowOf(from, layout.cols) + rd, mc = colOf(from, layout.cols) + cd;
    const lr = rowOf(from, layout.cols) + rd * 2, lc = colOf(from, layout.cols) + cd * 2;
    if (mr < 0 || mr >= layout.rows || mc < 0 || mc >= layout.cols || lr < 0 || lr >= layout.rows || lc < 0 || lc >= layout.cols) continue;
    const middle = mr * layout.cols + mc, landing = lr * layout.cols + lc;
    if (!layout.activePoints.includes(middle) || !layout.activePoints.includes(landing)) continue;
    if (state.board[middle] !== 0 && state.board[middle] !== player && state.board[landing] === 0) captures.push({ from, to: landing, captured: middle, path: [landing] });
  }
  return captures;
}
export function getLegalMoves(state, player = state.turn) {
  const layout = layoutOf(state), moves = [], captures = [];
  for (const from of layout.activePoints) if (state.board[from] === player) captures.push(...getCapturesForPiece(state, from));
  moves.push(...captures);
  for (const from of layout.activePoints) if (state.board[from] === player) for (const to of layout.activePoints) {
    if (state.board[to] === 0 && isConnected(from, to, state)) moves.push({ from, to, captured: null, path: [to] });
  }
  return moves;
}
export function applyMove(state, move) { return applyCompleteTurn(state, move); }
export function getWinner(state) {
  if (state.kingPoints && state.kingPoints[1] == null) return 2;
  if (state.kingPoints && state.kingPoints[2] == null) return 1;
  if (state.counts[1] === 0) return 2;
  if (state.counts[2] === 0) return 1;
  if (getLegalMoves(state, state.turn).length === 0) return state.turn === 1 ? 2 : 1;
  return null;
}
function allCaptureSequences(state, piece, path = [], visited = new Set()) {
  const captures = getCapturesForPiece(state, piece).filter((move) => !visited.has(`${piece}:${move.to}:${move.captured}`));
  if (!captures.length) return path.length ? [{ moves: path, piecesCaptured: path.length }] : [];
  const sequences = [];
  for (const move of captures) {
    const board = [...state.board], opponent = state.turn === 1 ? 2 : 1;
    board[piece] = 0; board[move.captured] = 0; board[move.to] = state.turn;
    const nextPath = [...path, { ...move, from: piece }];
    if (state.kingPoints?.[opponent] === move.captured) { sequences.push({ moves: nextPath, piecesCaptured: nextPath.length }); continue; }
    const nextVisited = new Set(visited); nextVisited.add(`${piece}:${move.to}:${move.captured}`);
    sequences.push(...allCaptureSequences({ ...state, board }, move.to, nextPath, nextVisited));
  }
  return sequences;
}
export function getCompleteTurnOptions(state, player = state.turn) {
  const layout = layoutOf(state), options = [];
  for (const from of layout.activePoints) if (state.board[from] === player) {
    const sequences = allCaptureSequences({ ...state, turn: player }, from);
    if (sequences.length) options.push(...sequences.map((sequence) => ({
      from, to: sequence.moves[sequence.moves.length - 1].to, captured: sequence.moves[0].captured,
      path: sequence.moves.map((move) => move.to), captures: sequence.moves.map((move) => move.captured), piecesCaptured: sequence.piecesCaptured
    })));
  }
  const ordinary = getLegalMoves(state, player).filter((move) => move.captured == null);
  return [...options, ...ordinary];
}
export function applyCompleteTurn(state, option) {
  const board = [...state.board], captured = option.captures || (option.captured != null ? [option.captured] : []);
  const player = state.turn, opponent = player === 1 ? 2 : 1;
  const kingPoints = state.kingPoints ? { ...state.kingPoints } : null;
  if (kingPoints && kingPoints[player] === option.from) kingPoints[player] = option.to;
  board[option.from] = 0;
  for (const point of captured) {
    board[point] = 0;
    if (kingPoints && kingPoints[opponent] === point) kingPoints[opponent] = null;
  }
  board[option.to] = player;
  const counts = { 1: state.counts[1] - (player === 2 ? captured.length : 0), 2: state.counts[2] - (player === 1 ? captured.length : 0) };
  const captureTotals = state.captureTotals ? { ...state.captureTotals, [player]: state.captureTotals[player] + captured.length } : null;
  const killStreak = state.killStreak ? { ...state.killStreak } : null;
  const kingKillPower = state.kingKillPower ? { ...state.kingKillPower } : null;
  if (captured.length && killStreak && kingKillPower) {
    const previousStreak = killStreak[player] || 0;
    killStreak[player] = previousStreak + captured.length;
    killStreak[opponent] = 0;
    kingKillPower[player] += Math.floor(killStreak[player] / 3) - Math.floor(previousStreak / 3);
  }
  return { ...state, board, turn: opponent, counts, kingPoints, captureTotals, kingKillPower, killStreak };
}
export function applyKingKillPower(state, player = state.turn) {
  if (!state.kingPoints || !state.kingKillPower || state.kingKillPower[player] < 1) return state;
  const opponent = player === 1 ? 2 : 1, target = state.kingPoints[opponent];
  if (target == null) return state;
  const board = [...state.board]; board[target] = 0;
  return { ...state, board, kingPoints: { ...state.kingPoints, [opponent]: null }, kingKillPower: { ...state.kingKillPower, [player]: state.kingKillPower[player] - 1 }, counts: { ...state.counts, [opponent]: Math.max(0, state.counts[opponent] - 1) } };
}
function positionalScore(state, player) {
  const layout = layoutOf(state);
  let score = state.counts[player] * 100 - state.counts[player === 1 ? 2 : 1] * 100;
  if (state.kingPoints) score += state.kingPoints[player] == null ? -100000 : 0;
  for (const i of layout.activePoints) if (state.board[i] === player) {
    const edgeRow = rowOf(i, layout.cols) === 0 || rowOf(i, layout.cols) === layout.rows - 1;
    const edgeCol = colOf(i, layout.cols) === 0 || colOf(i, layout.cols) === layout.cols - 1;
    if (edgeRow || edgeCol) score += 3;
  }
  return score;
}
export function chooseAiMove(state, difficulty = "medium") {
  const options = getCompleteTurnOptions(state, 2);
  if (!options.length) return null;
  if (difficulty === "easy") {
    const captures = options.filter((o) => (o.piecesCaptured || o.captures?.length || 0) > 0);
    if (captures.length && Math.random() < 0.55) return captures[Math.floor(Math.random() * captures.length)];
    return options[Math.floor(Math.random() * options.length)];
  }
  const depth = difficulty === "hard" ? 3 : 2; let best = null, bestScore = -Infinity;
  for (const option of options) {
    const next = applyCompleteTurn(state, option);
    const score = positionalScore(next, 2) - (difficulty === "hard" ? minimax(next, depth - 1, false) : 0);
    if (score > bestScore) { bestScore = score; best = option; }
  }
  return best;
}
function minimax(state, depth, maximizing) {
  if (depth <= 0 || getWinner(state)) return positionalScore(state, 2);
  const player = maximizing ? 2 : 1, options = getCompleteTurnOptions(state, player);
  if (!options.length) return positionalScore(state, 2);
  let score = maximizing ? -Infinity : Infinity;
  for (const option of options) {
    const value = minimax(applyCompleteTurn(state, option), depth - 1, !maximizing);
    score = maximizing ? Math.max(score, value) : Math.min(score, value);
  }
  return score;
}
