import { updateSignallingCircuit, setModel, setParameter } from './signalling.js';

let WIDTH;
let HEIGHT;
let dx;
let speciesNames = [];
let meanConcentrations = [];

export function createBacteriumSystem(config, vars, params, bacteriaData, lineageMap) {
    ({ WIDTH, HEIGHT, dx } = config.GRID);
    speciesNames = Object.keys(vars.int);
    meanConcentrations = new Array(speciesNames.length).fill(0);
    setModel(params, vars, config, bacteriaData, lineageMap);
}

export const setParamFromGUI = (paramName, newValue) => { setParameter(paramName, newValue); };

export function updateSimulation(currentBacteria, minutesPerStep, params) {
    const frameDuration = (minutesPerStep * 60) / params.TIME_SCALE_SECONDS;
    const { bacteriaDataUpdated, concentrations } = updateSignallingCircuit(currentBacteria, HEIGHT, WIDTH, dx, frameDuration);
    return { bacteriaDataUpdated, concentrations };
}

export function getGlobalSpeciesConcentrations(bacteriaData) {
    meanConcentrations.fill(0);
    speciesNames.forEach((name, index) => {
        for (const bacterium of bacteriaData) meanConcentrations[index] += bacterium.cytoplasmConcentrations[name];
        meanConcentrations[index] /= bacteriaData.length;
    });
    return { mean: meanConcentrations };
}
