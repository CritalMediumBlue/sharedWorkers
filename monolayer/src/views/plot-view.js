import { connectToWorker } from '../lib/worker-client.js';
import { Chart } from '../rendering/vendor.js';
import { setupPlot, updatePlot } from '../rendering/plot.js';

export function mountPlotView(workerName) {
    const plotDiv = document.createElement('div');
    plotDiv.id = 'plot-overlay';
    document.body.appendChild(plotDiv);

    let chart = null;
    let colorRule = {};

    connectToWorker(
        ['state:init', 'state:histories', 'state:coloringRule'],
        onMessage,
        workerName
    );

    function onMessage(msg) {
        switch (msg.type) {
            case 'state:init': {
                const speciesVars = { int: {} };
                (msg.data.speciesNames || []).forEach((name) => {
                    speciesVars.int[name] = { name };
                });
                colorRule = msg.data.coloringRule || {};
                chart = setupPlot(Chart, speciesVars, colorRule);
                break;
            }

            case 'state:histories':
                if (chart) {
                    updatePlot(msg.data, chart, colorRule);
                }
                break;

            case 'state:coloringRule':
                colorRule = msg.data;
                break;
        }
    }
}
