// Secrete and sense: producers secrete a signal S; every cell takes S up and expresses G in response.
const growthRate = (p) => Math.LN2 * p.TIME_SCALE_SECONDS / (60 * p.DOUBLING_TIME_MINUTES);
const hill = (x, K, n) => x ** n / (K ** n + x ** n);

window.vars = {
    int: {
        producer: {
            val: () => (Math.random() < window.params.producerFraction ? 1 : 0),
            eq: () => 0,
        },
        S: {
            val: () => 0,
            eq: (v, p) => p.uptake * v.ext.S.val / p.cellArea - (p.k_deg + growthRate(p)) * v.int.S.val,
        },
        G: {
            val: () => 0,
            eq: (v, p) => p.basal + p.v_max * hill(v.int.S.val, p.K, p.n) - growthRate(p) * v.int.G.val,
        },
    },
    ext: {
        S: {
            val: () => 0,
            eq: (v, p) => p.secretion * v.int.producer.val,
            diffusion: (p) => p.D_S,
            uptake: (p) => p.uptake,
        },
    },
};

window.params = {
    TIME_SCALE_SECONDS: 1,
    ODE_TIME_STEP: 1,
    ADI_TIME_STEP: 0.2,
    DOUBLING_TIME_MINUTES: 45,
    D_S: 40,
    uptake: 20,
    cellArea: 3,
    secretion: 2,
    producerFraction: 0.5,
    k_deg: 0.002,
    basal: 0.01,
    v_max: 0.5,
    K: 150,
    n: 2,
};
