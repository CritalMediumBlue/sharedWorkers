import { connectToWorker, probeWorker } from '../lib/worker-client.js';
import { createControllerUI } from './controller-ui.js';
import { wireControllerHandlers } from './controller-handlers.js';
import { randomSeed } from '../simulation/equations.js';

const usedNames = new Set();

let ownedCount = 0;
const recommendedMax = Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2));

const confirmBeyondRecommended = () => ownedCount < recommendedMax || confirm(
    `This page already runs ${ownedCount} simulations. This computer has about ${recommendedMax} `
    + 'physical CPU cores, so additional simulations add little speed in total and slow all of them '
    + 'down. Each one also keeps its own copy of the trajectory data in memory.\n\n'
    + 'For many runs, the headless batch runner (npm run batch) is better suited.\n\n'
    + 'Create another simulation anyway?');

const nextFreeName = () => {
    let i = 1;
    while (usedNames.has(String(i))) i++;
    return String(i);
};

async function chooseSimulationName(message, allowAttach) {
    let suggestion = nextFreeName();
    for (;;) {
        const input = prompt(message, suggestion);
        if (input === null) return null;
        const name = input.trim();
        if (!name) {
            alert('Simulation name cannot be empty.');
            continue;
        }
        if (usedNames.has(name)) {
            alert(`A simulation named "${name}" already exists in this window.`);
            suggestion = nextFreeName();
            continue;
        }
        const { fresh, seed } = await probeWorker(name);
        if (fresh) return confirmBeyondRecommended() ? { name, owner: true, seed } : null;
        if (allowAttach && confirm(`A simulation named "${name}" is already running in another window. Attach to it?`)) {
            return { name, owner: false, seed };
        }
        if (!allowAttach) alert(`A simulation named "${name}" is already running in another window.`);
        suggestion = nextFreeName();
    }
}

export async function mountControllerView() {
    document.body.appendChild(createIntroduction());
    const first = await probeWorker('1');
    const choice = first.fresh
        ? { name: '1', owner: true, seed: first.seed }
        : await chooseSimulationName('A simulation named "1" is already running in another window. Enter a name for a new simulation, or "1" to attach to it:', true);
    if (choice) initializeNewSimulation(choice);
}

function createIntroduction() {
    const intro = document.createElement('div');
    intro.id = 'intro';
    intro.innerHTML = `
        <h1>monolayer</h1>
        <p>Signalling circuits in a growing bacterial monolayer, simulated in your browser.</p>
        <ol>
            <li>Under <b>Examples</b>, choose an example and press <b>Load</b> — or load a circuit file and a trajectory file of your own under <b>Your own files</b>.</li>
            <li>Under <b>Run</b>, press <b>Initialize</b>. The simulation starts.</li>
            <li>Open the <b>Dashboards</b> tab to watch the colony (3D scene), the mean concentrations (plot) and the simulated time (monitor).</li>
        </ol>
        <p>Cells are coloured by their concentrations; choose the colours, and how strongly each species counts, in the <b>Visualization</b> tab.</p>`;
    return intro;
}

async function cloneSimulation(sourceState) {
    const choice = await chooseSimulationName('Enter name for the new simulation:', false);
    if (!choice) return;
    initializeNewSimulation(choice, {
        circuitText: sourceState.circuitText,
        circuitFileTitle: sourceState.circuitFileTitle,
        trajectories: sourceState.trajectories,
        dataFileTitle: sourceState.dataFileTitle,
        paramOverrides: { ...sourceState.paramOverrides },
        savingEnabled: sourceState.savingEnabled,
        savingFrequency: sourceState.savingFrequency,
        bacteriaColors: structuredClone(sourceState.bacteriaColors),
    });
}

function initializeNewSimulation({ name: workerName, owner, seed: workerSeed }, cloneData = null) {
    usedNames.add(workerName);
    if (owner) ownedCount++;

    const paneDiv = document.createElement('div');
    paneDiv.id = 'pane';
    document.body.appendChild(paneDiv);

    const ui = createControllerUI(paneDiv, workerName);

    const state = {
        workerName,
        ownsWorker: owner,
        seed: owner ? randomSeed() : workerSeed,

        circuitLoaded: false,
        circuitText: '',
        circuitFileTitle: '',
        pendingCircuits: [],
        circuitError: null,

        dataLoaded: false,
        trajectories: null,
        dataFileTitle: '',
        pendingTrajectories: null,
        trajectoriesError: null,

        paramOverrides: {},
        savingEnabled: false,
        savingFrequency: 40,
        bacteriaColors: {},
    };

    let send = () => {};
    const { onMessage } = wireControllerHandlers({
        sendMessage: (msg) => send(msg),
        ui,
        state,
        cloneSimulation,
    });

    ({ send } = connectToWorker(['state:save'], onMessage, workerName));

    ui.seedState.seed = state.seed;
    ui.seedBinding.refresh();
    if (owner) send({ type: 'command:setSeed', data: { seed: state.seed } });

    if (cloneData) {
        Object.assign(state, cloneData);
        send({ type: 'command:setSaving', data: { enabled: cloneData.savingEnabled } });
        send({ type: 'command:setSavingFrequency', data: { frequency: cloneData.savingFrequency } });
        send({ type: 'command:loadCircuit', data: { text: cloneData.circuitText, filename: cloneData.circuitFileTitle } });
        if (cloneData.trajectories) {
            send({ type: 'command:loadTrajectories', data: { trajectories: cloneData.trajectories } });
        }
    }
}
