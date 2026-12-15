export const COUPLINGS = ['line', 'node'];

export function couplingSettings(parameters) {
    const mode = parameters.COUPLING ?? 'line';
    if (!COUPLINGS.includes(mode)) {
        throw new Error(`params.COUPLING must be one of ${COUPLINGS.map((c) => `"${c}"`).join(', ')} (got ${JSON.stringify(mode)}).`);
    }
    const cellWidth = parameters.CELL_WIDTH ?? 0.8;
    if (!(Number.isFinite(cellWidth) && cellWidth > 0)) {
        throw new Error(`params.CELL_WIDTH must be a positive number of micrometres (got ${cellWidth}).`);
    }
    return { mode, cellWidth };
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function nearestNode(gx, gy, HEIGHT, WIDTH) {
    const nodeX = Math.round(gx);
    const nodeY = Math.round(gy);
    const clampedX = clamp(nodeX, 0, WIDTH - 1);
    const clampedY = clamp(nodeY, 0, HEIGHT - 1);
    return { idx: clampedY * WIDTH + clampedX, offGrid: clampedX !== nodeX || clampedY !== nodeY };
}

function spread(weights, gx, gy, HEIGHT, WIDTH, w) {
    const x = clamp(gx, 0, WIDTH - 1);
    const y = clamp(gy, 0, HEIGHT - 1);
    const i = Math.min(Math.floor(x), WIDTH - 2);
    const j = Math.min(Math.floor(y), HEIGHT - 2);
    const fx = x - i, fy = y - j;
    const add = (idx, share) => { if (share > 0) weights.set(idx, (weights.get(idx) ?? 0) + share); };
    add(j * WIDTH + i, w * (1 - fx) * (1 - fy));
    add(j * WIDTH + i + 1, w * fx * (1 - fy));
    add((j + 1) * WIDTH + i, w * (1 - fx) * fy);
    add((j + 1) * WIDTH + i + 1, w * fx * fy);
}

function lineWeights(cell, gx, gy, cellWidth, HEIGHT, WIDTH, dx) {
    const span = (cell.length ?? cell.longAxis) + (Math.PI / 4) * cellWidth;
    const points = Math.ceil(span / (dx / 2));
    const ax = Math.sin(Math.PI * cell.angle) / dx;
    const ay = Math.cos(Math.PI * cell.angle) / dx;
    const weights = new Map();
    for (let k = 0; k < points; k++) {
        const s = ((k + 0.5) / points - 0.5) * span;
        spread(weights, gx + s * ax, gy + s * ay, HEIGHT, WIDTH, 1 / points);
    }
    return weights;
}

export function footprint(cell, { mode, cellWidth }, HEIGHT, WIDTH, dx) {
    const gx = -cell.x / dx + WIDTH / 2 - 1;
    const gy = cell.y / dx + HEIGHT / 2;
    const centre = nearestNode(gx, gy, HEIGHT, WIDTH);
    const weights = mode === 'node'
        ? new Map([[centre.idx, 1]])
        : lineWeights(cell, gx, gy, cellWidth, HEIGHT, WIDTH, dx);
    return {
        nodes: Int32Array.from(weights.keys()),
        weights: Float64Array.from(weights.values()),
        offGrid: centre.offGrid,
    };
}

export function readField(conc, { nodes, weights }) {
    let value = 0;
    for (let k = 0; k < nodes.length; k++) value += weights[k] * conc[nodes[k]];
    return value;
}

export function writeField(field, { nodes, weights }, source, sink) {
    for (let k = 0; k < nodes.length; k++) {
        field.sources[nodes[k]] += weights[k] * source;
        field.sinks[nodes[k]] += weights[k] * sink;
    }
}
