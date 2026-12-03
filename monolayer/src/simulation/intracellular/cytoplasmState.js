import { validateSpecies } from '../equations.js';

export const parameters = {};
export const variables = { int: {}, ext: {} };
export const intSpeciesNames = [];
export const extSpeciesNames = [];
export const intEquations = {};
export const extEquations = {};
export const transport = {};
export const interiorManager = {};
export const exteriorManager = {};
export const concentrationsState = {};
export let lineage = null;
const initialValue = { int: {}, ext: {} };

let orphanCells = 0;
let warnedOrphan = false;

export const orphanCount = () => orphanCells;

export const initialConcentrationForOrphan = (speciesName, ID, parent, isFirstSpecies) => {
    if (isFirstSpecies) {
        orphanCells++;
        if (!warnedOrphan) {
            warnedOrphan = true;
            console.warn(`Cell ${ID} has no simulated parent (parent ${parent}); it starts from the initial condition `
                + 'of the circuit. Further such cells are only counted.');
        }
    }
    return initialValue.int[speciesName]();
};

export const setModel = (params, vars, config, bacteriaData, lineageMap) => {
    resetModel();
    validateSpecies(vars);
    Object.assign(parameters, params);
    const gridSize = config.GRID.WIDTH * config.GRID.HEIGHT;

    for (const [name, species] of Object.entries(vars.int)) {
        intSpeciesNames.push(name);
        intEquations[name] = species.eq;
        initialValue.int[name] = species.val;
        variables.int[name] = { val: 0 };
        interiorManager[name] = new Map();
    }
    for (const [name, species] of Object.entries(vars.ext)) {
        extSpeciesNames.push(name);
        extEquations[name] = species.eq;
        initialValue.ext[name] = species.val;
        transport[name] = {
            diffusion: species.diffusion,
            uptake: species.uptake,
            decay: species.decay ?? (() => 0),
        };
        variables.ext[name] = { val: 0 };
        exteriorManager[name] = new Map();
        concentrationsState[name] = {
            conc: new Float64Array(gridSize),
            sources: new Float64Array(gridSize),
            sinks: new Float64Array(gridSize),
        };
    }

    for (const { id } of bacteriaData) {
        for (const name of intSpeciesNames) interiorManager[name].set(id, initialValue.int[name]());
        for (const name of extSpeciesNames) exteriorManager[name].set(id, initialValue.ext[name]());
    }
    lineage = lineageMap;

    return concentrationsState;
};

export const setParameter = (paramName, value) => {
    parameters[paramName] = value;
};

const clear = (object) => {
    for (const key of Object.keys(object)) delete object[key];
};

export const resetModel = () => {
    for (const managers of [interiorManager, exteriorManager]) {
        for (const map of Object.values(managers)) map.clear();
        clear(managers);
    }
    intSpeciesNames.length = 0;
    extSpeciesNames.length = 0;
    for (const object of [parameters, variables.int, variables.ext, intEquations, extEquations,
        transport, concentrationsState, initialValue.int, initialValue.ext]) {
        clear(object);
    }
    lineage = null;
    orphanCells = 0;
    warnedOrphan = false;
};
