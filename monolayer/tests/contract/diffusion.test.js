import { describe, it, expect } from 'vitest';
import { ADI, setADIProperties, updateSinksAndSources } from 'handy-diffusion';

const W = 200, H = 120, DX = 0.5, D = 40;
const DT = 0.2;
const UPTAKE = 30.6, SECRETION = 2.2;
const CELL_AREA = 3.4;

const grid = () => new Float64Array(W * H);
const idx = (i, j) => j * W + i;

function run(conc, sinks, sources, steps, dt = DT) {
    setADIProperties(W, H, D, DX, dt);
    for (let s = 0; s < steps; s++) {
        updateSinksAndSources(sinks, sources);
        ADI(conc, 1);
    }
    return conc;
}

describe('the solver in the engine regime', () => {
    it('relaxes a uniform lawn of producers to c = q/k', () => {
        const conc = grid();
        const sinks = grid().fill(UPTAKE / (DX * DX));
        const sources = grid().fill(SECRETION / (DX * DX));
        run(conc, sinks, sources, 400);

        const expected = SECRETION / UPTAKE;
        for (const v of [conc[idx(5, 5)], conc[idx(100, 60)], conc[idx(W - 1, H - 1)]]) {
            expect(v).toBeCloseTo(expected, 6);
        }
    });

    it('keeps the field non-negative and finite with strong localised sinks', () => {
        const conc = grid();
        const sinks = grid();
        const sources = grid();
        for (let j = 2; j < H - 2; j += 4) {
            for (let i = 2; i < W - 2; i += 4) {
                sinks[idx(i, j)] = UPTAKE / (DX * DX);
                if ((i + j) % 8 === 0) sources[idx(i, j)] = SECRETION / (DX * DX);
            }
        }
        run(conc, sinks, sources, 200);

        let min = Infinity, max = -Infinity;
        for (const v of conc) {
            expect(Number.isFinite(v)).toBe(true);
            if (v < min) min = v;
            if (v > max) max = v;
        }
        expect(min).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThan(SECRETION / UPTAKE * 10);
    });

    it('conserves mass when there is mass to conserve', () => {
        const conc = grid().fill(0.05);
        const sinks = grid();
        const sources = grid();
        const before = conc.reduce((s, v) => s + v, 0);
        run(conc, sinks, sources, 300);
        const after = conc.reduce((s, v) => s + v, 0);
        expect(Math.abs(after - before) / before).toBeLessThan(1e-12);
    });

    it('adds exactly the secreted mass when nothing takes it up', () => {
        const conc = grid();
        const sinks = grid();
        const sources = grid();
        const rate = SECRETION / (DX * DX);
        const producers = 50;
        for (let n = 0; n < producers; n++) sources[idx(10 + n * 3, 60)] = rate;

        const steps = 100;
        run(conc, sinks, sources, steps);
        const total = conc.reduce((s, v) => s + v, 0);
        expect(total).toBeCloseTo(producers * rate * steps * DT, 6);
    });

    it('gives a flat producer boundary the predicted decay length', () => {
        const PHI = 0.71;
        const kappa = UPTAKE * PHI / CELL_AREA;
        const lambda = Math.sqrt(D / kappa);
        expect(lambda).toBeCloseTo(2.5, 2);
        const conc = grid();
        const sinks = grid().fill(kappa);
        const sources = grid();
        for (let j = 0; j < H; j++) {
            for (let i = 0; i < 50; i++) sources[idx(i, j)] = SECRETION / (DX * DX);
        }
        run(conc, sinks, sources, 3000);

        const j0 = Math.floor(H / 2);
        const xs = [], ys = [];
        for (let i = 60; i < 110; i++) {
            xs.push(i * DX);
            ys.push(Math.log(conc[idx(i, j0)]));
        }
        const n = xs.length;
        const mx = xs.reduce((a, b) => a + b, 0) / n;
        const my = ys.reduce((a, b) => a + b, 0) / n;
        let num = 0, den = 0;
        for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
        const fitted = -1 / (num / den);
        expect(fitted).toBeGreaterThan(0.97 * lambda);
        expect(fitted).toBeLessThan(1.03 * lambda);
    });

    it('agrees with itself when the time step is halved', () => {
        const make = () => {
            const sinks = grid(), sources = grid();
            for (let j = 4; j < H - 4; j += 6) {
                for (let i = 4; i < W - 4; i += 6) {
                    sinks[idx(i, j)] = UPTAKE / (DX * DX);
                    if (((i / 6 | 0) + (j / 6 | 0)) % 2 === 0) sources[idx(i, j)] = SECRETION / (DX * DX);
                }
            }
            return { sinks, sources };
        };
        const a = grid(), b = grid();
        const fa = make(), fb = make();
        run(a, fa.sinks, fa.sources, 200, DT);
        run(b, fb.sinks, fb.sources, 400, DT / 2);

        let maxDiff = 0, maxVal = 0;
        for (let n = 0; n < a.length; n++) {
            maxDiff = Math.max(maxDiff, Math.abs(a[n] - b[n]));
            maxVal = Math.max(maxVal, Math.abs(b[n]));
        }
        expect(maxDiff / maxVal).toBeLessThan(0.02);
    });

    it('returns a usable value AT a source node, which is where the engine reads', () => {
        const conc = grid();
        const sinks = grid().fill(UPTAKE / CELL_AREA);
        const sources = grid();
        const si = 100, sj = 60;
        sources[idx(si, sj)] = SECRETION / (DX * DX);
        run(conc, sinks, sources, 2000);

        const atSource = conc[idx(si, sj)];
        expect(Number.isFinite(atSource)).toBe(true);
        expect(atSource).toBeGreaterThan(0);
        expect(atSource).toBeGreaterThan(conc[idx(si + 1, sj)]);
        expect(atSource).toBeGreaterThan(conc[idx(si, sj + 1)]);
        let max = -Infinity;
        for (const v of conc) if (v > max) max = v;
        expect(atSource).toBe(max);
    });
});
