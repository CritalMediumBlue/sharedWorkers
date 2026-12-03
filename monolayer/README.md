# monolayer

Signalling circuits in a growing bacterial monolayer, as a literate program.

```bash
npm install
npm test                          # unit and contract tests
npm run batch -- runs/demo.json   # an example batch: one circuit, one parameter swept
npm run dev                       # the browser interface
```

## Where things are

| | |
|---|---|
| `docs/*.qmd` | **the source**: every chapter explains the code it contains |
| `circuits/` | the example circuits: start here to write your own |
| `src/` | the engine and the browser interface (generated from `docs/`) |
| `scripts/` | the headless batch runner (generated) |
| `runs/` | batch configurations |
| `data/` | a small demo trajectory file |
| `tests/`, `tools/` | contract tests, regression baselines and the tools that run them (generated) |

The code files are generated from the chapters with [Entangled](https://entangled.github.io):
change a chapter, then run `npm run tangle` (needs `pip install entangled-cli==2.4.0`). Editing a
generated file directly is undone by the next tangle, and CI fails if the two disagree.

To read the chapters as a website: `quarto preview docs`. Good first pages:

- `docs/index.qmd`: what the simulator does and what it assumes;
- `docs/circuits.qmd`: how to write a circuit;
- `docs/batch.qmd`: how to run many simulations;
- `docs/tests.qmd`: what is tested, and why.
