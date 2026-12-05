# sharedWorkers

**monolayer**: an agent-based simulator of signalling circuits in a growing bacterial monolayer,
written as a literate program.

Each cell carries a signalling circuit that you write as a short JavaScript file. The cells' motion
and division are replayed from a trajectory file, such as one written by
[Rapier-for-bacteria](https://github.com/CritalMediumBlue/Rapier-for-bacteria). The engine
integrates the circuit inside every cell and solves the diffusion of every extracellular species on
a grid. Simulations run headless in batches or live in the browser, several at once in
SharedWorkers, which is where the repository's name comes from.

Everything lives in [`monolayer/`](monolayer). Start with its
[README](monolayer/README.md) or, better, its documentation in
[`monolayer/docs/`](monolayer/docs/index.qmd).
