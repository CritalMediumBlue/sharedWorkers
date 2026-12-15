# Trajectory data

`demo-trajectories.json` (2.4 MB) is a 40-frame excerpt of a growing colony in a 100 × 60 µm
chamber, from an earlier Box2D simulation with 1 µm-wide cells: 977 cells in the first frame and
1179 in the last. New trajectory files are written by
[Rapier-for-bacteria](https://github.com/CritalMediumBlue/Rapier-for-bacteria), whose cells are 0.8 µm
wide, the engine's default `CELL_WIDTH`. The examples, the tests and the regression
baselines use the demo file, so it must not change. If it did, the recorded baselines would no
longer match.

For real runs, generate a full trajectory file with Rapier-for-bacteria and point a batch
configuration (`"data": …`) or the browser at it. Large trajectory files belong outside the
repository. The format is described in `docs/engine-trajectories.qmd`.
