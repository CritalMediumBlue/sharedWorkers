import { createPlotOptions } from './plotOptions.js';

const PLOT_WINDOW = 500;

const cssColor = (color) => `rgba(${color.r}, ${color.g}, ${color.b}, 0.9)`;

export function setupPlot(Chart, vars, coloringRule) {
    const plotContainer = document.getElementById('plot-overlay');
    plotContainer.innerHTML = '';

    const canvas = document.createElement('canvas');
    canvas.width = plotContainer.clientWidth;
    canvas.height = plotContainer.clientHeight;
    plotContainer.appendChild(canvas);

    return new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels: [],
            datasets: generateDatasets(vars.int, coloringRule),
        },
        options: createPlotOptions(),
    });
}

function generateDatasets(intVars, colorRule) {
    return Object.keys(intVars).map((species) => ({
        label: species,
        data: [],
        borderColor: cssColor(colorRule[species]),
        backgroundColor: cssColor(colorRule[species]),
        borderWidth: 2.5,
        fill: false,
        tension: 0.1,
        pointRadius: 0,
        order: 0,
    }));
}

export function updatePlot(data, chart, colorRule) {
    if (!data) return;

    const means = data[0];
    const numberOfSpecies = means.length - 1;

    const end = means[0].length;
    const start = Math.max(0, end - PLOT_WINDOW);
    const visible = means.map((series) => series.slice(start, end));

    chart.data.labels = visible[0];
    for (let i = 0; i < numberOfSpecies; i++) {
        chart.data.datasets[i].data = visible[i + 1];
    }

    if (colorRule) {
        for (const dataset of chart.data.datasets) {
            const color = colorRule[dataset.label];
            if (color) {
                dataset.borderColor = cssColor(color);
                dataset.backgroundColor = cssColor(color);
            }
        }
    }

    chart.update();
}
