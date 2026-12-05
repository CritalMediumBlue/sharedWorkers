const sealObject = (obj) => {
    Object.seal(obj);
    Object.preventExtensions(obj);
    return obj;
};

export const createStates = () => {
    const session = {
        animationFrameId: null,
        currentTimeStep: 1,
        play: false,
    };
    sealObject(session);
    return { session };
};

export const createConstants = () => sealObject({
    numberOfTimeSteps: 0,
    fromStepToMinutes: 0,
});

export const doublingTimeMinutes = (params = {}) => {
    const value = params.DOUBLING_TIME_MINUTES;
    if (!(Number.isFinite(value) && value > 0)) {
        throw new Error(`The circuit must define params.DOUBLING_TIME_MINUTES as a positive number (got ${value}).`);
    }
    return value;
};

let numberOfSpecies = 0;
let meanHistories = [];

export const createHistories = (speciesCount) => {
    numberOfSpecies = speciesCount;
    meanHistories = Array.from({ length: speciesCount }, () => []);
};

export const resetHistories = () => {
    if (numberOfSpecies === 0) return;
    meanHistories = Array.from({ length: numberOfSpecies }, () => []);
};

export const updateHistories = (means) => {
    means.slice(0, numberOfSpecies).forEach((mean, index) => {
        meanHistories[index].push(mean);
    });
};

export const getHistories = () => {
    const dataLength = meanHistories[0]?.length || 0;
    const timeIndices = Array.from({ length: dataLength }, (_, index) => index);
    return [[timeIndices, ...meanHistories]];
};
