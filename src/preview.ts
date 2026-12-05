import {
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from "three";

const riverTile = { height: 0.28, color: 0x4a8f8e, water: true };
const tiles = [
  { q: 0, r: 0, ...riverTile },
  { q: 0, r: 1, ...riverTile },
  { q: 1, r: -1, ...riverTile },
  { q: -1, r: 0, height: 0.92, color: 0x78914f, water: false },
  { q: 0, r: -1, height: 0.65, color: 0x8ea667, water: false },
  { q: 1, r: 0, height: 0.6, color: 0xa2b77b, water: false },
  { q: -1, r: 1, height: 0.58, color: 0xd2bf8e, water: false },
];

export function mountPreview(canvas: HTMLCanvasElement): void {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  camera.position.set(6, 8, 8);
  camera.lookAt(0, 0.35, 0);

  const daylight = new DirectionalLight(0xfff0d7, 2.4);
  daylight.position.set(-4, 8, 4);
  scene.add(daylight, new HemisphereLight(0xf1fffa, 0x596550, 1.3));

  const tileShape = new CylinderGeometry(0.96, 0.98, 1, 6);
  const landSides = new MeshStandardMaterial({ color: 0x656448 });
  const riverSides = new MeshStandardMaterial({ color: 0x3e6e6c });

  for (const { q, r, height, color, water } of tiles) {
    const surface = new MeshStandardMaterial({ color });
    const sides = water ? riverSides : landSides;
    const tile = new Mesh(tileShape, [sides, surface, sides]);
    tile.scale.y = height;
    tile.position.set(Math.sqrt(3) * (q + r / 2), height / 2, 1.5 * r);
    scene.add(tile);
  }

  function render(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const aspect = width / height;
    const halfHeight = Math.max(3.45, 3.2 / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  }

  render();
  new ResizeObserver(render).observe(canvas);
  canvas.addEventListener("webglcontextrestored", render);
}
