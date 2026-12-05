import secreteAndSense from '../../circuits/secrete-and-sense.js?raw';
import twoSignals from '../../circuits/two-signals.js?raw';
import demoTrajectoriesUrl from '../../data/demo-trajectories.json?url';

export const DEMO_TRAJECTORIES = { name: 'demo-trajectories.json', url: demoTrajectoriesUrl };

const yellow = (intensity) => ({ r: 255, g: 255, b: 0, a: 1, intensity });
const cyan = (intensity) => ({ r: 0, g: 255, b: 255, a: 1, intensity });

export const EXAMPLES = [
    {
        key: 'secrete-and-sense',
        label: 'Secrete and sense: producers secrete one signal, every cell responds',
        circuitFile: 'secrete-and-sense.js',
        circuit: secreteAndSense,
        colors: { G: yellow(0.001), producer: cyan(1) },
    },
    {
        key: 'two-signals',
        label: 'Two signals: a slow activator and a fast inhibitor',
        circuitFile: 'two-signals.js',
        circuit: twoSignals,
        colors: { G: yellow(0.006) },
    },
];

export async function fetchText(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
    return response.text();
}
