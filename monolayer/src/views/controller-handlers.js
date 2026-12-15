import { randomSeed } from '../simulation/equations.js';
import { COUPLINGS } from '../simulation/coupling.js';
import { processFileData } from '../simulation/dataProcessor.js';
import { packTrajectories } from '../simulation/trajectories.js';
import { EXAMPLES, DEMO_TRAJECTORIES, fetchText } from '../lib/examples.js';

export function wireControllerHandlers({ sendMessage, ui, state, cloneSimulation }) {
    const {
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
    } = ui;

    cloneBtn.on('click', () => cloneSimulation(state));

    const setSeed = (seed) => {
        state.seed = seed >>> 0;
        sendMessage({ type: 'command:setSeed', data: { seed: state.seed } });
    };
    seedBinding.on('change', (ev) => setSeed(Math.round(ev.value)));
    newSeedBtn.on('click', () => {
        seedState.seed = randomSeed();
        seedBinding.refresh();
        setSeed(seedState.seed);
    });

    const loadCircuit = (text, filename) => {
        state.paramOverrides = {};
        state.circuitError = null;
        state.pendingCircuits.push({ text, filename });
        sendMessage({ type: 'command:loadCircuit', data: { text, filename } });
        updateStatus();
    };

    const loadTrajectories = (text, filename) => {
        let trajectories;
        try {
            trajectories = packTrajectories(processFileData(text, filename));
        } catch (err) {
            trajectoriesFailed(`Could not read ${filename}: ${err.message}`);
            return;
        }
        state.trajectories = trajectories;
        state.dataFileTitle = filename;
        state.pendingTrajectories = filename;
        state.trajectoriesError = null;
        sendMessage({ type: 'command:loadTrajectories', data: { trajectories } });
        updateStatus();
    };

    const trajectoriesFailed = (message) => {
        state.pendingTrajectories = null;
        state.trajectoriesError = state.dataLoaded
            ? `${message}\n${state.dataFileTitle} is still loaded.`
            : message;
        updateStatus();
    };

    loadCircuitBtn.on('click', () => pickFile('.js', loadCircuit));
    loadTrajectoriesBtn.on('click', () => pickFile('.json', loadTrajectories));

    async function loadExample(example) {
        state.bacteriaColors = structuredClone(example.colors);
        loadCircuit(example.circuit, example.circuitFile);

        if (state.trajectories && state.dataFileTitle === DEMO_TRAJECTORIES.name) return;
        state.pendingTrajectories = DEMO_TRAJECTORIES.name;
        state.trajectoriesError = null;
        updateStatus();
        let text;
        try {
            text = await fetchText(DEMO_TRAJECTORIES.url);
        } catch (err) {
            trajectoriesFailed(`Could not download ${DEMO_TRAJECTORIES.name}: ${err.message}`);
            return;
        }
        loadTrajectories(text, DEMO_TRAJECTORIES.name);
    }

    loadExampleBtn.on('click', () => {
        loadExample(EXAMPLES.find((example) => example.key === exampleChoice.key));
    });

    initBtn.on('click', () => sendMessage({ type: 'command:init' }));
    playBtn.on('click', () => sendMessage({ type: 'command:toggle' }));
    resetBtn.on('click', () => sendMessage({ type: 'command:reset' }));
    stepBtn.on('click', () => sendMessage({ type: 'command:stepForward' }));

    const setSaving = (enabled) => {
        state.savingEnabled = enabled;
        sendMessage({ type: 'command:setSaving', data: { enabled } });
    };
    startSaveBtn.on('click', () => setSaving(true));
    stopSaveBtn.on('click', () => setSaving(false));

    const dashboards = {
        '3d': { name: 'scene', features: 'width=800,height=600' },
        plot: { name: 'plot', features: 'width=1600,height=300' },
        overlay: { name: 'overlay', features: 'width=400,height=250' },
        'phase-portrait': { name: 'phase-portrait', features: 'width=800,height=600' },
    };
    const openView = (view) => openDashboard(
        `${base}?view=${view}&worker=${state.workerName}`,
        `${dashboards[view].name}-${state.workerName}`,
        dashboards[view].features,
    );

    open3dBtn.on('click', () => openView('3d'));
    openPlotBtn.on('click', () => openView('plot'));
    openOverlayBtn.on('click', () => openView('overlay'));
    openPhasePortraitBtn.on('click', () => openView('phase-portrait'));
    openAllBtn.on('click', () => Object.keys(dashboards).forEach(openView));
    closeAllBtn.on('click', closeAllDashboards);

    window.addEventListener('beforeunload', () => {
        closeAllDashboards();
        if (state.ownsWorker) sendMessage({ type: 'command:terminate' });
    });

    function onMessage(msg) {
        switch (msg.type) {
            case 'circuit:loaded': {
                const loaded = state.pendingCircuits.shift();
                if (loaded) state.circuitText = loaded.text;
                state.circuitLoaded = true;
                state.circuitFileTitle = msg.data.fileTitle;
                buildParamSliders(msg.data.params);
                buildVisualizationTab(msg.data.intSpeciesNames, msg.data.extSpeciesNames);
                break;
            }

            case 'circuit:failed':
                state.pendingCircuits.shift();
                state.circuitError = state.circuitLoaded
                    ? `${msg.data.message}\n${state.circuitFileTitle} is still loaded.`
                    : msg.data.message;
                break;

            case 'trajectories:loaded':
                state.dataLoaded = true;
                state.dataFileTitle = msg.data.fileTitle || state.dataFileTitle;
                state.pendingTrajectories = null;
                buildSavingFrequencySlider();
                break;

            case 'state:save': {
                const json = JSON.stringify(msg.data.data);
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                const safeName = state.workerName.replace(/[^\w.-]/g, '-');
                a.download = `${safeName}_seed-${state.seed}_${msg.data.filename}`;
                a.click();
                URL.revokeObjectURL(url);
                break;
            }
        }
        updateStatus();
        checkReady();
    }

    function checkReady() {
        execFolder.disabled = !(state.dataLoaded && state.circuitLoaded);
    }

    function circuitStatusText() {
        if (state.circuitError) return state.circuitError;
        const pending = state.pendingCircuits.at(-1);
        if (pending) return `Loading ${pending.filename}…`;
        return state.circuitLoaded ? state.circuitFileTitle : 'Not loaded';
    }

    function trajectoriesStatusText() {
        if (state.trajectoriesError) return state.trajectoriesError;
        if (state.pendingTrajectories) return `Loading ${state.pendingTrajectories}…`;
        return state.dataLoaded ? state.dataFileTitle : 'Not loaded';
    }

    function updateStatus() {
        status.circuit = circuitStatusText();
        status.trajectories = trajectoriesStatusText();
        circuitStatus.refresh();
        trajectoriesStatus.refresh();
    }

    function buildParamSliders(params) {
        [...paramsFolder.children].forEach(c => paramsFolder.remove(c));
        paramsFolder.disabled = false;

        const overrides = Object.fromEntries(
            Object.entries(state.paramOverrides).filter(([name]) => name in params));
        const local = { ...params, ...overrides };
        Object.entries(overrides).forEach(([paramName, value]) => {
            sendMessage({ type: 'command:setParam', data: { paramName, value } });
        });

        Object.keys(local).forEach((paramName) => {
            const binding = paramsFolder.addBinding(local, paramName, paramName === 'COUPLING'
                ? { label: paramName, options: Object.fromEntries(COUPLINGS.map((c) => [c, c])) }
                : { label: paramName, step: 0.0000001 });
            binding.on('change', () => {
                state.paramOverrides[paramName] = local[paramName];
                sendMessage({ type: 'command:setParam', data: { paramName, value: local[paramName] } });
            });
        });
    }

    let savingFrequencySlider = null;
    const freq = { value: state.savingFrequency };

    function buildSavingFrequencySlider() {
        dataCollectFolder.disabled = false;
        freq.value = state.savingFrequency;
        if (savingFrequencySlider) {
            savingFrequencySlider.refresh();
            return;
        }
        savingFrequencySlider = dataCollectFolder.addBinding(freq, 'value', {
            label: 'Saving frequency (steps)',
            step: 1,
            min: 1,
        });
        savingFrequencySlider.on('change', () => {
            state.savingFrequency = freq.value;
            sendMessage({ type: 'command:setSavingFrequency', data: { frequency: freq.value } });
        });
    }

    function buildVisualizationTab(intSpeciesNames, extSpeciesNames) {
        vizPage.disabled = false;
        [...vizPage.children].forEach(c => vizPage.remove(c));

        const vizFolder = vizPage.addFolder({ title: 'Visualization' });
        vizPage.addBlade({ view: 'separator' });
        const meshFolder = vizPage.addFolder({ title: 'Mesh rendering' });
        vizPage.addBlade({ view: 'separator' });
        const colorPickerFolder = vizPage.addFolder({ title: 'Colour of each species' });

        const visualSettings = {
            bacteria: true,
            mesh: false,
            species: 'null',
            helperCoordinates: false,
        };
        const meshScaleSettings = {
            meshHeightScale: 60,
            meshTranslationZ: -2,
            colorMultiplier: 100,
        };

        const meshBinding = vizFolder.addBinding(visualSettings, 'mesh', { label: 'Mesh' });
        meshBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'setMeshVisible', value: visualSettings.mesh } });
            selectSpeciesBinding.disabled = !visualSettings.mesh;
        });

        const selectSpeciesBinding = vizFolder.addBinding(visualSettings, 'species', {
            label: 'Select Species',
            options: Object.fromEntries(extSpeciesNames.map((name) => [name, name])),
        });
        selectSpeciesBinding.on('change', (ev) => {
            sendMessage({ type: 'command:selectSpecies', data: { speciesName: ev.value } });
        });
        selectSpeciesBinding.disabled = true;

        const bacteriaBinding = vizFolder.addBinding(visualSettings, 'bacteria', { label: 'Bacteria' });
        bacteriaBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'setCapsuleVisibility', value: visualSettings.bacteria } });
        });

        const helperBinding = vizFolder.addBinding(visualSettings, 'helperCoordinates', { label: 'Helper Coordinates' });
        helperBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'visibleGridAndAxes', value: visualSettings.helperCoordinates } });
        });

        const meshHeightBinding = meshFolder.addBinding(meshScaleSettings, 'meshHeightScale', { label: 'Z-Scale mesh', step: 0.1 });
        const meshOffsetBinding = meshFolder.addBinding(meshScaleSettings, 'meshTranslationZ', { label: 'Mesh offset', step: 0.1 });
        const colorMultBinding = meshFolder.addBinding(meshScaleSettings, 'colorMultiplier', { label: 'Scale color', step: 0.1 });

        meshHeightBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'setMeshScale', value: meshScaleSettings.meshHeightScale } });
        });
        meshOffsetBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'translateMesh', value: meshScaleSettings.meshTranslationZ } });
        });
        colorMultBinding.on('change', () => {
            sendMessage({ type: 'command:viz', data: { action: 'setColorMultiplier', value: meshScaleSettings.colorMultiplier } });
        });

        const palette = [
            { r: 0, g: 0, b: 255, a: 1, intensity: 0 },
            { r: 0, g: 255, b: 0, a: 1, intensity: 0 },
            { r: 255, g: 0, b: 0, a: 1, intensity: 0 },
            { r: 255, g: 0, b: 255, a: 1, intensity: 0 },
            { r: 0, g: 255, b: 255, a: 1, intensity: 0 },
            { r: 255, g: 255, b: 0, a: 1, intensity: 0 },
        ];

        const colors = {};
        const recordColor = (name) => { state.bacteriaColors[name] = { ...colors[name] }; };
        const sendColor = (name) => {
            sendMessage({ type: 'command:setBacteriaColor', data: { species: name, color: colors[name] } });
        };
        intSpeciesNames.forEach((name, i) => {
            colors[name] = { ...(state.bacteriaColors[name] ?? palette[i % palette.length]) };
            recordColor(name);
            sendColor(name);

            const colorBinding = colorPickerFolder.addBinding(colors, name);
            const intensityBinding = colorPickerFolder.addBinding(colors[name], 'intensity', {
                label: 'Intensity',
                step: 0.00001,
            });
            const onChange = () => {
                recordColor(name);
                sendColor(name);
            };
            colorBinding.on('change', onChange);
            intensityBinding.on('change', onChange);
        });
    }

    function pickFile(accept, callback) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        document.body.appendChild(input);
        input.onchange = (event) => {
            const file = event.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (e) => callback(e.target.result, file.name);
                reader.readAsText(file);
            }
            document.body.removeChild(input);
        };
        input.click();
    }

    function openDashboard(url, name, features) {
        const win = window.open(url, name, features);
        if (win) openWindows.push(win);
    }

    function closeAllDashboards() {
        openWindows.forEach(win => { if (!win.closed) win.close(); });
        openWindows.length = 0;
    }

    return { onMessage };
}
