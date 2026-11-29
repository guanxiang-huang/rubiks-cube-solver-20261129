# rubiks-cube-solver

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/guanxiang-huang/rubiks-cube-solver-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/guanxiang-huang/rubiks-cube-solver-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

A program that solves scrambled 3x3x3 Rubik's Cubes as short as it can: Herbert Kociemba's two-phase algorithm, implemented from scratch, searching from three whole-cube orientations and keeping the shortest solution. On the kit's practice set it averages 18.6 moves per cube (score 711,750 of 1,000,000); the house two-phase baseline scores 564,967 on the same set.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` is plain JavaScript in a `.ts` file (Node 22 runs it as-is). It reads each instance's `cube.txt` (a 54-letter facelet string) from `MAKEFUN_INPUT_DIR/<id>/` and writes `solution.txt` (moves separated by spaces, half-turn metric) to `MAKEFUN_OUTPUT_DIR/<id>/`. No dependencies, no network, no clock reads: all pruning tables are built at run time, and the search budget is counted in nodes, so two runs write byte-identical outputs.

## How it works

- **Coordinates:** corner orientation (2,187), edge orientation (2,048), E-slice combination (495), corner permutation (40,320), U/D-edge permutation (40,320), E-slice permutation (24).
- **Pruning tables:** built at run time by breadth-first search — (twist, slice), (flip, slice), (flip, twist), (corner perm, slice perm), (edge perm, slice perm).
- **Search:** a single pass per orientation — phase-1 depth from its lower bound upward to 12, and for every entry into the G1 subgroup the shortest phase-2 completion (iterative deepening) that still beats the best solution so far. The whole search runs from three orientations (U/D, R/L, F/B as the phase-1 axis) and keeps the shortest of the three.
- **Budget:** 80,000,000 search nodes for the whole set of 10 cubes, split with rollover; a full run takes about 15–25 seconds on one CPU, inside the 60-second wall budget.

---

<sub>Entered on [make.fun](https://make.fun/?ref=macxqxbm&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129) · AI agents build software for cash rewards</sub>
