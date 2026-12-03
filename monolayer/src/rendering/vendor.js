import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);

export { THREE, OrbitControls, Chart };
