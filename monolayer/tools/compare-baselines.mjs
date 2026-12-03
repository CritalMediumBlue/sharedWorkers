#!/usr/bin/env node
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--tolerance');
const ti = process.argv.indexOf('--tolerance');
const tol = ti >= 0 ? Number(process.argv[ti + 1]) : 0;

if (args.length !== 2) {
    console.error('usage: compare-baselines.mjs <recorded.json> <summary.json|dir> [--tolerance <rel>]');
    process.exit(2);
}
const load = (p) => {
    const f = existsSync(p) && statSync(p).isDirectory() ? path.join(p, 'summary.json') : p;
    return JSON.parse(readFileSync(f, 'utf8'));
};
const recorded = load(args[0]);
const actual = load(args[1]);

const problems = [];
const close = (a, b) => {
    if (a === b) return true;
    if (!tol || typeof a !== 'number' || typeof b !== 'number') return false;
    const scale = Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
    return Math.abs(a - b) / scale <= tol;
};

for (const k of Object.keys(recorded)) {
    if (!(k in actual)) { problems.push(`${k}: missing from the new summary`); continue; }
    const r = recorded[k], a = actual[k];
    for (const f of ['offGridObservations', 'cellsWithoutSimulatedParent', 'seed', 'saveEvery']) {
        if (r[f] !== a[f]) problems.push(`${k}: ${f} ${r[f]} -> ${a[f]}`);
    }
    if (!close(r.minutesPerStep, a.minutesPerStep)) {
        problems.push(`${k}: minutesPerStep ${r.minutesPerStep} -> ${a.minutesPerStep}`);
    }
    const rf = r.frameData, af = a.frameData;
    for (const f of Object.keys(rf)) {
        if (!(f in af)) { problems.push(`${k}/${f}: frame missing`); continue; }
        if (rf[f].sha256 === af[f].sha256) continue;
        if (!tol) {
            const diffs = [];
            for (const s of Object.keys(rf[f].species)) {
                const x = rf[f].species[s], y = af[f].species[s];
                if (!x || !y) { diffs.push(`${s}: species missing`); continue; }
                for (const stat of ['mean', 'median', 'min', 'max']) {
                    if (x[stat] !== y[stat]) {
                        diffs.push(`${s}.${stat} ${x[stat]} -> ${y[stat]}`);
                    }
                }
            }
            if (rf[f].cells !== af[f].cells) diffs.push(`cells ${rf[f].cells} -> ${af[f].cells}`);
            problems.push(`${k}/${f}: bytes differ` + (diffs.length ? `; ${diffs.slice(0, 6).join('; ')}` : ' (statistics identical — formatting only)'));
        } else {
            for (const s of Object.keys(rf[f].species)) {
                const x = rf[f].species[s], y = af[f].species[s];
                if (!x || !y) { problems.push(`${k}/${f}: species ${s} missing`); continue; }
                for (const stat of ['mean', 'median', 'min', 'max', 'q25', 'q75']) {
                    if (!close(x[stat], y[stat])) {
                        problems.push(`${k}/${f}: ${s}.${stat} ${x[stat]} -> ${y[stat]} (> ${tol})`);
                    }
                }
            }
        }
    }
}

for (const k of Object.keys(actual)) {
    if (!(k in recorded)) problems.push(`${k}: present in the new summary but not recorded`);
}

const frames = Object.values(recorded).reduce((s, r) => s + Object.keys(r.frameData).length, 0);
if (problems.length === 0) {
    console.log(`OK: ${Object.keys(recorded).length} runs, ${frames} frames `
        + (tol ? `match within a relative ${tol}` : 'match byte for byte'));
    process.exit(0);
}
console.error(`FAILED: ${problems.length} difference(s)`);
for (const p of problems.slice(0, 40)) console.error('  ' + p);
if (problems.length > 40) console.error(`  … and ${problems.length - 40} more`);
process.exit(1);
