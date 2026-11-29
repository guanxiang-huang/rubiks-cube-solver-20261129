// main.ts — a Rubik's Cube solver for make.fun's rubiks-cube-solver-01-run-20261129.
// Plain JavaScript in a .ts file (Node 22 strips types; this file uses no
// TypeScript-only syntax), runnable as: node main.ts, with MAKEFUN_INPUT_DIR /
// MAKEFUN_OUTPUT_DIR naming the instance and answer directories (defaults
// /input and /output, as the harness mounts them).
//
// Algorithm: Herbert Kociemba's two-phase algorithm, implemented from scratch
// in this file. Phase 1 drives the cube into the subgroup G1 (all edges and
// corners oriented, E-slice edges in the E-slice) with the 18 face turns;
// phase 2 finishes it with the 10 turns that preserve G1 (U, D quarter/half
// turns and R, L, F, B half turns). The search is a single pass: phase-1
// depth from its lower bound upward, and for every G1 entry the shortest
// phase-2 completion that still beats the best solution so far, so the
// best length found keeps shrinking and pruning the rest of the pass. The
// whole search runs from three whole-cube orientations (U/D, R/L and F/B
// as the phase-1 axis) and keeps the shortest of the three, since the
// two-phase optimum depends on the axis. State is kept in Kociemba coordinates:
// corner orientation (3^7 = 2187), edge orientation (2^11 = 2048), E-slice
// combination (C(12,4) = 495), corner permutation (8! = 40320), U/D-edge
// permutation (8! = 40320) and E-slice permutation (4! = 24). All move and
// pruning tables are built at run time by breadth-first search from the
// solved cube, so the repository ships no lookup data. Search budgets are
// counted in nodes, never in wall time, and no clock is read, so two runs
// of the program write byte-identical outputs.
//
// The six face turns, the facelet order (U R F D L B, Kociemba's 54-letter
// string) and the 18 move names follow the competition kit's published cube
// specification (program/generator/subject/cube.mjs), which the checker
// replays the answers with; the search itself is original to this file.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const MOVE_NAMES = [];
for (let f = 0; f < 6; f++) for (const s of ['', '2', "'"]) MOVE_NAMES.push(FACES[f] + s);

// The six face turns as cubie permutations and orientation changes, in the
// kit's cube model: corners URF UFL ULB UBR DFR DLF DBL DRB (0..7), edges
// UR UF UL UB DR DF DL DB FR FL BL BR (0..11). A turn is applied as
// newCp[to] = cp[m.cp[to]], newCo[to] = (co[m.cp[to]] + m.co[to]) % 3
// (and the same for edges mod 2). Move m is face * 3 + power, power 0 a
// quarter turn, 1 a half turn, 2 a counter-quarter turn.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Facelet positions of each cubie, from the kit's net (facelet n of a face is
// 9 * faceIndex + n - 1).
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// --- small combinatorics -------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const C = [];
for (let n = 0; n <= 12; n++) {
  C.push([]);
  for (let k = 0; k <= 12; k++) C[n].push(k === 0 ? 1 : n < k ? 0 : k === n ? 1 : C[n - 1][k - 1] + C[n - 1][k]);
}

// Lehmer code of a permutation of 0..n-1 (0..n!-1).
function permIndex(p) {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[p.length - 1 - i];
  }
  return idx;
}
function permFromIndex(idx, n, out) {
  const rest = [];
  for (let i = 0; i < n; i++) rest.push(i);
  for (let i = 0; i < n; i++) {
    const d = FACT[n - 1 - i];
    const q = (idx / d) | 0;
    out[i] = rest[q];
    rest.splice(q, 1);
    idx -= q * d;
  }
  return out;
}

// E-slice combination: rank of the sorted 4 positions holding the slice
// edges (FR FL BL BR, edges 8..11) among the 12 edge slots, counted down
// from the solved positions [8, 9, 10, 11] so the solved cube has index 0.
function sliceIndex(ep) {
  const q = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) q.push(i);
  return 494 - (C[q[0]][1] + C[q[1]][2] + C[q[2]][3] + C[q[3]][4]);
}
function slicePositions(idx, out) {
  idx = 494 - idx;
  for (let k = 3; k >= 0; k--) {
    let p = k;
    while (C[p + 1][k + 1] <= idx) p++;
    out[k] = p;
    idx -= C[p][k + 1];
  }
  return out;
}
function twistIndex(co) {
  let idx = 0;
  for (let i = 0; i < 7; i++) idx += co[i] * (3 ** i);
  return idx;
}
function flipIndex(eo) {
  let idx = 0;
  for (let i = 0; i < 11; i++) idx += eo[i] * (2 ** i);
  return idx;
}

// --- cubie cube (used only while building tables, and to parse input) -----
function solvedCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function applyBasic(c, face) {
  const m = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = c.cp[m.cp[i]]; co[i] = (c.co[m.cp[i]] + m.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = c.ep[m.ep[i]]; eo[i] = (c.eo[m.ep[i]] + m.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
function applyMove(c, m) {
  const face = (m / 3) | 0;
  const n = (m % 3) + 1;
  for (let k = 0; k < n; k++) applyBasic(c, face);
}
function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  // Canonicalise by the centres: the face whose centre holds letter X is
  // the X face in the model below. Unrotated inputs map to themselves.
  const remap = {};
  for (let i = 0; i < 6; i++) {
    const letter = s[9 * i + 4];
    if (remap[letter] !== undefined) return null;
    remap[letter] = FACES[i];
  }
  s = Array.from(s, (ch) => remap[ch]).join('');
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// --- move tables (built once, at run time) -------------------------------
// Phase 1 moves: all 18. Phase 2 moves: U U2 U' D D2 D' R2 L2 F2 B2.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = P2_MOVES.map((m) => (m / 3) | 0);

let twistMove, flipMove, sliceMove, cornMove; // phase 1, 18 moves each
let cornMove2, edgeMove2, sliceMove2; // phase 2, 10 moves each
let pruneTS, pruneFS, pruneFT, pruneCS, pruneES; // pruning tables (Uint8Array)
let epPerm; // epPerm[m][i]: new ep[i] = old ep[epPerm[m][i]]

function buildMoveTables() {
  twistMove = new Int32Array(2187 * 18);
  flipMove = new Int32Array(2048 * 18);
  sliceMove = new Int32Array(495 * 18);
  cornMove = new Int32Array(40320 * 18);
  cornMove2 = new Int32Array(40320 * 10);
  edgeMove2 = new Int32Array(40320 * 10);
  sliceMove2 = new Int32Array(24 * 10);
  epPerm = [];
  for (let m = 0; m < 18; m++) {
    const c = solvedCube();
    applyMove(c, m);
    epPerm.push(Int8Array.from(c.ep));
  }
  // Twist: corner orientation of the first 7 corners; the 8th follows.
  for (let v = 0; v < 2187; v++) {
    const c = solvedCube();
    let sum = 0;
    for (let i = 0, t = v; i < 7; i++) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; }
    c.co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      const d = solvedCube();
      d.co = c.co.slice();
      applyMove(d, m);
      twistMove[v * 18 + m] = twistIndex(d.co);
    }
  }
  // Flip: edge orientation of the first 11 edges; the 12th follows.
  for (let v = 0; v < 2048; v++) {
    const c = solvedCube();
    let sum = 0;
    for (let i = 0, t = v; i < 11; i++) { c.eo[i] = t % 2; sum += c.eo[i]; t = (t / 2) | 0; }
    c.eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) {
      const d = solvedCube();
      d.eo = c.eo.slice();
      applyMove(d, m);
      flipMove[v * 18 + m] = flipIndex(d.eo);
    }
  }
  // Slice: which 4 slots hold the E-slice edges.
  for (let v = 0; v < 495; v++) {
    const pos = slicePositions(v, [0, 0, 0, 0]);
    const c = solvedCube();
    const rest = [0, 1, 2, 3, 4, 5, 6, 7];
    let si = 0, ri = 0;
    for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? 8 + si++ : rest[ri++];
    for (let m = 0; m < 18; m++) {
      const d = solvedCube();
      d.ep = c.ep.slice();
      applyMove(d, m);
      sliceMove[v * 18 + m] = sliceIndex(d.ep);
    }
  }
  // Corner permutation, all 18 moves and the 10 phase-2 moves.
  const cp = new Array(8);
  for (let v = 0; v < 40320; v++) {
    permFromIndex(v, 8, cp);
    for (let m = 0; m < 18; m++) {
      const d = solvedCube();
      d.cp = cp.slice();
      applyMove(d, m);
      cornMove[v * 18 + m] = permIndex(d.cp);
    }
    for (let k = 0; k < 10; k++) {
      const d = solvedCube();
      d.cp = cp.slice();
      applyMove(d, P2_MOVES[k]);
      cornMove2[v * 10 + k] = permIndex(d.cp);
    }
  }
  // U/D-edge permutation and E-slice permutation, phase-2 moves only.
  // Both are only defined inside G1, where the two edge sets stay apart.
  const ep = new Array(12);
  for (let v = 0; v < 40320; v++) {
    permFromIndex(v, 8, cp);
    for (let i = 0; i < 8; i++) ep[i] = cp[i];
    for (let i = 8; i < 12; i++) ep[i] = i;
    for (let k = 0; k < 10; k++) {
      const d = solvedCube();
      d.ep = ep.slice();
      applyMove(d, P2_MOVES[k]);
      edgeMove2[v * 10 + k] = permIndex(d.ep.slice(0, 8));
    }
  }
  const sp = new Array(4);
  for (let v = 0; v < 24; v++) {
    permFromIndex(v, 4, sp);
    for (let i = 0; i < 8; i++) ep[i] = i;
    for (let i = 0; i < 4; i++) ep[8 + i] = 8 + sp[i];
    for (let k = 0; k < 10; k++) {
      const d = solvedCube();
      d.ep = ep.slice();
      applyMove(d, P2_MOVES[k]);
      sliceMove2[v * 10 + k] = permIndex(d.ep.slice(8).map((e) => e - 8));
    }
  }
}

// Breadth-first distances over a pair of coordinates: state = a * sizeB + b,
// moved by moveA on a and moveB on b. 255 means unreached.
function buildPrune(sizeA, sizeB, moveA, moveB, nMoves) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++];
    const a = (s / sizeB) | 0;
    const b = s % sizeB;
    const d = dist[s] + 1;
    const baseA = a * nMoves;
    const baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[baseA + m] * sizeB + moveB[baseB + m];
      if (dist[ns] === 255) { dist[ns] = d; queue[tail++] = ns; }
    }
  }
  return dist;
}

function buildPruningTables() {
  pruneTS = buildPrune(2187, 495, twistMove, sliceMove, 18);
  pruneFS = buildPrune(2048, 495, flipMove, sliceMove, 18);
  // Corner and edge orientation together: the strongest single phase-1
  // bound (4,478,976 states), worth its build time.
  pruneFT = buildPrune(2048, 2187, flipMove, twistMove, 18);
  pruneCS = buildPrune(40320, 24, cornMove2, sliceMove2, 10);
  pruneES = buildPrune(40320, 24, edgeMove2, sliceMove2, 10);
}

// --- two-phase depth-first search ---------------------------------------
// Mutable search state, kept in module variables so the inner loops stay
// tight. Budgets are node counts only: no clock is ever read.
let nodes = 0; // nodes visited by the current solveCube() call
let nodeLimit = 0; // its node cap
let aborted = false; // set when a cap is hit; unwinds the search
let totalNodes = 0; // nodes visited over the whole run
let TW = 0, FL = 0, SL = 0, CP = 0; // phase-1 coordinates of the current node
let C2 = 0, E2 = 0, S2 = 0; // phase-2 coordinates of the current node
const EP = [];
for (let i = 0; i < 13; i++) EP.push(new Int8Array(12));
const path1 = new Int8Array(13); // phase-1 moves, at most 12
const path2 = new Int8Array(19); // phase-2 moves

function edgeUDIndex(ep) {
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (ep[j] < ep[i]) c++;
    idx += c * FACT[7 - i];
  }
  return idx;
}
function slicePermIndex(ep) {
  let idx = 0;
  for (let i = 0; i < 4; i++) {
    let c = 0;
    for (let j = i + 1; j < 4; j++) if (ep[8 + j] < ep[8 + i]) c++;
    idx += c * FACT[3 - i];
  }
  return idx;
}

// Phase-2 search: finish a cube already in G1 within maxD2 moves.
// Returns true on success, with foundD2 the depth of the solved node.
function dfs2(depth, maxD2, lastFace) {
  nodes++;
  totalNodes++;
  if (nodes > nodeLimit) { aborted = true; return false; }
  if (C2 === 0 && E2 === 0 && S2 === 0) return true;
  if (depth === maxD2) return false;
  const bound = Math.max(pruneCS[C2 * 24 + S2], pruneES[E2 * 24 + S2]);
  if (bound > maxD2 - depth) return false;
  for (let k = 0; k < 10; k++) {
    const face = P2_FACE[k];
    if (face === lastFace) continue;
    // Never take an opposite-face pair in reverse order (U D allowed, D U not).
    if (lastFace >= 0 && (face + 3) % 6 === lastFace && face < lastFace) continue;
    const sC = C2, sE = E2, sS = S2;
    C2 = cornMove2[C2 * 10 + k];
    E2 = edgeMove2[E2 * 10 + k];
    S2 = sliceMove2[S2 * 10 + k];
    path2[depth] = P2_MOVES[k];
    if (dfs2(depth + 1, maxD2, face)) return true;
    C2 = sC; E2 = sE; S2 = sS;
    if (aborted) return false;
  }
  return false;
}

// The phase-2 moves, for the G1-entry dedup below: an entry whose last
// phase-1 move is itself a phase-2 move was already covered one move
// earlier, with one more move of phase-2 budget.
const P2_SET = new Set([0, 1, 2, 9, 10, 11, 4, 13, 7, 16]);
let best = null; // best move list found for the cube being solved
let bestLen = 23; // its length; only strictly shorter solutions count

// Phase-1 search: enumerate prefixes of exactly d1 moves; at each one that
// lands in G1, finish in phase 2 with the shortest completion that still
// beats the best solution so far. EP[depth] holds the edge permutation at
// this node (one buffer per depth, so no level can clobber another's).
// Returns false only when the node budget ran out.
function dfs1(depth, d1, lastFace) {
  nodes++;
  totalNodes++;
  if (nodes > nodeLimit) { aborted = true; return false; }
  if (depth === d1) {
    if (TW !== 0 || FL !== 0 || SL !== 0) return true;
    if (d1 > 0 && P2_SET.has(path1[d1 - 1])) return true;
    const eu = edgeUDIndex(EP[depth]);
    const sp = slicePermIndex(EP[depth]);
    const b2 = Math.max(pruneCS[CP * 24 + sp], pruneES[eu * 24 + sp]);
    C2 = CP; E2 = eu; S2 = sp;
    const last = d1 === 0 ? -1 : (path1[d1 - 1] / 3) | 0;
    for (let d2 = b2; d1 + d2 < bestLen; d2++) {
      if (dfs2(0, d2, last)) {
        bestLen = d1 + d2;
        best = [];
        for (let i = 0; i < d1; i++) best.push(path1[i]);
        for (let i = 0; i < d2; i++) best.push(path2[i]);
        return true;
      }
      if (aborted) return false;
    }
    return true;
  }
  const bound1 = Math.max(pruneTS[TW * 495 + SL], pruneFS[FL * 495 + SL], pruneFT[FL * 2187 + TW]);
  if (bound1 > d1 - depth) return true;
  const remAfter = d1 - depth - 1;
  const P0 = EP[depth];
  const P1 = EP[depth + 1];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    // Never take an opposite-face pair in reverse order (U D allowed, D U not).
    if (lastFace >= 0 && (face + 3) % 6 === lastFace && face < lastFace) continue;
    const tw2 = twistMove[TW * 18 + m];
    const fl2 = flipMove[FL * 18 + m];
    const sl2 = sliceMove[SL * 18 + m];
    // Pre-check the child's bound before paying for its edge copy and call.
    if (pruneTS[tw2 * 495 + sl2] > remAfter) continue;
    if (pruneFS[fl2 * 495 + sl2] > remAfter) continue;
    if (pruneFT[fl2 * 2187 + tw2] > remAfter) continue;
    const cp2 = cornMove[CP * 18 + m];
    const P = epPerm[m];
    for (let i = 0; i < 12; i++) P1[i] = P0[P[i]];
    const sTW = TW, sFL = FL, sSL = SL, sCP = CP;
    TW = tw2; FL = fl2; SL = sl2; CP = cp2;
    path1[depth] = m;
    if (!dfs1(depth + 1, d1, face)) return false;
    TW = sTW; FL = sFL; SL = sSL; CP = sCP;
  }
  return true;
}

// Solve one cube within a node allowance, in a single pass: phase-1 depth
// d1 from its lower bound upward, and for every G1 entry the shortest
// phase-2 completion that beats the best solution so far. As shorter
// solutions are found, bestLen shrinks and prunes the rest of the pass.
// Returns the best move list found, or null when the budget ran out first.
function solveCube(cube, allowance) {
  TW = twistIndex(cube.co);
  FL = flipIndex(cube.eo);
  SL = sliceIndex(cube.ep);
  CP = permIndex(cube.cp);
  for (let i = 0; i < 12; i++) EP[0][i] = cube.ep[i];
  const lb = Math.max(pruneTS[TW * 495 + SL], pruneFS[FL * 495 + SL], pruneFT[FL * 2187 + TW]);
  nodes = 0;
  nodeLimit = allowance;
  aborted = false;
  best = null;
  bestLen = 23; // accept solutions of at most 22 moves
  for (let d1 = lb; d1 < bestLen && d1 <= 12; d1++) {
    if (!dfs1(0, d1, -1)) break;
  }
  return best;
}

// --- whole-cube rotations (for solving from three phase-1 axes) ---------
// Each facelet's 3D position and outward normal, from the kit's net.
// Facelet (face, r, c) is row r, column c of that face as seen from outside.
function faceletGeom(face, r, c) {
  switch (face) {
    case 0: return [[c - 1, 1, r - 1], [0, 1, 0]]; // U
    case 1: return [[1, 1 - r, 1 - c], [1, 0, 0]]; // R
    case 2: return [[c - 1, 1 - r, 1], [0, 0, 1]]; // F
    case 3: return [[c - 1, -1, 1 - r], [0, -1, 0]]; // D
    case 4: return [[-1, 1 - r, c - 1], [-1, 0, 0]]; // L
    default: return [[1 - c, 1 - r, -1], [0, 0, -1]]; // B
  }
}
// The three phase-1 axes: the cube as given (U/D axis), turned so R sits
// on U (R/L axis), and turned so F sits on U (F/B axis). Each entry holds
// the facelet permutation of the turn and the face map taking a move on
// the turned cube back to the same turn on the original cube (a rotation
// preserves clockwise, so only the face changes, never the power). The
// face map is read off the permutation's centres, so the two agree by
// construction.
const AXES = (() => {
  const key = (p, n) => p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2];
  const byKey = new Map();
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const [p, n] = faceletGeom(f, r, c);
    byKey.set(key(p, n), f * 9 + r * 3 + c);
  }
  const permFor = (inv) => {
    const perm = new Array(54);
    for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const [p, n] = faceletGeom(f, r, c);
      perm[f * 9 + r * 3 + c] = byKey.get(key(inv(p), inv(n)));
    }
    return perm;
  };
  const axis = (inv) => {
    if (inv === null) return { perm: null, map: null };
    const perm = permFor(inv);
    const map = [0, 1, 2, 3, 4, 5].map((f) => (perm[f * 9 + 4] / 9) | 0);
    return { perm, map };
  };
  return [axis(null), axis((p) => [p[1], -p[0], p[2]]), axis((p) => [p[0], -p[2], p[1]])];
})();

function rotateFacelets(s, perm) {
  let out = '';
  for (let i = 0; i < 54; i++) out += s[perm[i]];
  return out;
}

// Solve one cube from all three axes within a node allowance, keeping the
// shortest solution. The allowance is split across the axes with rollover:
// an axis that finishes early leaves its remainder to the later ones.
function solveCube3(facelets, allowance) {
  let bestOverall = null;
  const spent0 = totalNodes;
  for (let a = 0; a < 3; a++) {
    const remaining = allowance - (totalNodes - spent0);
    if (remaining <= 0) break;
    const axisAllowance = Math.floor(remaining / (3 - a));
    const s = AXES[a].perm === null ? facelets : rotateFacelets(facelets, AXES[a].perm);
    const cube = cubeFromFacelets(s);
    if (cube === null) continue;
    const moves = solveCube(cube, axisAllowance);
    if (moves === null) continue;
    const back = AXES[a].map === null ? moves : moves.map((m) => AXES[a].map[(m / 3) | 0] * 3 + (m % 3));
    if (bestOverall === null || back.length < bestOverall.length) bestOverall = back;
  }
  return bestOverall;
}

// --- driver ---------------------------------------------------------------
const TOTAL_NODE_ALLOWANCE = 80000000;
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function main() {
  buildMoveTables();
  buildPruningTables();
  const ids = readdirSync(INPUT_DIR).sort();
  let pool = TOTAL_NODE_ALLOWANCE;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const allowance = Math.floor(pool / (ids.length - i));
    const spent0 = totalNodes;
    let moves = null;
    let facelets = '';
    try {
      facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    } catch {
      facelets = '';
    }
    const cube = cubeFromFacelets(facelets);
    if (cube !== null) moves = solveCube3(facelets, allowance);
    pool -= totalNodes - spent0;
    if (pool < 0) pool = 0;
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves === null ? '\n' : moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
    console.error(`${id}: ${moves === null ? 'unsolved' : moves.length + ' moves'} (${totalNodes - spent0} nodes)`);
  }
  console.error(`total nodes: ${totalNodes}`);
}

main();
