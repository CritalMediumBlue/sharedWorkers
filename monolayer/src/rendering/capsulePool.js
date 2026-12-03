import { populateMapCaches, updateCapsuleColor, setBacterialColor } from './geometries.js';

export { setBacterialColor };

const capsuleGeometryCache = new Map();
const edgesGeometryCache = new Map();

export function setupCapsulePool(stage, BACTERIUM, THREE, capsules) {
    const poolSize = BACTERIUM.INITIAL_POOL_SIZE * 2;

    if (capsuleGeometryCache.size === 0) {
        populateMapCaches(BACTERIUM, THREE, capsuleGeometryCache, edgesGeometryCache);
    }

    while (capsules.length < poolSize) {
        const capsuleMaterial = new THREE.MeshBasicMaterial();
        capsuleMaterial.transparent = true;
        const capsule = new THREE.Mesh(capsuleGeometryCache.get(1), capsuleMaterial);

        const wireframeMaterial = new THREE.LineBasicMaterial({});
        const wireframe = new THREE.LineSegments(edgesGeometryCache.get(1), wireframeMaterial);

        capsule.add(wireframe);
        capsules.push(capsule);
    }

    capsules.forEach(capsule => {
        stage.scene.add(capsule);
    });

    return capsules;
}

export function updateCapsules(bacteriaData, THREE, capsules, capsuleVisibility) {
    let activeCount = 0;
    capsules.forEach(capsule => {
        capsule.visible = false;
    });

    if (!bacteriaData || bacteriaData.length === 0 || capsuleVisibility === false) {
        return;
    }

    bacteriaData.forEach(bacterium => {
        const capsule = capsules[activeCount++];

        const { x, y,
            angle,
            longAxis,
            cytoplasmConcentrations } = bacterium;

        capsule.position.set(x, y, 0);
        capsule.rotation.z = angle * Math.PI;
        updateCapsuleGeometry(capsule, longAxis);
        updateCapsuleColor(capsule, THREE, cytoplasmConcentrations);

        capsule.visible = true;
    });
}

let PCAmaxs = [0, 0, 0];
const previousPCAPositions = new Map();

export function resetPCAs() {
    PCAmaxs = [0, 0, 0];
    previousPCAPositions.clear();
}

export function updateCapsulesPCA(bacteriaData, THREE, capsules, capsuleVisibility, capsuleScale) {
    let activeCount = 0;
    capsules.forEach(capsule => {
        capsule.visible = false;
    });

    if (!bacteriaData || bacteriaData.length === 0 || capsuleVisibility === false) {
        return;
    }

    const allPCA = bacteriaData.map(b => {
        const vals = Object.values(b.cytoplasmConcentrations);
        return [vals[0], vals[1], vals[2]];
    });

    const newPCAmaxs = [0, 1, 2].map(i => Math.max(...allPCA.map(p => p[i])));
    for (let i = 0; i < 3; i++) {
        PCAmaxs[i] = Math.max(PCAmaxs[i], newPCAmaxs[i]);
    }

    const yAxis = new THREE.Vector3(0, 1, 0);

    bacteriaData.forEach((bacterium, idx) => {
        const capsule = capsules[activeCount++];

        const { id, longAxis, cytoplasmConcentrations } = bacterium;

        const raw = allPCA[idx];

        const xPCA = PCAmaxs[0] > 0 ? raw[0] / PCAmaxs[0] : 0;
        const yPCA = PCAmaxs[1] > 0 ? raw[1] / PCAmaxs[1] : 0;
        const zPCA = PCAmaxs[2] > 0 ? raw[2] / PCAmaxs[2] : 0;

        capsule.position.set(xPCA, yPCA, zPCA);
        capsule.scale.set(capsuleScale, capsuleScale, capsuleScale);

        const prev = previousPCAPositions.get(id);
        if (prev) {
            const dx = xPCA - prev.x;
            const dy = yPCA - prev.y;
            const dz = zPCA - prev.z;
            const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (len > 1e-9) {
                const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
                capsule.quaternion.setFromUnitVectors(yAxis, dir);
            }
        } else {
            const motherId = bacterium.parentId;
            if (motherId !== null && motherId !== undefined) {
                const motherPrev = previousPCAPositions.get(motherId);
                if (motherPrev) {
                    const dx = xPCA - motherPrev.x;
                    const dy = yPCA - motherPrev.y;
                    const dz = zPCA - motherPrev.z;
                    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (len > 1e-9) {
                        const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
                        capsule.quaternion.setFromUnitVectors(yAxis, dir);
                    }
                }
            }
        }
        previousPCAPositions.set(id, { x: xPCA, y: yPCA, z: zPCA });

        updateCapsuleGeometry(capsule, longAxis);
        updateCapsuleColor(capsule, THREE, cytoplasmConcentrations);

        capsule.visible = true;
    });

    return PCAmaxs;
}

function updateCapsuleGeometry(capsule, longAxis) {
    const length = Math.min(29, Math.max(1, Math.round(longAxis)));
    const newGeometry = capsuleGeometryCache.get(length);

    if (capsule.geometry !== newGeometry) {
        capsule.geometry = newGeometry;
        capsule.children[0].geometry = edgesGeometryCache.get(length);
    }
}
