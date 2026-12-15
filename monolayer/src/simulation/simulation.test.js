import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { setModel, parameters, intEquations, interiorManager, concentrationsState, orphanCount } from './intracellular/cytoplasmState.js';
import { reactionHalfStep } from './intracellular/cytoplasmUpdater.js';
import * as signalling from './signalling.js';
import { couplingSettings, footprint, readField, writeField } from './coupling.js';
import { createSeededMath, evaluateEquations, validateCircuit } from './equations.js';
import { processFileData } from './dataProcessor.js';
import { packTrajectories, frameCells, frameCount } from './trajectories.js';
import { doublingTimeMinutes } from './stateManager.js';
import { createBacteriumSystem, updateSimulation } from './simulationManager.js';
import { CONFIG } from '../config.js';

const config = { GRID: { WIDTH: 4, HEIGHT: 3 } };

const quiet = { val: () => 0, eq: () => 0, diffusion: () => 40, uptake: () => 0 };

const makeModel = (rate, tag) => ({
    params: { rate, tag },
    vars: {
        int: { G: { val: () => 1, eq: (vars, params) => -params.rate * vars.int.G.val } },
        ext: { S: quiet },
    },
});

const load = ({ params, vars }, cells = [{ id: 1 }]) =>
    setModel(params, vars, config, cells, Object.fromEntries(cells.map((c) => [c.id, 0])));

const grid = { GRID: { WIDTH: 20, HEIGHT: 12, dx: 0.5 } };
const cell = (id, x = 0, y = 0) => ({ id, x, y, angle: 0, longAxis: 2, length: 2 });
const total = (field) => field.reduce((a, b) => a + b, 0) * 0.5 * 0.5;
const steps = { ODE_TIME_STEP: 1, ADI_TIME_STEP: 0.2 };

describe('setModel', () => {
    it('replaces the previous model when a new one is loaded', () => {
        load(makeModel(1, 'A'));
        expect(parameters.tag).toBe('A');
        load(makeModel(2, 'B'));
        expect(parameters.tag).toBe('B');
        expect(parameters.rate).toBe(2);
        expect(intEquations.G({ int: { G: { val: 1 } } }, parameters)).toBe(-2);
    });

    it('can load the same circuit again after it has run (reset)', () => {
        const model = makeModel(1, 'A');
        Object.assign(model.params, steps);
        const cells = [cell(1)];
        signalling.setModel(model.params, model.vars, grid, cells, { 1: 0 });
        signalling.updateSignallingCircuit(cells, 12, 20, 0.5, 1);
        expect(interiorManager.G.get(1)).toBeLessThan(1);
        expect(() => signalling.setModel(model.params, model.vars, grid, cells, { 1: 0 })).not.toThrow();
        expect(interiorManager.G.get(1)).toBe(1);
    });

    it('never changes the circuit it was given', () => {
        const model = makeModel(1, 'A');
        const { val, eq } = model.vars.int.G;
        const cells = [cell(1)];
        signalling.setModel({ ...model.params, ...steps }, model.vars, grid, cells, { 1: 0 });
        signalling.updateSignallingCircuit(cells, 12, 20, 0.5, 1);
        expect(model.vars.int.G).toEqual({ val, eq });
    });
});

describe('RK4 reaction step', () => {
    it('integrates exponential decay to RK4 accuracy', () => {
        const rate = 3, h = 0.1;
        load(makeModel(rate, 'decay'));
        const footprints = new Map([[1, { nodes: Int32Array.of(0), weights: Float64Array.of(1) }]]);
        for (let step = 0; step < 10; step++) reactionHalfStep(footprints, h, concentrationsState);
        const z = -rate * h;
        const rk4 = (1 + z + z ** 2 / 2 + z ** 3 / 6 + z ** 4 / 24) ** 10;
        expect(interiorManager.G.get(1)).toBeCloseTo(rk4, 12);
        expect(interiorManager.G.get(1)).toBeCloseTo(Math.exp(-rate * h * 10), 4);
    });
});

describe('diffusion at steady state', () => {
    const cells = [cell(1, 1, 0), cell(2, -1.5, 1)];
    const model = (tolerance) => {
        let drawn = 0;
        return {
            params: { k: 30.6, q: 2.2, D: 40, ...steps, DIFFUSION_STEADY_TOLERANCE: tolerance },
            vars: {
                int: { producer: { val: () => (drawn++ === 0 ? 1 : 0), eq: () => 0 } },
                ext: { S: { val: () => 0, eq: (v, p) => p.q * v.int.producer.val, diffusion: (p) => p.D, uptake: (p) => p.k } },
            },
        };
    };
    const run = (tolerance, seconds = 60) => {
        const { params, vars } = model(tolerance);
        signalling.setModel(params, vars, grid, cells, { 1: 0, 2: 0 });
        const { concentrations } = signalling.updateSignallingCircuit(cells, 12, 20, 0.5, seconds);
        return Float64Array.from(concentrations.S.conc);
    };
    const maxRelativeDifference = (a, b) =>
        Math.max(...a.map((v, i) => Math.abs(v - b[i]))) / Math.max(...b.map(Math.abs));

    it('gives the same field as diffusing at every step', () => {
        expect(maxRelativeDifference(run(1e-6), run(0))).toBeLessThan(1e-5);
    });

    it('recomputes the field when a parameter changes', () => {
        const before = run(1e-6);
        signalling.setParameter('D', 10);
        const { concentrations } = signalling.updateSignallingCircuit(cells, 12, 20, 0.5, 60);
        expect(maxRelativeDifference(Float64Array.from(concentrations.S.conc), before)).toBeGreaterThan(1e-3);
    });
});

describe('extracellular species are independent', () => {
    const cells = [cell(1)];
    const species = (D, k, decay) => ({
        val: () => 0, eq: () => 2, diffusion: () => D, uptake: () => k, ...(decay !== undefined && { decay: () => decay }),
    });
    const fields = (ext, seconds = 20) => {
        signalling.setModel({ ...steps, DIFFUSION_STEADY_TOLERANCE: 0 }, { int: {}, ext }, grid, cells, { 1: 0 });
        const { concentrations } = signalling.updateSignallingCircuit(cells, 12, 20, 0.5, seconds);
        return Object.fromEntries(Object.entries(concentrations).map(([name, s]) => [name, Float64Array.from(s.conc)]));
    };

    it('each species diffuses with its own coefficient', () => {
        const both = fields({ slow: species(5, 1), fast: species(80, 1) });
        expect(both.slow).toEqual(fields({ slow: species(5, 1) }).slow);
        expect(both.fast).toEqual(fields({ fast: species(80, 1) }).fast);
        const node = 6 * 20 + 9;
        expect(both.slow[node]).toBeGreaterThan(both.fast[node]);
    });

    it('a bulk decay rate removes signal everywhere at that rate', () => {
        const k = 0.1, t = 20;
        const decayed = total(fields({ S: species(40, 0, k) }, t).S);
        expect(decayed / (2 * (1 - Math.exp(-k * t)) / k)).toBeCloseTo(1, 3);
        expect(total(fields({ S: species(40, 0) }, t).S)).toBeCloseTo(2 * t, 8);
    });

    it('rejects a negative or non-numeric transport rate', () => {
        expect(() => fields({ S: species(-1, 0) })).toThrow(/diffusion of extracellular species S/);
        expect(() => fields({ S: species(40, NaN) })).toThrow(/uptake of extracellular species S/);
    });
});

describe('seeded circuits', () => {
    const circuit = `
        window.vars = { int: { producer: { val: () => (Math.random() < window.params.p ? 1 : 0), eq: () => 0 } }, ext: {} };
        window.params = { p: 0.5, TIME_SCALE_SECONDS: 1, ODE_TIME_STEP: 1, ADI_TIME_STEP: 0.2, DOUBLING_TIME_MINUTES: 45 };`;
    const draw = (math, n = 50) => {
        const { vars } = evaluateEquations(circuit, math);
        return Array.from({ length: n }, () => vars.int.producer.val());
    };

    it('reproduces the same draws for the same seed', () => {
        expect(draw(createSeededMath(42).math)).toEqual(draw(createSeededMath(42).math));
    });

    it('gives different draws for different seeds', () => {
        expect(draw(createSeededMath(1).math)).not.toEqual(draw(createSeededMath(2).math));
    });

    it('restarts the sequence on reseed, as at Initialize and Reset', () => {
        const seeded = createSeededMath(7);
        const { vars } = evaluateEquations(circuit, seeded.math);
        const first = Array.from({ length: 20 }, () => vars.int.producer.val());
        seeded.reseed(7);
        const second = Array.from({ length: 20 }, () => vars.int.producer.val());
        expect(second).toEqual(first);
    });

    it('leaves the global Math.random untouched', () => {
        const seeded = createSeededMath(3);
        expect(seeded.math.random).not.toBe(Math.random);
        expect(seeded.math.exp(1)).toBe(Math.E);
    });
});

describe('circuit validation', () => {
    const settings = { TIME_SCALE_SECONDS: 1, ODE_TIME_STEP: 1, ADI_TIME_STEP: 0.2, DOUBLING_TIME_MINUTES: 45 };
    const vars = { int: { G: { val: () => 0, eq: () => 0 } }, ext: { S: quiet } };

    it('accepts a complete circuit', () => {
        expect(() => validateCircuit(vars, settings)).not.toThrow();
    });

    it('names every missing engine setting', () => {
        expect(() => validateCircuit(vars, {})).toThrow(/TIME_SCALE_SECONDS[\s\S]*ODE_TIME_STEP[\s\S]*ADI_TIME_STEP[\s\S]*DOUBLING_TIME_MINUTES/);
    });

    it('requires diffusion and uptake for every extracellular species', () => {
        const { diffusion, uptake, ...bare } = quiet;
        expect(() => validateCircuit({ int: {}, ext: { S: bare } }, settings)).toThrow(/vars\.ext\.S\.diffusion[\s\S]*vars\.ext\.S\.uptake/);
    });

    it('requires every parameter to be a number, because each gets a slider', () => {
        expect(() => validateCircuit(vars, { ...settings, label: 'x' })).toThrow(/params\.label/);
    });

    it('accepts COUPLING by name, and only a known one', () => {
        expect(() => validateCircuit(vars, { ...settings, COUPLING: 'node' })).not.toThrow();
        expect(() => validateCircuit(vars, { ...settings, COUPLING: 'caps' })).toThrow(/COUPLING must be one of "line", "node"/);
    });

    it('is applied when a circuit file is evaluated', () => {
        expect(() => evaluateEquations('window.vars = { int: {}, ext: {} }; window.params = {};', Math))
            .toThrow(/DOUBLING_TIME_MINUTES/);
    });
});

describe('reading a trajectory file', () => {
    const file = JSON.stringify({
        1: [{ id: 1, x: 0.04, y: 170.26, an: 0.511, le: 3.6 }],
        2: [{ id: 1, x: 0.1, y: 170.3, an: 0.5, le: 4.4 }],
        3: [{ id: 2, x: 0, y: 170, an: 0, le: 2 }, { id: 3, x: 1, y: 170, an: 0, le: 2 }],
        4: [{ id: 2, x: 0, y: 170, an: 0, le: 2 }, { id: 3, x: 1, y: 170, an: 0, le: 2 }],
        5: [{ id: 4, x: 0, y: 170, an: 0, le: 2 }, { id: 3, x: 1, y: 170, an: 0, le: 2 }],
        lineage: { 1: 0, 2: 1, 3: 1, 4: 2 },
    });

    it('applies the y offset and the rounding conventions', () => {
        const { bacteriaTimeSeries } = processFileData(file, 't.json');
        expect(bacteriaTimeSeries[0][0]).toEqual({ id: 1, x: 0, y: 0.3, angle: 0.52, longAxis: 4, length: 3.6 });
        expect(processFileData(file, 't.json', { yOffset: 0 }).bacteriaTimeSeries[0][0].y).toBe(170.3);
    });

    it('measures the mean lifetime over cells born and divided within the file', () => {
        expect(processFileData(file, 't.json').averageLifetime).toBe(2);
    });
});

describe('packed trajectories', () => {
    const processed = {
        bacteriaTimeSeries: [
            [{ id: 1, x: 0.1, y: -2.3, angle: 0.5, longAxis: 3, length: 3.21 }],
            [{ id: 1, x: 0.2, y: -2.2, angle: 0.52, longAxis: 4, length: 3.54 }, { id: 2, x: 5.5, y: 1.1, angle: -0.3, longAxis: 2, length: 1.87 }],
            [],
        ],
        bacteriaLineage: { 1: 0, 2: 1 },
        averageLifetime: 26.5,
        fileTitle: 'test.json',
    };

    it('returns every frame exactly as parsed', () => {
        const packed = packTrajectories(processed);
        expect(frameCount(packed)).toBe(3);
        processed.bacteriaTimeSeries.forEach((cells, f) => expect(frameCells(packed, f)).toEqual(cells));
        expect(packed.lineage[1]).toBe(0);
        expect(packed.lineage[2]).toBe(1);
        expect(packed.averageLifetime).toBe(26.5);
    });

    it('packs a frame range, counted from its first frame', () => {
        const packed = packTrajectories(processed, { start: 1, end: 2 });
        expect(frameCount(packed)).toBe(1);
        expect(frameCells(packed, 0)).toEqual(processed.bacteriaTimeSeries[1]);
    });

    it('survives structured cloning, as when sent to a worker', () => {
        const copy = structuredClone(packTrajectories(processed));
        expect(frameCells(copy, 1)).toEqual(processed.bacteriaTimeSeries[1]);
    });
});

describe('time steps of a frame', () => {
    const cells = [cell(1)];
    const molecules = (seconds, odeStep, adiStep) => {
        signalling.setModel(
            { q: 2.2, ODE_TIME_STEP: odeStep, ADI_TIME_STEP: adiStep, DIFFUSION_STEADY_TOLERANCE: 0 },
            { int: {}, ext: { S: { val: () => 0, eq: (v, p) => p.q, diffusion: () => 40, uptake: () => 0 } } },
            grid, cells, { 1: 0 });
        const { concentrations } = signalling.updateSignallingCircuit(cells, 12, 20, 0.5, seconds);
        return total(concentrations.S.conc);
    };

    it('diffuses even when the ODE step is shorter than half an ADI step', () => {
        expect(molecules(1, 0.05, 0.2)).toBeCloseTo(2.2, 10);
    });

    it('covers exactly the frame when the steps do not divide it', () => {
        expect(molecules(1, 0.5, 0.2)).toBeCloseTo(2.2, 10);
        expect(molecules(1.4, 1, 0.3)).toBeCloseTo(2.2 * 1.4, 10);
        expect(molecules(101.59, 1, 0.2)).toBeCloseTo(2.2 * 101.59, 8);
    });

    it('rejects a missing time step', () => {
        expect(() => molecules(1, undefined, 0.2)).toThrow(/ODE_TIME_STEP/);
    });
});

describe('cells without a simulated parent', () => {
    it('start from the initial condition instead of NaN', () => {
        const first = [cell(1)];
        const vars = { int: { G: { val: () => 5, eq: () => 0 } }, ext: { S: quiet } };
        signalling.setModel(steps, vars, grid, first, { 1: 0, 2: 99 });
        const later = [...first, cell(2, 2, 1)];
        const { bacteriaDataUpdated } = signalling.updateSignallingCircuit(later, 12, 20, 0.5, 2);
        expect(bacteriaDataUpdated.find((c) => c.id === 2).cytoplasmConcentrations.G).toBe(5);
        expect(orphanCount()).toBe(1);
    });
});

describe('cells outside the grid', () => {
    it('are coupled at the edge of the grid, counted and flagged', () => {
        const cells = [cell(1), cell(2, -40, 0)];
        const vars = { int: { G: { val: () => 1, eq: () => 0 } }, ext: { S: quiet } };
        signalling.setModel(steps, vars, grid, cells, { 1: 0, 2: 0 });
        const { bacteriaDataUpdated } = signalling.updateSignallingCircuit(cells, 12, 20, 0.5, 1);
        expect(bacteriaDataUpdated.find((c) => c.id === 1).offGrid).toBeUndefined();
        expect(bacteriaDataUpdated.find((c) => c.id === 2).offGrid).toBe(true);
        expect(signalling.offGridCount()).toBe(1);
    });
});

describe('cell footprints', () => {
    const [W, H, dx] = [20, 12, 0.5];
    const node = { mode: 'node', cellWidth: 0.8 };
    const line = { mode: 'line', cellWidth: 0.8 };
    const toGrid = ({ x, y }) => [-x / dx + W / 2 - 1, y / dx + H / 2];
    const spreadAlong = ({ nodes, weights }, [ux, uy]) => {
        let sum = 0, gx = 0, gy = 0, variance = 0;
        nodes.forEach((n, k) => { sum += weights[k]; gx += weights[k] * (n % W); gy += weights[k] * Math.floor(n / W); });
        gx /= sum;
        gy /= sum;
        nodes.forEach((n, k) => { variance += weights[k] * (((n % W) - gx) * ux + (Math.floor(n / W) - gy) * uy) ** 2; });
        return { sum, gx, gy, variance: variance / sum };
    };
    const rod = (angle) => ({ id: 1, x: 0.37, y: -0.81, angle, longAxis: 3, length: 2.6 });

    it('of the node coupling is the nearest node, with weight 1', () => {
        const [gx, gy] = toGrid(rod(0.3));
        const { nodes, weights } = footprint(rod(0.3), node, H, W, dx);
        expect([...nodes]).toEqual([Math.round(gy) * W + Math.round(gx)]);
        expect([...weights]).toEqual([1]);
    });

    it('of the line coupling has unit weight, centred on the cell and spread along its axis', () => {
        const span = (2.6 + (Math.PI / 4) * 0.8) / dx;
        const points = Math.ceil(2 * span);
        for (const angle of [0, 0.14, 0.3, 0.5, 0.86]) {
            const along = [Math.sin(Math.PI * angle), Math.cos(Math.PI * angle)];
            const fp = footprint(rod(angle), line, H, W, dx);
            const a = spreadAlong(fp, along), across = spreadAlong(fp, [along[1], -along[0]]);
            const [gx, gy] = toGrid(rod(angle));
            expect(a.sum).toBeCloseTo(1, 12);
            expect(a.gx).toBeCloseTo(gx, 10);
            expect(a.gy).toBeCloseTo(gy, 10);
            const points2 = (span ** 2 / 12) * (1 - 1 / points ** 2);
            expect(a.variance).toBeGreaterThanOrEqual(points2 - 1e-9);
            expect(a.variance).toBeLessThanOrEqual(points2 + 0.25);
            expect(across.variance).toBeLessThanOrEqual(0.25);
        }
    });

    it('reads where it writes, so the grid loses exactly the uptake of what the cell senses', () => {
        const fp = footprint(rod(0.3), line, H, W, dx);
        const field = {
            conc: Float64Array.from({ length: W * H }, (_, k) => 1 + Math.sin(k)),
            sources: new Float64Array(W * H),
            sinks: new Float64Array(W * H),
        };
        writeField(field, fp, 2, 3);
        const lost = field.sinks.reduce((s, sink, k) => s + sink * field.conc[k], 0);
        expect(lost).toBeCloseTo(3 * readField(field.conc, fp), 12);
        expect(field.sources.reduce((a, b) => a + b, 0)).toBeCloseTo(2, 12);
    });

    it('lets a secreting cell sense less of itself than a single node does', () => {
        const selfSignal = (COUPLING) => {
            const ext = { S: { val: () => 0, eq: () => 1, diffusion: () => 40, uptake: () => 0, decay: () => 6.4 } };
            const cells = [rod(0.3)];
            signalling.setModel({ ...steps, COUPLING, DIFFUSION_STEADY_TOLERANCE: 0 }, { int: {}, ext }, grid, cells, { 1: 0 });
            return signalling.updateSignallingCircuit(cells, H, W, dx, 5).bacteriaDataUpdated[0].extracellularConcentrations.S;
        };
        expect(selfSignal('line')).toBeLessThan(0.5 * selfSignal('node'));
    });

    it('refuses an unknown coupling and a cell width that is not positive', () => {
        expect(couplingSettings({})).toEqual({ mode: 'line', cellWidth: 0.8 });
        expect(() => couplingSettings({ COUPLING: 'caps' })).toThrow(/COUPLING/);
        expect(() => couplingSettings({ CELL_WIDTH: 0 })).toThrow(/CELL_WIDTH/);
    });
});

describe('doubling time', () => {
    it('is read from DOUBLING_TIME_MINUTES', () => {
        expect(doublingTimeMinutes({ DOUBLING_TIME_MINUTES: 30 })).toBe(30);
    });

    it('is required, with no silent default', () => {
        expect(() => doublingTimeMinutes({})).toThrow(/DOUBLING_TIME_MINUTES/);
        expect(() => doublingTimeMinutes({ DOUBLING_TIME_MINUTES: 0 })).toThrow(/DOUBLING_TIME_MINUTES/);
    });

    it('does not depend on any circuit parameter, whatever its name', () => {
        expect(doublingTimeMinutes({ growthRate: 1, DOUBLING_TIME_MINUTES: 30 })).toBe(30);
    });
});

describe('the example circuits', () => {
    const folder = new URL('../../circuits/', import.meta.url);
    const files = readdirSync(folder).filter((f) => f.endsWith('.js'));
    const demo = processFileData(readFileSync(new URL('../../data/demo-trajectories.json', import.meta.url), 'utf8'), 'demo');
    const packed = packTrajectories(demo, { start: 1, end: 4 });

    it.each(files)('%s is a valid circuit and runs three frames without NaN', (file) => {
        const seeded = createSeededMath(1);
        const { vars, params } = evaluateEquations(readFileSync(new URL(file, folder), 'utf8'), seeded.math);
        seeded.reseed(1);
        createBacteriumSystem(CONFIG, vars, params, frameCells(packed, 0), packed.lineage);
        const minutesPerStep = doublingTimeMinutes(params) / demo.averageLifetime;
        let cells;
        for (let f = 0; f < frameCount(packed); f++) ({ bacteriaDataUpdated: cells } = updateSimulation(frameCells(packed, f), minutesPerStep, params));
        const values = cells.flatMap((c) => [...Object.values(c.cytoplasmConcentrations), ...Object.values(c.extracellularConcentrations)]);
        expect(values.length).toBeGreaterThan(0);
        expect(values.every(Number.isFinite)).toBe(true);
    });
});
