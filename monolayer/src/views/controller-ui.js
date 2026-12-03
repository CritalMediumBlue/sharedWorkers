import { Pane } from 'tweakpane';
import { EXAMPLES } from '../lib/examples.js';

export function createControllerUI(paneDiv, workerName) {
    const pane = new Pane({ title: `Simulation ${workerName}`, container: paneDiv });
    const tab = pane.addTab({
        pages: [
            { title: 'Execution' },
            { title: 'Parameters' },
            { title: 'Visualization' },
            { title: 'Dashboards' },
        ],
    });

    const executionPage = tab.pages[0];

    const examplesFolder = executionPage.addFolder({ title: 'Examples', expanded: true });
    const exampleChoice = { key: EXAMPLES[0].key };
    examplesFolder.addBinding(exampleChoice, 'key', {
        label: 'Example',
        options: Object.fromEntries(EXAMPLES.map((example) => [example.label, example.key])),
    });
    const loadExampleBtn = examplesFolder.addButton({ title: '⬇ Load', label: 'Circuit + trajectories' });

    const ownFilesFolder = executionPage.addFolder({ title: 'Your own files', expanded: false });
    const loadCircuitBtn = ownFilesFolder.addButton({ title: '📂', label: 'Circuit file' });
    const loadTrajectoriesBtn = ownFilesFolder.addButton({ title: '📂', label: 'Trajectory file' });

    executionPage.addBlade({ view: 'separator' });

    const status = { circuit: 'Not loaded', trajectories: 'Not loaded' };
    const circuitStatus = executionPage.addBinding(status, 'circuit', {
        readonly: true,
        multiline: true,
        rows: 3,
        label: 'Circuit',
    });
    const trajectoriesStatus = executionPage.addBinding(status, 'trajectories', {
        readonly: true,
        multiline: true,
        rows: 3,
        label: 'Trajectories',
    });

    executionPage.addBlade({ view: 'separator' });

    const execFolder = executionPage.addFolder({ title: 'Run' });
    execFolder.disabled = true;

    const seedState = { seed: 0 };
    const seedBinding = execFolder.addBinding(seedState, 'seed', {
        label: 'Seed', step: 1, min: 0, max: 4294967295, format: (v) => String(Math.round(v)),
    });
    const newSeedBtn = execFolder.addButton({ title: '🎲', label: 'New seed' });
    const initBtn = execFolder.addButton({ title: '🚀', label: 'Initialize' });
    const playBtn = execFolder.addButton({ title: '▶/⏸', label: 'Run / Pause' });
    const resetBtn = execFolder.addButton({ title: '↺', label: 'Reset' });
    const stepBtn = execFolder.addButton({ title: '⏭', label: 'Step Forward' });
    const cloneBtn = execFolder.addButton({ title: '⎘', label: 'Clone Simulation' });

    const dataCollectFolder = executionPage.addFolder({ title: 'Save frames', expanded: false });
    dataCollectFolder.disabled = true;
    const startSaveBtn = dataCollectFolder.addButton({ title: '💾 Start Saving', label: 'Save state' });
    const stopSaveBtn = dataCollectFolder.addButton({ title: '⏹ Stop Saving', label: 'Save state' });

    const paramsPage = tab.pages[1];
    const paramsFolder = paramsPage.addFolder({ title: 'Parameters' });
    paramsFolder.disabled = true;

    const vizPage = tab.pages[2];
    vizPage.disabled = true;

    const dashPage = tab.pages[3];
    const base = `${location.origin}${location.pathname}`;
    const openWindows = [];

    const open3dBtn = dashPage.addButton({ title: '🖥️  3D Scene' });
    const openPlotBtn = dashPage.addButton({ title: '📊  Plot' });
    const openOverlayBtn = dashPage.addButton({ title: '⏱  Monitor' });
    const openPhasePortraitBtn = dashPage.addButton({ title: '📈  Phase Portrait' });
    dashPage.addBlade({ view: 'separator' });
    const openAllBtn = dashPage.addButton({ title: '🚀  Open All' });
    const closeAllBtn = dashPage.addButton({ title: '🛑  Close All' });

    return {
        exampleChoice,
        loadExampleBtn,
        loadCircuitBtn,
        loadTrajectoriesBtn,
        status,
        circuitStatus,
        trajectoriesStatus,
        execFolder,
        seedState,
        seedBinding,
        newSeedBtn,
        initBtn,
        playBtn,
        resetBtn,
        stepBtn,
        cloneBtn,
        dataCollectFolder,
        startSaveBtn,
        stopSaveBtn,
        paramsFolder,
        vizPage,
        base,
        openWindows,
        open3dBtn,
        openPlotBtn,
        openOverlayBtn,
        openPhasePortraitBtn,
        openAllBtn,
        closeAllBtn,
    };
}
