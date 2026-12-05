import { createBacteriumSystem, updateSimulation, setParamFromGUI, getGlobalSpeciesConcentrations } from './simulation/simulationManager.js';
import { createStates, createHistories, createConstants, updateHistories, getHistories, resetHistories, doublingTimeMinutes } from './simulation/stateManager.js';
import { frameCells, frameCount } from './simulation/trajectories.js';
import { createSeededMath, evaluateEquations, randomSeed } from './simulation/equations.js';
import { CONFIG } from './config.js';

const portSubscriptions = new Map();

function publish(topic, payload) {
    for (const [port, topics] of portSubscriptions) {
        if (topics.has(topic)) {
            try {
                port.postMessage({ type: topic, data: payload });
            } catch {
                portSubscriptions.delete(port);
            }
        }
    }
}

let session = null;
let constants = null;
let trajectories = null;
let histories = null;
let bacteriaDataUpdated = null;
let concentrations = null;
let stepCount = 0;

let vars = null;
let params = null;
let loadedTrajectories = null;

let selectedSpecies = null;
let coloringRule = {};
let intervalId = null;
let savingEnabled = false;
let savingFrequency = 40;

let seed = randomSeed();
const seededMath = createSeededMath(seed);

const TICK_MS = 16;

const DEFAULT_COLOR = { r: 0, g: 0, b: 0, a: 1, intensity: 1 };

function buildInitPayload() {
    return {
        speciesNames: Object.keys(vars.int),
        extSpeciesNames: Object.keys(vars.ext),
        coloringRule: { ...coloringRule },
    };
}

function init(packedTrajectories) {
    stopLoop();

    trajectories = packedTrajectories;
    ({ session } = createStates());
    seededMath.reseed(seed);

    createBacteriumSystem(
        CONFIG, vars, params,
        frameCells(trajectories, session.currentTimeStep),
        trajectories.lineage,
    );

    constants = createConstants();
    createHistories(Object.keys(vars.int).length);
    constants.numberOfTimeSteps = frameCount(trajectories);
    constants.fromStepToMinutes = frameDuration();
    Object.freeze(constants);

    resetHistories();
    stepCount = 0;

    publish('state:init', buildInitPayload());

    session.play = true;
    startLoop();
}

function frameDuration() {
    return doublingTimeMinutes(params) / trajectories.averageLifetime;
}

function singleStep() {
    if (!session || !trajectories) return;
    if (session.currentTimeStep >= constants.numberOfTimeSteps) return;

    const currentBacteria = frameCells(trajectories, session.currentTimeStep);
    ({ bacteriaDataUpdated, concentrations } =
        updateSimulation(currentBacteria, constants.fromStepToMinutes, params));

    updateHistories(getGlobalSpeciesConcentrations(bacteriaDataUpdated).mean);
    histories = getHistories();
    session.currentTimeStep++;
    stepCount++;

    if (savingEnabled && stepCount % savingFrequency === 0) {
        saveFrame();
    }
}

function saveFrame() {
    publish('state:save', {
        frame: stepCount,
        filename: `frame_${String(stepCount).padStart(6, '0')}.json`,
        data: bacteriaDataUpdated,
    });
}

function publishAllState() {
    publish('state:bacteria', bacteriaDataUpdated);

    if (selectedSpecies && concentrations?.[selectedSpecies]) {
        publish('state:concentrations', {
            species: selectedSpecies,
            conc: concentrations[selectedSpecies].conc.slice(),
        });
    }

    publish('state:overlay', {
        currentTimeStep: session.currentTimeStep,
        numberOfTimeSteps: constants.numberOfTimeSteps,
        fromStepToMinutes: constants.fromStepToMinutes,
    });

    publish('state:histories', histories);
}

function tick() {
    if (!session || !session.play) return;

    singleStep();

    if (stepCount % 2 === 0) {
        publishAllState();
    }

    if (session.currentTimeStep >= constants.numberOfTimeSteps) {
        publish('state:finished', {});
        session.play = false;
        stopLoop();
    }
}

function startLoop() {
    if (intervalId) clearInterval(intervalId);
    intervalId = setInterval(tick, TICK_MS);
}

function stopLoop() {
    if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
    }
}

self.onconnect = (e) => {
    const port = e.ports[0];
    const topics = new Set();
    portSubscriptions.set(port, topics);

    port.onmessage = (event) => {
        const { type, data } = event.data;

        switch (type) {
            case 'subscribe':
                (data.topics || []).forEach(t => topics.add(t));
                if (topics.has('state:init') && session && vars) {
                    port.postMessage({ type: 'state:init', data: buildInitPayload() });
                }
                break;

            case 'unsubscribe':
                (data.topics || []).forEach(t => topics.delete(t));
                break;

            case 'command:hello':
                port.postMessage({
                    type: 'state:hello',
                    data: { fresh: vars === null && session === null, seed },
                });
                break;

            case 'command:disconnect':
                portSubscriptions.delete(port);
                break;

            case 'command:loadCircuit': {
                const fileTitle = data.filename || 'circuit.js';
                try {
                    ({ vars, params } = evaluateEquations(data.text, seededMath.math));
                } catch (err) {
                    port.postMessage({
                        type: 'circuit:failed',
                        data: { fileTitle, message: `Could not load ${fileTitle}: ${err.message}` },
                    });
                    break;
                }

                Object.keys(vars.int).forEach((name) => {
                    coloringRule[name] = { ...DEFAULT_COLOR };
                });

                port.postMessage({
                    type: 'circuit:loaded',
                    data: {
                        params: { ...params },
                        intSpeciesNames: Object.keys(vars.int),
                        extSpeciesNames: Object.keys(vars.ext),
                        fileTitle,
                    },
                });
                break;
            }

            case 'command:loadTrajectories':
                loadedTrajectories = data.trajectories;
                port.postMessage({
                    type: 'trajectories:loaded',
                    data: { timeSteps: frameCount(loadedTrajectories), fileTitle: loadedTrajectories.fileTitle },
                });
                break;

            case 'command:setSeed':
                seed = data.seed >>> 0;
                break;

            case 'command:init':
                if (loadedTrajectories && vars && params) {
                    init(loadedTrajectories);
                }
                break;

            case 'command:start':
                if (session) {
                    session.play = true;
                    if (!intervalId) startLoop();
                }
                break;

            case 'command:pause':
                if (session) session.play = false;
                break;

            case 'command:toggle':
                if (session) {
                    session.play = !session.play;
                    if (session.play && !intervalId) startLoop();
                }
                break;

            case 'command:reset':
                if (loadedTrajectories && vars && params) {
                    const wasPlaying = session ? session.play : false;
                    init(loadedTrajectories);
                    if (!wasPlaying) session.play = false;
                }
                break;

            case 'command:stepForward':
                if (session && trajectories) {
                    session.play = false;
                    singleStep();
                    publishAllState();
                }
                break;

            case 'command:setParam':
                setParamFromGUI(data.paramName, data.value);
                params[data.paramName] = data.value;
                if (trajectories && constants
                    && ['TIME_SCALE_SECONDS', 'DOUBLING_TIME_MINUTES'].includes(data.paramName)) {
                    constants = Object.freeze({ ...constants, fromStepToMinutes: frameDuration() });
                }
                break;

            case 'command:selectSpecies':
                selectedSpecies = data.speciesName === 'null' ? null : data.speciesName;
                publish('state:concentrations', {
                    species: selectedSpecies,
                    conc: concentrations?.[selectedSpecies]?.conc?.slice() ?? new Float64Array(0),
                });
                break;

            case 'command:setBacteriaColor':
                coloringRule[data.species] = data.color;
                publish('state:coloringRule', { ...coloringRule });
                break;

            case 'command:setSaving':
                savingEnabled = !!data.enabled;
                break;

            case 'command:setSavingFrequency':
                savingFrequency = Math.max(1, Math.floor(data.frequency));
                break;

            case 'command:viz':
                publish('state:viz', data);
                break;

            case 'command:terminate':
                self.close();
                break;
        }
    };

    port.start();
};
