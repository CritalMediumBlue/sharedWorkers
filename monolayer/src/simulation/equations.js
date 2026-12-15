import { COUPLINGS } from './coupling.js';

const mulberry32 = (seed) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export const randomSeed = () => Math.floor(Math.random() * 4294967296);

export function createSeededMath(seed = randomSeed()) {
    let random = mulberry32(seed);
    const math = Object.create(null);
    for (const name of Object.getOwnPropertyNames(Math)) math[name] = Math[name];
    math.random = () => random();
    return {
        math,
        reseed: (newSeed) => { random = mulberry32(newSeed); },
    };
}

export const ENGINE_SETTINGS = ['TIME_SCALE_SECONDS', 'ODE_TIME_STEP', 'ADI_TIME_STEP', 'DOUBLING_TIME_MINUTES'];
export const OPTIONAL_ENGINE_SETTINGS = ['DIFFUSION_STEADY_TOLERANCE', 'COUPLING', 'CELL_WIDTH'];

const isFunction = (f) => typeof f === 'function';

export function validateSpecies(vars) {
    const problems = [];
    for (const compartment of ['int', 'ext']) {
        if (!vars?.[compartment] || typeof vars[compartment] !== 'object') {
            problems.push(`vars.${compartment} must be an object of species`);
        }
    }
    if (problems.length === 0) {
        for (const [name, species] of Object.entries(vars.int)) {
            for (const field of ['val', 'eq']) {
                if (!isFunction(species?.[field])) problems.push(`vars.int.${name}.${field} must be a function`);
            }
        }
        for (const [name, species] of Object.entries(vars.ext)) {
            for (const field of ['val', 'eq', 'diffusion', 'uptake']) {
                if (!isFunction(species?.[field])) problems.push(`vars.ext.${name}.${field} must be a function`);
            }
            if (species?.decay !== undefined && !isFunction(species.decay)) {
                problems.push(`vars.ext.${name}.decay must be a function when given`);
            }
        }
    }
    if (problems.length) throw new Error(`Invalid circuit:\n  ${problems.join('\n  ')}`);
}

export function validateCircuit(vars, params) {
    validateSpecies(vars);
    const problems = [];
    for (const [name, value] of Object.entries(params)) {
        if (name === 'COUPLING') {
            if (!COUPLINGS.includes(value)) problems.push(`params.COUPLING must be one of ${COUPLINGS.map((c) => `"${c}"`).join(', ')} (got ${JSON.stringify(value)})`);
        } else if (!Number.isFinite(value)) {
            problems.push(`params.${name} must be a finite number (got ${JSON.stringify(value)})`);
        }
    }
    for (const name of ENGINE_SETTINGS) {
        if (!(params[name] > 0)) problems.push(`params.${name} must be a positive number (got ${params[name]})`);
    }
    if (problems.length) throw new Error(`Invalid circuit:\n  ${problems.join('\n  ')}`);
}

export function evaluateEquations(text, math) {
    const _window = {};
    new Function('window', 'Math', text)(_window, math);
    if (!_window.vars || !_window.params) {
        throw new Error('The circuit file must define window.vars and window.params.');
    }
    validateCircuit(_window.vars, _window.params);
    return { vars: _window.vars, params: _window.params };
}
