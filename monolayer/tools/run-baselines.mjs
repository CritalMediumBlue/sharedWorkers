#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : fallback;
};

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(arg('out', path.join(repo, 'baseline-output')));
const data = path.resolve(arg('data', path.join(repo, 'data', 'demo-trajectories.json')));
const circuits = path.join(repo, 'tests', 'baselines', 'circuits');

if (!existsSync(data)) {
    console.error(`Trajectory file not found: ${data}`);
    process.exit(2);
}

const RUNS = readdirSync(circuits).filter((f) => f.endsWith('.js')).sort()
    .map((file) => ({ name: path.basename(file, '.js'), circuit: path.join(circuits, file), seeds: [1, 2] }));
const COUPLINGS = ['line', 'node'];

const only = arg('only', null);
const selected = only ? RUNS.filter((r) => only.split(',').includes(r.name)) : RUNS;
if (selected.length === 0) {
    console.error(`--only matched nothing; available: ${RUNS.map((r) => r.name).join(', ')}`);
    process.exit(2);
}

mkdirSync(out, { recursive: true });
for (const run of selected) {
    const cfg = path.join(out, `${run.name}.json`);
    writeFileSync(cfg, JSON.stringify({
        circuit: run.circuit,
        data,
        outDir: path.join(out, run.name),
        frames: { start: 1, end: 40 },
        saveEvery: 5,
        sweep: { COUPLING: COUPLINGS },
        seeds: run.seeds,
        maxParallel: run.seeds.length,
    }, null, 2));
    process.stderr.write(`running ${run.name} …\n`);
    execFileSync('node', ['--max-old-space-size=8192', path.join(repo, 'scripts', 'batch.mjs'), cfg],
        { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
const stats = (values) => {
    if (!values.length) return null;
    const s = [...values].sort((x, y) => x - y);
    return {
        n: s.length, mean: values.reduce((sum, v) => sum + v, 0) / s.length,
        min: s[0], q25: quantile(s, 0.25), median: quantile(s, 0.5), q75: quantile(s, 0.75), max: s[s.length - 1],
    };
};

const directories = (dir) => readdirSync(dir).filter((d) => statSync(path.join(dir, d)).isDirectory());
const summary = {};
for (const circuit of directories(out)) {
    for (const run of directories(path.join(out, circuit))) {
        const runDir = path.join(out, circuit, run);
        if (!existsSync(path.join(runDir, 'frames'))) continue;
        const info = JSON.parse(readFileSync(path.join(runDir, 'run.json'), 'utf8'));
        const frameData = {};
        for (const f of readdirSync(path.join(runDir, 'frames')).sort()) {
            const text = readFileSync(path.join(runDir, 'frames', f), 'utf8');
            const cells = JSON.parse(text);
            const species = {};
            for (const s of Object.keys(cells[0]?.cytoplasmConcentrations ?? {})) {
                species[s] = stats(cells.map((c) => c.cytoplasmConcentrations[s]));
            }
            for (const s of Object.keys(cells[0]?.extracellularConcentrations ?? {})) {
                species[`ext:${s}`] = stats(cells.map((c) => c.extracellularConcentrations[s]));
            }
            frameData[f] = { sha256: createHash('sha256').update(text).digest('hex'), cells: cells.length, species };
        }
        summary[`${circuit}/${run}`] = {
            engineCommit: info.engineCommit, seed: info.seed, overrides: info.overrides,
            circuit: path.basename(info.circuit), data: path.basename(info.data),
            frames: info.frames, saveEvery: info.saveEvery, minutesPerStep: info.minutesPerStep,
            offGridObservations: info.offGridObservations,
            cellsWithoutSimulatedParent: info.cellsWithoutSimulatedParent,
            frameData,
        };
    }
}
const target = path.join(out, 'summary.json');
writeFileSync(target, JSON.stringify(summary, null, 2));
console.log(target);
console.error(`${Object.keys(summary).length} runs, `
    + `${Object.values(summary).reduce((s, r) => s + Object.keys(r.frameData).length, 0)} frames`);
