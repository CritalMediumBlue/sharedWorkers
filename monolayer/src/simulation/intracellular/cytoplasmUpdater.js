import {
    intSpeciesNames,
    extSpeciesNames,
    variables,
    interiorManager,
    exteriorManager,
    lineage,
    parameters,
    intEquations,
    extEquations,
    initialConcentrationForOrphan,
} from './cytoplasmState.js';
import { readField, writeField } from '../coupling.js';

let nanEncountered = false;
const reportFirstNaN = (value, makeContext) => {
    if (!Number.isFinite(value) && !nanEncountered) {
        nanEncountered = true;
        console.error(`🛑 FIRST NaN/Inf DETECTED\n${JSON.stringify(makeContext(), null, 2)}`);
    }
};

function coupleToGrid(id, cellFootprint, concentrationsState, cellSinks, dx) {
    const squareDx = dx * dx;
    for (let i = 0, n = extSpeciesNames.length; i < n; i++) {
        const name = extSpeciesNames[i];
        const field = concentrationsState[name];
        const secretion = extEquations[name](variables, parameters);
        reportFirstNaN(secretion, () => ({
            stage: 'Secretion rate', species: name, secretion, cell: id, nodes: Array.from(cellFootprint.nodes), parameters,
        }));
        writeField(field, cellFootprint, secretion / squareDx, cellSinks[name]);
        exteriorManager[name].set(id, readField(field.conc, cellFootprint));
    }
}

function loadCellState(id, cellFootprint, concentrationsState) {
    for (let i = 0, n = intSpeciesNames.length; i < n; i++) {
        const name = intSpeciesNames[i];
        const manager = interiorManager[name];
        if (!manager.has(id)) {
            const parent = lineage[id];
            let inherited = manager.get(parent);
            if (inherited === undefined) {
                inherited = initialConcentrationForOrphan(name, id, parent, i === 0);
            }
            reportFirstNaN(inherited, () => ({
                stage: 'Inheritance', species: name, cell: id, parent, value: inherited,
            }));
            manager.set(id, inherited);
        }
        const value = manager.get(id);
        reportFirstNaN(value, () => ({ stage: 'Intracellular value', species: name, cell: id, value }));
        variables.int[name].val = value;
    }

    for (let i = 0, n = extSpeciesNames.length; i < n; i++) {
        const name = extSpeciesNames[i];
        const value = readField(concentrationsState[name].conc, cellFootprint);
        reportFirstNaN(value, () => ({
            stage: 'Extracellular value read from the grid', species: name, cell: id, nodes: Array.from(cellFootprint.nodes), value,
        }));
        exteriorManager[name].set(id, value);
        variables.ext[name].val = value;
    }
}

let rk4Size = -1;
let rk4Y, rk4Stage, rk4K1, rk4K2, rk4K3, rk4K4;

function ensureRK4Buffers(n) {
    if (n === rk4Size) return;
    rk4Size = n;
    rk4Y = new Float64Array(n);
    rk4Stage = new Float64Array(n);
    rk4K1 = new Float64Array(n);
    rk4K2 = new Float64Array(n);
    rk4K3 = new Float64Array(n);
    rk4K4 = new Float64Array(n);
}

function evalRates(conc, rates) {
    const n = intSpeciesNames.length;
    for (let i = 0; i < n; i++) variables.int[intSpeciesNames[i]].val = conc[i];
    for (let i = 0; i < n; i++) {
        const name = intSpeciesNames[i];
        const rate = intEquations[name](variables, parameters);
        if (rate === null || rate === undefined) {
            throw new Error(`The equation of species ${name} returned ${rate}.\n${JSON.stringify({
                intracellular: Object.fromEntries(intSpeciesNames.map((s, k) => [s, conc[k]])),
                extracellular: Object.fromEntries(extSpeciesNames.map((s) => [s, variables.ext[s].val])),
                parameters: Object.keys(parameters),
            }, null, 2)}`);
        }
        reportFirstNaN(rate, () => ({
            stage: 'Rate', species: name, rate,
            concentrations: Object.fromEntries(intSpeciesNames.map((s, k) => [s, conc[k]])), parameters,
        }));
        rates[i] = rate;
    }
}

function integrateRK4(id, h) {
    const n = intSpeciesNames.length;
    ensureRK4Buffers(n);
    const y = rk4Y, stage = rk4Stage, k1 = rk4K1, k2 = rk4K2, k3 = rk4K3, k4 = rk4K4;

    for (let i = 0; i < n; i++) y[i] = interiorManager[intSpeciesNames[i]].get(id);

    evalRates(y, k1);
    for (let i = 0; i < n; i++) stage[i] = Math.max(0, y[i] + (h / 2) * k1[i]);
    evalRates(stage, k2);
    for (let i = 0; i < n; i++) stage[i] = Math.max(0, y[i] + (h / 2) * k2[i]);
    evalRates(stage, k3);
    for (let i = 0; i < n; i++) stage[i] = Math.max(0, y[i] + h * k3[i]);
    evalRates(stage, k4);

    for (let i = 0; i < n; i++) {
        let next = y[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
        reportFirstNaN(next, () => ({
            stage: 'RK4 step', species: intSpeciesNames[i], cell: id, h, start: y[i],
            k: [k1[i], k2[i], k3[i], k4[i]],
        }));
        if (next < 0) next = 0;
        interiorManager[intSpeciesNames[i]].set(id, next);
        variables.int[intSpeciesNames[i]].val = next;
    }
}

export const reactionHalfStepWithCoupling = (footprints, h, concentrationsState, cellSinks, dx) => {
    for (const [id, cellFootprint] of footprints) {
        loadCellState(id, cellFootprint, concentrationsState);
        integrateRK4(id, h);
        coupleToGrid(id, cellFootprint, concentrationsState, cellSinks, dx);
    }
};

export const reactionHalfStep = (footprints, h, concentrationsState) => {
    for (const [id, cellFootprint] of footprints) {
        loadCellState(id, cellFootprint, concentrationsState);
        integrateRK4(id, h);
    }
};
