import { CONFIG } from '../config.js';

const FALLBACK_LIFETIME_FRAMES = 45;

export function processFileData(fileContent, fallbackTitle = 'Unknown Title', { yOffset = CONFIG.DATA.Y_OFFSET } = {}) {
    const data = JSON.parse(fileContent);
    const bacteriaTimeSeries = [];
    let bacteriaLineage;

    for (const [key, cells] of Object.entries(data)) {
        if (key === 'lineage') {
            bacteriaLineage = cells;
            continue;
        }
        bacteriaTimeSeries.push(cells.map((cell) => Object.seal({
            id: cell.id,
            y: Math.round((cell.y - yOffset) * 10) / 10,
            x: Math.round(cell.x * 10) / 10,
            angle: Math.round(cell.an * 50) / 50,
            longAxis: Math.round(cell.le),
            length: cell.le,
        })));
    }
    if (!bacteriaLineage) throw new Error('The trajectory file has no "lineage" entry.');

    const averageLifetime = meanLifetime(bacteriaTimeSeries, bacteriaLineage);
    return { bacteriaTimeSeries, averageLifetime, bacteriaLineage, fileTitle: fallbackTitle || 'Unknown Title' };
}

function meanLifetime(bacteriaTimeSeries, bacteriaLineage) {
    const ids = new Set();
    const mothers = new Set();
    for (const frame of bacteriaTimeSeries) {
        for (const { id } of frame) {
            ids.add(id);
            mothers.add(bacteriaLineage[id]);
        }
    }
    if (ids.size !== Object.keys(bacteriaLineage).length) {
        console.warn('The number of distinct cell ids in the frames differs from the number of lineage entries.');
    }

    const firstAndLast = new Map();
    bacteriaTimeSeries.forEach((frame, f) => {
        for (const { id } of frame) {
            if (bacteriaLineage[id] === 0 || !mothers.has(id)) continue;
            const span = firstAndLast.get(id);
            if (span) span[1] = f;
            else firstAndLast.set(id, [f, f]);
        }
    });

    let sum = 0;
    for (const [first, last] of firstAndLast.values()) sum += last - first + 1;
    const average = sum / firstAndLast.size;

    if (!(average >= 1)) {
        console.warn(`No complete cell lifetime could be measured in the trajectory file; assuming ${FALLBACK_LIFETIME_FRAMES} frames per generation.`);
        return FALLBACK_LIFETIME_FRAMES;
    }
    return average;
}
