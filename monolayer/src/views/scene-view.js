import { connectToWorker } from '../lib/worker-client.js';
import { THREE, OrbitControls } from '../rendering/vendor.js';
import { setupStage, createRenderScheduler } from '../rendering/stage.js';
import { setupCapsulePool, updateCapsules, setBacterialColor } from '../rendering/capsulePool.js';
import { setupMesh, updateSurfaceMesh, calculateColor } from '../rendering/mesh.js';
import { CONFIG } from '../config.js';

export function mountSceneView(workerName) {
    let stage = {};
    let capsules = [];
    let mesh = null;
    let latestBacteria = null;
    let latestConcentration = null;
    let ready = false;

    let capsulesDirty = false;
    let meshDirty = false;
    let resizeListening = false;
    const requestRender = createRenderScheduler(renderFrame);

    let capsuleVisibility = true;
    let meshScale = 60;
    let meshTranslationZ = 0;
    let colorMultiplier = 100;
    let helperGrid = null;
    let helperAxes = null;

    let scaleBarCanvas = null;
    let scaleBarCtx = null;
    let lastScaleBarMin = null;
    let lastScaleBarMax = null;
    let lastScaleBarColorMultiplier = null;

    connectToWorker(
        ['state:init', 'state:bacteria', 'state:concentrations', 'state:coloringRule', 'state:viz'],
        onMessage,
        workerName
    );

    function onMessage(msg) {
        switch (msg.type) {
            case 'state:init':
                setupScene(msg.data);
                break;

            case 'state:bacteria':
                latestBacteria = msg.data;
                capsulesDirty = true;
                requestRender();
                break;

            case 'state:concentrations':
                latestConcentration = msg.data;
                meshDirty = true;
                requestRender();
                break;

            case 'state:coloringRule':
                applyColoringRule(msg.data);
                break;

            case 'state:viz':
                handleVizCommand(msg.data);
                break;
        }
    }

    function setupScene(initData) {
        const SCENE     = CONFIG.SCENE;
        const BACTERIUM = CONFIG.BACTERIUM;
        const GRID      = CONFIG.GRID;

        stage    = setupStage(SCENE, THREE, OrbitControls, stage, mesh, capsules);
        capsules = setupCapsulePool(stage, BACTERIUM, THREE, capsules);
        mesh     = setupMesh(stage, THREE, GRID);

        helperAxes = new THREE.AxesHelper(100);
        helperGrid = new THREE.GridHelper(200, 200, 0xFFFFFF, 0xFFFFFF);
        helperGrid.material.transparent = true;
        helperGrid.material.opacity = 0.50;
        helperGrid.rotation.x = Math.PI / 2;
        helperGrid.visible = false;
        helperAxes.visible = false;
        stage.scene.add(helperAxes);
        stage.scene.add(helperGrid);

        stage.scene.fog = new THREE.Fog(SCENE.FOG_COLOR, SCENE.FOG_NEAR, SCENE.FOG_FAR);

        if (initData.coloringRule) {
            applyColoringRule(initData.coloringRule);
        }

        setupScaleBar();

        stage.camera.controls.addEventListener('change', requestRender);
        if (!resizeListening) {
            window.addEventListener('resize', requestRender);
            resizeListening = true;
        }

        ready = true;
        capsulesDirty = latestBacteria !== null;
        meshDirty = latestConcentration !== null;
        requestRender();
    }

    function setupScaleBar() {
        if (scaleBarCanvas && scaleBarCanvas.parentNode) {
            scaleBarCanvas.parentNode.removeChild(scaleBarCanvas);
        }

        scaleBarCanvas = document.createElement('canvas');
        scaleBarCanvas.width  = 60;
        scaleBarCanvas.height = 220;
        scaleBarCanvas.style.position   = 'fixed';
        scaleBarCanvas.style.bottom     = '20px';
        scaleBarCanvas.style.right      = '20px';
        scaleBarCanvas.style.zIndex     = '10';
        scaleBarCanvas.style.display    = 'none';
        scaleBarCanvas.style.pointerEvents = 'none';
        document.body.appendChild(scaleBarCanvas);

        scaleBarCtx = scaleBarCanvas.getContext('2d');
    }

    function drawScaleBar(minVal, maxVal, cm) {
        const ctx    = scaleBarCtx;
        const W      = scaleBarCanvas.width;
        const H      = scaleBarCanvas.height;
        const barX   = 0;
        const barW   = 20;
        const barTop = 20;
        const barH   = H - 50;

        ctx.clearRect(0, 0, W, H);

        for (let py = 0; py < barH; py++) {
            const t = 1 - py / (barH - 1);
            const concentration = minVal + t * (maxVal - minVal);
            const { r, g, b } = calculateColor(concentration * cm);
            ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
            ctx.fillRect(barX, barTop + py, barW, 1);
        }

        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, barTop, barW, barH);

        ctx.fillStyle = 'white';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';

        ctx.fillText(maxVal.toFixed(4), barX + barW + 4, barTop + 6);
        ctx.fillText(((minVal + maxVal) / 2).toFixed(4), barX + barW + 4, barTop + barH / 2 + 4);
        ctx.fillText(minVal.toFixed(4), barX + barW + 4, barTop + barH + 4);
    }

    function applyColoringRule(rule) {
        Object.entries(rule).forEach(([species, color]) => {
            setBacterialColor(species, color);
        });
        capsulesDirty = true;
        requestRender();
    }

    function handleVizCommand(data) {
        if (!ready) return;
        const { action, value } = data;

        switch (action) {
            case 'setMeshVisible':
                if (mesh) mesh.visible = value;
                if (scaleBarCanvas) scaleBarCanvas.style.display = value ? 'block' : 'none';
                meshDirty = true;
                break;
            case 'setCapsuleVisibility':
                capsuleVisibility = value;
                capsulesDirty = true;
                break;
            case 'visibleGridAndAxes':
                if (helperGrid) helperGrid.visible = value;
                if (helperAxes) helperAxes.visible = value;
                break;
            case 'setMeshScale':
                meshScale = value;
                meshDirty = true;
                break;
            case 'translateMesh':
                meshTranslationZ = value;
                meshDirty = true;
                break;
            case 'setColorMultiplier':
                colorMultiplier = value;
                lastScaleBarColorMultiplier = null;
                meshDirty = true;
                break;
        }
        requestRender();
    }

    function renderFrame() {
        if (!ready) return;

        if (capsulesDirty) {
            capsulesDirty = false;
            updateCapsules(latestBacteria, THREE, capsules, capsuleVisibility);
        }

        if (meshDirty && latestConcentration && mesh && mesh.visible) {
            meshDirty = false;
            updateSurfaceMesh(mesh, latestConcentration.conc, meshScale, meshTranslationZ, colorMultiplier);

            const conc = latestConcentration.conc;
            let minVal = Infinity, maxVal = -Infinity;
            for (let i = 0; i < conc.length; i++) {
                if (conc[i] < minVal) minVal = conc[i];
                if (conc[i] > maxVal) maxVal = conc[i];
            }

            if (
                minVal !== lastScaleBarMin ||
                maxVal !== lastScaleBarMax ||
                colorMultiplier !== lastScaleBarColorMultiplier
            ) {
                lastScaleBarMin = minVal;
                lastScaleBarMax = maxVal;
                lastScaleBarColorMultiplier = colorMultiplier;
                drawScaleBar(minVal, maxVal, colorMultiplier);
            }
        }

        stage.renderer.render(stage.scene, stage.camera);
    }
}
