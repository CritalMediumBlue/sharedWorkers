const plainArray = (Type, length) => new Type(length);

export function packTrajectories(processed, { start = 0, end, allocate = plainArray } = {}) {
    const series = processed.bacteriaTimeSeries;
    const last = Math.min(end ?? series.length, series.length);
    const frames = last - start;
    if (frames <= 0) throw new Error(`Empty frame range [${start}, ${last})`);

    const offsets = allocate(Int32Array, frames + 1);
    offsets[0] = 0;
    for (let f = 0; f < frames; f++) offsets[f + 1] = offsets[f] + series[start + f].length;
    const cellCount = offsets[frames];
    const ids = allocate(Int32Array, cellCount);
    const xs = allocate(Float64Array, cellCount);
    const ys = allocate(Float64Array, cellCount);
    const angles = allocate(Float64Array, cellCount);
    const longAxes = allocate(Float64Array, cellCount);
    const lengths = allocate(Float64Array, cellCount);
    for (let f = 0; f < frames; f++) {
        series[start + f].forEach((cell, i) => {
            if (!Number.isInteger(cell.id)) throw new Error(`Cell ids must be integers (got ${cell.id})`);
            const k = offsets[f] + i;
            ids[k] = cell.id;
            xs[k] = cell.x;
            ys[k] = cell.y;
            angles[k] = cell.angle;
            longAxes[k] = cell.longAxis;
            lengths[k] = cell.length;
        });
    }

    const lineageEntries = Object.entries(processed.bacteriaLineage);
    const maxId = lineageEntries.reduce((m, [id]) => Math.max(m, Number(id)), 0);
    const lineage = allocate(Int32Array, maxId + 1);
    lineage.fill(-1);
    for (const [id, parent] of lineageEntries) lineage[Number(id)] = parent;

    return {
        offsets, ids, xs, ys, angles, longAxes, lengths, lineage,
        firstFrame: start,
        averageLifetime: processed.averageLifetime,
        fileTitle: processed.fileTitle,
    };
}

export const frameCount = (trajectories) => trajectories.offsets.length - 1;

export function frameCells(trajectories, f) {
    const { offsets, ids, xs, ys, angles, longAxes, lengths } = trajectories;
    const cells = [];
    for (let k = offsets[f]; k < offsets[f + 1]; k++) {
        cells.push({ id: ids[k], x: xs[k], y: ys[k], angle: angles[k], longAxis: longAxes[k], length: lengths[k] });
    }
    return cells;
}
