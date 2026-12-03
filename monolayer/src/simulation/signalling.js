import { ADI, setADIProperties, updateSinksAndSources } from 'handy-diffusion';
import {
    setModel as setModelState,
    setParameter as setParameterState,
    resetModel as resetModelState,
    intSpeciesNames,
    extSpeciesNames,
    concentrationsState,
    interiorManager,
    exteriorManager,
    transport,
    lineage,
    parameters,
} from './intracellular/cytoplasmState.js';
import { reactionHalfStepWithCoupling, reactionHalfStep } from './intracellular/cytoplasmUpdater.js';

export const setModel = (...args) => { resetDiffusionSteadyState(); resetOffGridCount(); return setModelState(...args); };
export const setParameter = (...args) => { resetDiffusionSteadyState(); return setParameterState(...args); };
export const resetModel = (...args) => { resetDiffusionSteadyState(); resetOffGridCount(); return resetModelState(...args); };

function speciesRate(name, kind) {
    const value = transport[name][kind](parameters);
    if (!(Number.isFinite(value) && value >= 0)) {
        throw new Error(`The ${kind} of extracellular species ${name} must be a non-negative number (got ${value}).`);
    }
    return value;
}

function prepareGrid(dx) {
    const cellSinks = {};
    for (const name of extSpeciesNames) {
        const { sources, sinks } = concentrationsState[name];
        sources.fill(0);
        sinks.fill(speciesRate(name, 'decay'));
        cellSinks[name] = speciesRate(name, 'uptake') / (dx * dx);
    }
    return cellSinks;
}

const calculateResultArray = (currentBacteria) => currentBacteria.map(({ id, x, y, angle, longAxis }) => {
    const cytoplasmConcentrations = {};
    const extracellularConcentrations = {};
    for (const name of intSpeciesNames) cytoplasmConcentrations[name] = interiorManager[name].get(id);
    for (const name of extSpeciesNames) extracellularConcentrations[name] = exteriorManager[name].get(id);
    return {
        id,
        parentId: lineage[id] ?? null,
        x,
        y,
        angle,
        longAxis,
        ...(offGridCells.has(id) && { offGrid: true }),
        cytoplasmConcentrations,
        extracellularConcentrations,
    };
});

const offGridCells = new Set();
let offGridTotal = 0;
let warnedOffGrid = false;

export const offGridCount = () => offGridTotal;

function resetOffGridCount() {
    offGridTotal = 0;
    warnedOffGrid = false;
}

function gridNode(x, y, HEIGHT, WIDTH, dx) {
    const nodeX = Math.round(-x / dx + WIDTH / 2 - 1);
    const nodeY = Math.round(y / dx + HEIGHT / 2);
    const clampedX = Math.min(Math.max(nodeX, 0), WIDTH - 1);
    const clampedY = Math.min(Math.max(nodeY, 0), HEIGHT - 1);
    return { idx: clampedY * WIDTH + clampedX, offGrid: clampedX !== nodeX || clampedY !== nodeY };
}

const positionMap = new Map();

function createPositionMap(currentBacteria, HEIGHT, WIDTH, dx) {
    positionMap.clear();
    offGridCells.clear();
    for (const { x, y, id } of currentBacteria) {
        const { idx, offGrid } = gridNode(x, y, HEIGHT, WIDTH, dx);
        positionMap.set(id, idx);
        if (offGrid) offGridCells.add(id);
    }
    if (offGridCells.size) {
        offGridTotal += offGridCells.size;
        if (!warnedOffGrid) {
            warnedOffGrid = true;
            console.warn(`${offGridCells.size} cell(s) lie outside the ${WIDTH} × ${HEIGHT} grid; `
                + 'they are coupled to the nearest edge node and flagged as offGrid in the output.');
        }
    }
}

const DEFAULT_STEADY_TOLERANCE = 1e-6;
const steadyState = {};

function relativeChange(a, b) {
    let maxDiff = 0, maxValue = 0;
    for (let i = 0, n = a.length; i < n; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d > maxDiff) maxDiff = d;
        const v = Math.abs(b[i]);
        if (v > maxValue) maxValue = v;
    }
    return maxValue > 0 ? maxDiff / maxValue : maxDiff;
}

function steadyStateOf(name, n) {
    let s = steadyState[name];
    if (!s || s.previous.length !== n) {
        s = steadyState[name] = {
            sources: new Float64Array(n), sinks: new Float64Array(n),
            previous: new Float64Array(n), converged: false,
        };
    }
    return s;
}

export function resetDiffusionSteadyState() {
    for (const name of Object.keys(steadyState)) delete steadyState[name];
}

function diffuseSpecies(name, grid, iterations, tolerance) {
    const { conc, sources, sinks } = concentrationsState[name];
    const solve = () => {
        setADIProperties(grid.WIDTH, grid.HEIGHT, speciesRate(name, 'diffusion'), grid.dx, grid.deltaT);
        updateSinksAndSources(sinks, sources);
        ADI(conc, iterations);
    };
    if (!(tolerance > 0)) {
        solve();
        return;
    }
    const s = steadyStateOf(name, conc.length);
    if (s.converged
        && relativeChange(sources, s.sources) <= tolerance
        && relativeChange(sinks, s.sinks) <= tolerance) {
        return;
    }
    s.previous.set(conc);
    solve();
    s.converged = relativeChange(conc, s.previous) <= tolerance;
    if (s.converged) {
        s.sources.set(sources);
        s.sinks.set(sinks);
    }
}

function timeStepParameter(name) {
    const value = parameters[name];
    if (!(Number.isFinite(value) && value > 0)) {
        throw new Error(`The circuit must define params.${name} as a positive number (got ${value}).`);
    }
    return value;
}

const stepsOf = (duration, maxStep) => Math.max(1, Math.ceil(duration / maxStep - 1e-9));

export const updateSignallingCircuit = (currentBacteria, HEIGHT, WIDTH, dx, frameDuration) => {
    const odeSteps = stepsOf(frameDuration, timeStepParameter('ODE_TIME_STEP'));
    const h = frameDuration / odeSteps;
    const adiSteps = stepsOf(h, timeStepParameter('ADI_TIME_STEP'));
    const grid = { WIDTH, HEIGHT, dx, deltaT: h / adiSteps };
    const tolerance = parameters.DIFFUSION_STEADY_TOLERANCE ?? DEFAULT_STEADY_TOLERANCE;

    createPositionMap(currentBacteria, HEIGHT, WIDTH, dx);

    for (let i = 0; i < odeSteps; i++) {
        const cellSinks = prepareGrid(dx);
        reactionHalfStepWithCoupling(positionMap, h / 2, concentrationsState, cellSinks, dx);
        for (const name of extSpeciesNames) diffuseSpecies(name, grid, adiSteps, tolerance);
        reactionHalfStep(positionMap, h / 2, concentrationsState);
    }

    return {
        bacteriaDataUpdated: calculateResultArray(currentBacteria),
        concentrations: concentrationsState,
    };
};
