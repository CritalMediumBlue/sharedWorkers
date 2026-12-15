import { workerData, parentPort } from 'node:worker_threads';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createBacteriumSystem, updateSimulation } from '../src/simulation/simulationManager.js';
import { createSeededMath, evaluateEquations, OPTIONAL_ENGINE_SETTINGS } from '../src/simulation/equations.js';
import { CONFIG } from '../src/config.js';
import { doublingTimeMinutes } from '../src/simulation/stateManager.js';
import { offGridCount } from '../src/simulation/signalling.js';
import { couplingSettings } from '../src/simulation/coupling.js';
import { orphanCount } from '../src/simulation/intracellular/cytoplasmState.js';
import { frameCells, frameCount as countFrames } from '../src/simulation/trajectories.js';

const { run, circuitText, trajectories, startFrame, averageLifetime, grid, yOffset, saveEvery, saveFrom, runDir, metadata } = workerData;
const frameCount = countFrames(trajectories);
const frame = (f) => frameCells(trajectories, f);

const seeded = createSeededMath(run.seed);
const { vars, params } = evaluateEquations(circuitText, seeded.math);
const unknown = Object.keys(run.overrides).filter((name) => !(name in params) && !OPTIONAL_ENGINE_SETTINGS.includes(name));
if (unknown.length) throw new Error(`Unknown parameter(s) in the run configuration: ${unknown.join(', ')}`);
Object.assign(params, run.overrides);

const doublingTime = doublingTimeMinutes(params);
const minutesPerStep = doublingTime / averageLifetime;

const framesDir = path.join(runDir, 'frames');
mkdirSync(framesDir, { recursive: true });
const startedAt = new Date();
const writeRunInfo = (extra) => writeFileSync(path.join(runDir, 'run.json'), JSON.stringify({
    name: run.name, seed: run.seed, overrides: run.overrides, params, ...metadata,
    doublingTimeMinutes: doublingTime, minutesPerStep, grid, dataYOffset: yOffset,
    coupling: couplingSettings(params), startedAt: startedAt.toISOString(), ...extra,
}, null, 2));
writeRunInfo({ status: 'running' });

seeded.reseed(run.seed);
createBacteriumSystem({ ...CONFIG, GRID: grid }, vars, params, frame(0), trajectories.lineage);

const pad = (n) => String(n).padStart(6, '0');
for (let f = 0; f < frameCount; f++) {
    const { bacteriaDataUpdated } = updateSimulation(frame(f), minutesPerStep, params);
    const done = f + 1;
    const frameNumber = startFrame + f;
    if (frameNumber >= saveFrom && (done % saveEvery === 0 || done === frameCount)) {
        writeFileSync(path.join(framesDir, `frame_${pad(frameNumber)}.json`), JSON.stringify(bacteriaDataUpdated));
        parentPort.postMessage({ type: 'progress', frame: frameNumber, done });
    }
}

const seconds = (Date.now() - startedAt.getTime()) / 1000;
writeRunInfo({
    status: 'finished', finishedAt: new Date().toISOString(), durationSeconds: seconds,
    offGridObservations: offGridCount(), cellsWithoutSimulatedParent: orphanCount(),
});
parentPort.postMessage({ type: 'done', seconds });
