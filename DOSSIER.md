# Dossier — Rubik's Cube solver (rubiks-cube-solver-01-run-20261129)

Entry for make.fun's "Build the best Rubik's Cube solver, 29 November 2026"
($175, 50 places). One program, `main.ts`, answers a set of 10 scrambled
3x3x3 cubes in one run, each with a move string in the half-turn metric.
Scoring per instance: 200 points for solving, plus 800 x min(1, par/moves)^2,
where par is the scramble length less two moves (14–16).

## Algorithm (implemented from scratch in main.ts)

Herbert Kociemba's two-phase algorithm. Phase 1 drives the cube into the
subgroup G1 (corners and edges oriented, E-slice edges in the E-slice) with
the 18 face turns; phase 2 finishes it with the 10 turns that preserve G1
(U, D quarter/half turns; R, L, F, B half turns).

- Coordinates: corner orientation (2,187), edge orientation (2,048),
  E-slice combination (495), corner permutation (40,320), U/D-edge
  permutation (40,320), E-slice permutation (24).
- Pruning tables built at run time by breadth-first search from the solved
  cube: (twist, slice), (flip, slice), (flip, twist) (4,478,976 states),
  (corner perm, slice perm), (edge perm, slice perm). No lookup data is
  shipped; the repository is one ~20 KB source file.
- Search: a single pass per orientation — phase-1 depth from its lower
  bound upward to 12, and for every G1 entry the shortest phase-2
  completion (iterative deepening on phase-2 depth) that still beats the
  best solution so far. G1 entries whose last move is itself a phase-2
  move are skipped (already covered from one move earlier). A parent-side
  bound pre-check skips moves that cannot reach G1 in the remaining depth
  before paying for the edge copy and the recursive call.
- Three orientations: the whole search runs with U/D, R/L and F/B as the
  phase-1 axis (whole-cube rotations computed from a 3D facelet model) and
  keeps the shortest of the three.
- Budget: 80,000,000 search nodes for the whole set, split across cubes
  and axes with rollover. Budgets are node counts only — the program never
  reads the wall clock — so two runs write byte-identical outputs
  (verified: two full runs on the practice set diffed identical).

The six face turns and the facelet order follow the kit's published cube
specification (program/generator/subject/cube.mjs), which the checker
replays answers with. The search, coordinates, tables and rotations are
original to this file; the kit's baseline solver (baselines/two-phase) was
read to understand the search structure but none of its code was copied.

## Measured results (kit scorer, program/scorer/score.ts)

| set | score / 1,000,000 | mean moves | time |
|---|---|---|---|
| practice (kit) | 711,750 | 18.6 | 15–18 s |
| random set 1 (kit generator, seed sha256("test-set-1-rubiks")) | 699,151 | 18.7 | 18 s |
| random set 2 (kit generator, seed sha256("test-set-2-rubiks")) | 742,490 | 18.3 | 25 s |

Practice set per instance (moves / par): i001 16/14, i002 19/15, i003
16/14, i004 20/14, i005 17/16, i006 20/14, i007 20/14, i008 19/15, i009
20/16, i010 19/15. All 10 answered, passed = 1.

House baseline (make.fun's own two-phase 1.0.0, first solution ≤ 22 moves)
on the same sets: practice 564,967; random set 1: 565,661. This entry beats
it by roughly +135,000 to +147,000 points on every set measured. With the
same 3,000,000-node budget per cube, an early version of this solver using
the baseline's pruning tables reached identical lengths to the baseline;
this entry's edge over the baseline comes from the stronger
(flip, twist) pruning table, the three orientations, and running
each search to completion instead of stopping at the first solution.

## Things tried and not kept

- Mirror-image and inverse-cube variants: both map back to valid solutions
  (verified against the kit checker). Inverse helped on 2 of 3 test cubes
  (−2 and −1 moves), mirror on none. Not included: doubling the variants
  would roughly double run time (~29 s) for an expected gain of only
  ~20,000 points, against the 60-second wall budget.
- A per-length iterative-deepening driver (re-searching for N = 22, 21,
  20, …): re-enumerates the phase-1 prefixes for every N and was strictly
  slower than the single-pass structure; replaced.
- Larger node budgets: past ~30M nodes the three-axis pass is already
  exhaustive for these cubes (the two-phase optimum over three axes), so
  extra nodes buy nothing on sets like these.

## Bugs found while building

1. The E-slice combination rank gave the solved cube index 494 instead of
   0, so the pruning BFS was anchored at the wrong state and "G1" was
   mis-detected; every solution was invalid. Fixed by counting the rank
   down from the solved positions.
2. The phase-1 edge permutation was kept in two buffers swapped on
   entry/exit; a deeper level overwrote the parent's saved buffer. Fixed
   with one buffer per depth.
3. The first search structure dived to phase-1 depth 12 before trying
   shorter prefixes, so its first solution was 22 moves; replaced with
   the single-pass structure above.

## Files

- `main.ts` — the whole solver (entrypoint the grader runs).
- `README.md` — badges, run instructions, algorithm summary.
- `LICENSE` — MIT.
- `.makefun/owner.json` — `{"wallet": "EWykw48Cdkcn9iQ2quzXpq9c17MaWmcdRgRwyoAsC7dy"}`.

No fees were paid, no wallet transaction was signed, nothing was submitted
(the repository does not exist yet; creation and submission are the
coordinator's job). No secrets are committed; the only wallet value in the
repo is the public proxy wallet address in `.makefun/owner.json`, as the
kit requires.
