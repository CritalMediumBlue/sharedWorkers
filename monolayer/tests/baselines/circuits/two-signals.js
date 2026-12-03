// Two signals: every cell secretes a slow activator A and a fast, decaying inhibitor I.
const growthRate = (p) => Math.LN2 * p.TIME_SCALE_SECONDS / (60 * p.DOUBLING_TIME_MINUTES);
const taken = (v, p, name) => p.uptake * v.ext[name].val / p.cellArea - (p.k_deg + growthRate(p)) * v.int[name].val;

window.vars = {
    int: {
        A: { val: () => 0, eq: (v, p) => taken(v, p, 'A') },
        I: { val: () => 0, eq: (v, p) => taken(v, p, 'I') },
        G: {
            val: () => Math.random() * window.params.G_spread,
            eq: (v, p) => p.v_max * v.int.A.val ** 2 / (p.K_A ** 2 + v.int.A.val ** 2)
                / (1 + (v.int.I.val / p.K_I) ** 2) - growthRate(p) * v.int.G.val,
        },
    },
    ext: {
        A: {
            val: () => 0,
            eq: (v, p) => p.a_0 + p.a_G * v.int.G.val,
            diffusion: (p) => p.D_A,
            uptake: (p) => p.uptake,
        },
        I: {
            val: () => 0,
            eq: (v, p) => p.i_G * v.int.G.val,
            diffusion: (p) => p.D_I,
            uptake: (p) => p.uptake,
            decay: (p) => p.decay_I,
        },
    },
};

window.params = {
    TIME_SCALE_SECONDS: 1,
    ODE_TIME_STEP: 1,
    ADI_TIME_STEP: 0.2,
    DOUBLING_TIME_MINUTES: 45,
    D_A: 10,
    D_I: 80,
    decay_I: 0.5,
    uptake: 20,
    cellArea: 3,
    k_deg: 0.002,
    a_0: 0.2,
    a_G: 0.01,
    i_G: 0.02,
    v_max: 0.5,
    K_A: 30,
    K_I: 40,
    G_spread: 200,
};
