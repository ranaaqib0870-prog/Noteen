export const COLS = 5;
export const ROWS = 7;
export const POINT_COUNT = COLS * ROWS;

const HARD_LAYOUTS = {
  classic: { inactive: [0, 4, 30, 34], diagonals: "both", shape: "classic" },
  offset: { inactive: [1, 3, 31, 33], diagonals: "backslash", shape: "offset" },
  slash: { inactive: [5, 9, 25, 29], diagonals: "slash", shape: "slash" },
  woven: { inactive: [6, 8, 26, 28], diagonals: "woven", shape: "woven" },
  arc: { inactive: [2, 10, 24, 32], diagonals: "both", shape: "arc" },
  maze: { inactive: [2, 8, 26, 32], diagonals: "woven", shape: "maze" }
};
export const LITTLE_CHESS_LAYOUT_IDS = Object.freeze(Object.keys(HARD_LAYOUTS));

function makeHardLayout(layoutId = "classic") {
  const id = HARD_LAYOUTS[layoutId] ? layoutId : "classic";
  const spec = HARD_LAYOUTS[id];
  const inactive = new Set(spec.inactive);
  const activePoints = Array.from({ length: 35 }, (_, i) => i).filter((i) => !inactive.has(i));
  const pointPositions = Array.from({ length: 35 }, (_, point) => {
    const row = Math.floor(point / 5), col = point % 5;
    let x = 8 + col * 21, y = 8 + row * 14;
    if (spec.shape === "offset") { x += (row - 3) * 1.4; y += (col - 2) * 0.8; }
    if (spec.shape === "slash") { x += (col - 2) * 1.2; y += (row - 3) * 0.9; }
    if (spec.shape === "woven") { x += (row - 3) * 1.0 + (col - 2) * 0.6; y += (col - 2) * 1.1 - (row - 3) * 0.45; }
    if (spec.shape === "arc") { x += (row - 3) * 0.8; y += (col - 2) * 1.3; }
    if (spec.shape === "maze") { x += (row - 3) * 1.1 + (col - 2) * 0.2; y += (col - 2) * 1.0 - (row - 3) * 0.3; }
    return { x: Math.max(7.5, Math.min(92.5, x)), y: Math.max(7.5, Math.min(92.5, y)) };
  });
  const connections = [], captureTriples = [];
  const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const allowed = (row, col, dr, dc) => {
    if (!dr || !dc) return true;
    if (spec.diagonals === "backslash") return dr === 1 && dc === 1;
    if (spec.diagonals === "slash") return dr === 1 && dc === -1;
    if (spec.diagonals === "woven") return (row + col) % 2 === 0;
    return true;
  };
  const active = (point) => point >= 0 && point < 35 && !inactive.has(point);
  for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
    const from = row * 5 + col;
    if (!active(from)) continue;
    for (const [dr, dc] of directions) {
      if (!allowed(row, col, dr, dc)) continue;
      const mr = row + dr, mc = col + dc, tr = row + dr * 2, tc = col + dc * 2;
      if (mr < 0 || mr >= 7 || mc < 0 || mc >= 5) continue;
      const middle = mr * 5 + mc;
      if (!active(middle)) continue;
      connections.push([from, middle]);
      if (tr >= 0 && tr < 7 && tc >= 0 && tc < 5) {
        const landing = tr * 5 + tc;
        if (active(landing)) captureTriples.push([from, middle, landing]);
      }
    }
  }
  return { cols: 5, rows: 7, activePoints, pointPositions, connections, captureTriples, pieceCount: 15, layoutId: id };
}

function layoutFor(variant = "hard", layoutId = "classic") {
  return variant === "fun"
    ? { cols: 5, rows: 5, activePoints: Array.from({ length: 25 }, (_, i) => i), pieceCount: 12 }
    : makeHardLayout(layoutId);
}
function layoutOf(state) {
  const variant = state?.variant === "fun" ? "fun" : "hard";
  const fallback = layoutFor(variant, state?.layoutId || "classic");
  return {
    cols: Number(state?.cols) || fallback.cols,
    rows: Number(state?.rows) || fallback.rows,
    activePoints: Array.isArray(state?.activePoints) ? state.activePoints : fallback.activePoints,
    connections: Array.isArray(state?.connections) ? state.connections : fallback.connections,
    captureTriples: Array.isArray(state?.captureTriples) ? state.captureTriples : fallback.captureTriples
  };
}
export function getLayoutIdForDifficulty(difficulty = "medium", previousLayoutId = null) {
  const pools = { easy: ["classic", "arc"], medium: ["offset", "slash"], hard: ["woven", "maze"] };
  const pool = pools[difficulty] || pools.medium;
  const choices = pool.filter((id) => id !== previousLayoutId);
  const available = choices.length ? choices : pool;
  return available[Math.floor(Math.random() * available.length)];
}
export function getLayoutIdForSeed(seed, previousLayoutId = null) {
  const value = String(seed ?? "little-chess");
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  const choices = LITTLE_CHESS_LAYOUT_IDS.filter((id) => id !== previousLayoutId);
  const available = choices.length ? choices : LITTLE_CHESS_LAYOUT_IDS;
  return available[(hash >>> 0) % available.length];
}
export function createInitialState(variant = "hard", layoutId = "classic") {
  const layout = layoutFor(variant, layoutId), board = Array(layout.cols * layout.rows).fill(0), points = layout.activePoints, count = layout.pieceCount;
  for (let i = 0; i < count; i++) board[points[i]] = 1;
  for (let i = 0; i < count; i++) board[points[points.length - count + i]] = 2;
  const kingsEnabled = variant !== "fun";
  return {
    board, turn: 1, counts: { 1: count, 2: count }, variant: variant === "fun" ? "fun" : "hard",
    cols: layout.cols, rows: layout.rows, activePoints: layout.activePoints,
    ...(variant === "fun" ? {} : { layoutId: layout.layoutId, pointPositions: layout.pointPositions, connections: layout.connections, captureTriples: layout.captureTriples }),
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
  if (Array.isArray(layout.connections)) return layout.connections.some(([a, b]) => (a === from && b === to) || (a === to && b === from));
  const dr = rowOf(to, layout.cols) - rowOf(from, layout.cols), dc = colOf(to, layout.cols) - colOf(from, layout.cols);
  return Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr !== 0 || dc !== 0);
}
export function getCapturesForPiece(state, from) {
  const layout = layoutOf(state), player = state.board[from];
  if (!player || !layout.activePoints.includes(from)) return [];
  const captures = [];
  if (Array.isArray(layout.captureTriples)) {
    for (const [a, middle, landing] of layout.captureTriples) {
      const target = a === from ? landing : landing === from ? a : null;
      if (target == null) continue;
      if (state.board[middle] !== 0 && state.board[middle] !== player && state.board[target] === 0) {
        captures.push({ from, to: target, captured: middle, path: [target] });
      }
    }
    return captures;
  }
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
function positionalScore(state) {
  const layout = layoutOf(state);
  let score = (state.counts[2] - state.counts[1]) * 125;
  if (state.kingPoints) {
    if (state.kingPoints[2] == null) return -1000000;
    if (state.kingPoints[1] == null) return 1000000;
    score += (state.kingKillPower?.[2] || 0) * 520;
    score -= (state.kingKillPower?.[1] || 0) * 520;
  }
  for (const point of layout.activePoints) {
    const owner = state.board[point];
    if (!owner) continue;
    const row = rowOf(point, layout.cols), col = colOf(point, layout.cols);
    const centerDistance = Math.abs(row - (layout.rows - 1) / 2) + Math.abs(col - (layout.cols - 1) / 2);
    const centralValue = Math.max(0, 5 - centerDistance) * 2.5;
    const edgeRow = row === 0 || row === layout.rows - 1;
    const edgeCol = col === 0 || col === layout.cols - 1;
    const value = centralValue + (edgeRow || edgeCol ? 1 : 0);
    score += owner === 2 ? value : -value;
  }
  // Reward useful mobility without letting the computer prefer aimless movement.
  const mobility2 = getLegalMoves(state, 2).length;
  const mobility1 = getLegalMoves(state, 1).length;
  score += Math.min(mobility2, 24) * 1.8 - Math.min(mobility1, 24) * 1.8;
  return score;
}
function orderedOptions(options) {
  return [...options].sort((a, b) =>
    ((b.piecesCaptured || b.captures?.length || (b.captured != null ? 1 : 0)) -
     (a.piecesCaptured || a.captures?.length || (a.captured != null ? 1 : 0))) ||
    ((b.path?.length || 1) - (a.path?.length || 1))
  );
}
export function chooseAiMove(state, difficulty = "medium") {
  const options = orderedOptions(getCompleteTurnOptions(state, 2));
  if (!options.length) return null;
  if (difficulty === "easy") {
    const captures = options.filter((o) => (o.piecesCaptured || o.captures?.length || 0) > 0);
    if (captures.length && Math.random() < 0.55) return captures[Math.floor(Math.random() * captures.length)];
    return options[Math.floor(Math.random() * options.length)];
  }
  const depth = difficulty === "hard" ? 3 : 2;
  let best = [], bestScore = -Infinity, alpha = -Infinity;
  for (const option of options) {
    const next = applyCompleteTurn(state, option);
    const score = minimax(next, depth - 1, false, alpha, Infinity);
    if (score > bestScore + 0.01) { bestScore = score; best = [option]; }
    else if (Math.abs(score - bestScore) <= 0.01) best.push(option);
    alpha = Math.max(alpha, bestScore);
  }
  // Small variation only between equally strong moves; never sacrifice a better line.
  return best[Math.floor(Math.random() * best.length)] || options[0];
}
function minimax(state, depth, maximizing, alpha = -Infinity, beta = Infinity) {
  const winner = getWinner(state);
  if (winner) return winner === 2 ? 1000000 + depth : -1000000 - depth;
  if (depth <= 0) return positionalScore(state);
  const player = maximizing ? 2 : 1;
  const options = orderedOptions(getCompleteTurnOptions(state, player));
  if (!options.length) return player === 2 ? -1000000 - depth : 1000000 + depth;
  let score = maximizing ? -Infinity : Infinity;
  for (const option of options) {
    const value = minimax(applyCompleteTurn(state, option), depth - 1, !maximizing, alpha, beta);
    if (maximizing) {
      score = Math.max(score, value);
      alpha = Math.max(alpha, score);
    } else {
      score = Math.min(score, value);
      beta = Math.min(beta, score);
    }
    if (beta <= alpha) break;
  }
  return score;
}
