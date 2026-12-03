const coloringRule = {};

export const setBacterialColor = (species, color) => {
    coloringRule[species] = color;
};

const channel = (value) => Math.min(255, Math.max(0, Math.round(value))) / 255;

const rgba = { r: 0, g: 0, b: 0, opacity: 0 };

const getColor = (cytoplasmConcentrations) => {
    let red = 0;
    let green = 0;
    let blue = 0;
    let opacity = 0;
    for (const species in cytoplasmConcentrations) {
        const rule = coloringRule[species];
        const weight = cytoplasmConcentrations[species] * rule.intensity;
        red     += rule.r * weight;
        green   += rule.g * weight;
        blue    += rule.b * weight;
        opacity += rule.a * weight;
    }
    rgba.r = channel(red);
    rgba.g = channel(green);
    rgba.b = channel(blue);
    rgba.opacity = opacity / 2;
    return rgba;
};

export function populateMapCaches(BACTERIUM, THREE, capsuleGeometryCache, edgesGeometryCache) {
    const capSeg    = BACTERIUM.CAP_SEGMENTS;
    const radialSeg = BACTERIUM.RADIAL_SEGMENTS;

    for (let length = 1; length < 30; length++) {
        const geometry = new THREE.CapsuleGeometry(0.5, length, capSeg, radialSeg);
        capsuleGeometryCache.set(length, geometry);

        const scaledGeometry = geometry.clone();
        scaledGeometry.scale(
            BACTERIUM.WIREFRAME_SCALE,
            BACTERIUM.WIREFRAME_SCALE,
            BACTERIUM.WIREFRAME_SCALE,
        );

        const wireframeGeometry = new THREE.EdgesGeometry(scaledGeometry);
        edgesGeometryCache.set(length, wireframeGeometry);
    }
}

export function updateCapsuleColor(capsule, THREE, cytoplasmConcentrations) {
    const { r, g, b, opacity } = getColor(cytoplasmConcentrations);
    capsule.material.color.setRGB(r, g, b, THREE.SRGBColorSpace);
    capsule.material.opacity = opacity;
    capsule.children[0].material.color.copy(capsule.material.color).multiplyScalar(0.1);
    capsule.renderOrder = 0;
}
