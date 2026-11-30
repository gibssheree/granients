import {
  Group,
  ImageBitmapLoader,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
} from 'three';
import { getStyle, styles } from '../lib/catalogue';
import { thumb } from '../lib/site';
import { WALL_ROWS } from '../lib/picks';

export interface FlyTile {
  id: string;
  name: string;
  category: string;
}

// Picked to show the range: the wall's two rows plus more from every category.
const EXTRA = [
  'gradients/radial-gradient', 'gradients/conic-gradient', 'gradients/neon-gradient', 'gradients/iridescent-gradient',
  'gradients/sunset-gradient', 'gradients/liquid-gradient', 'liquid/metaballs', 'liquid/blob-animation',
  'liquid/organic-morphing', 'liquid/ink-in-water', 'generative/cellular-automata', 'generative/parametric-design',
  'geometry/torus-geometry', 'geometry/isometric-geometry', 'futuristic/glassmorphism', 'futuristic/holographic-objects',
  'futuristic/voxel-art', 'light/light-beams', 'light/glowing-orbs', 'optical/op-art', 'optical/interference-patterns',
  'retro/y2k-aesthetic', 'retro/crt-aesthetic', 'nature/galaxy-simulation', 'waves/topographic-lines', 'waves/3d-wave-grids',
  'directions/solarpunk', 'type/liquid-typography',
];

/** Tiles in an order that alternates categories, so neighbours look different. */
export function flyTiles(): FlyTile[] {
  const ids = [...new Set([...WALL_ROWS[0], ...WALL_ROWS[1], ...EXTRA])].filter((id) => getStyle(id));
  const out: FlyTile[] = [];
  const pool = ids.map((id) => getStyle(id)!);
  while (pool.length) {
    const last = out[out.length - 1]?.category;
    const i = Math.max(0, pool.findIndex((s) => s.category !== last));
    const [s] = pool.splice(i, 1);
    out.push({ id: s.id, name: s.name, category: s.categoryTitle });
  }
  return out;
}

export const TOTAL_STYLES = styles.length;

const TILE_W = 1.6;
const TILE_H = 1.0;
const STEP = 1.25; // depth between tiles
const Z_START = 7;

const VERT = /* glsl */ `
  uniform float uHover;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec3 p = position * (1.0 + uHover * 0.08);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uReady;
  uniform float uHover;
  uniform vec2 uSize;
  uniform float uRadius;
  varying vec2 vUv;
  varying float vDepth;

  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = roundedBox(p, uSize * 0.5, uRadius);
    float aa = max(fwidth(d), 0.002);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    vec3 col = mix(vec3(0.09, 0.09, 0.1), texture2D(uMap, vUv).rgb, uReady);
    col += uHover * 0.06;
    // Far tiles dissolve into the dark; near ones fade out before they reach the camera.
    float fade = smoothstep(30.0, 11.0, vDepth) * smoothstep(0.6, 2.4, vDepth);
    gl_FragColor = vec4(col, mask * fade);
  }
`;

interface Tile {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  info: FlyTile;
  x: number;
  y: number;
  z: number;
  phase: number;
}

/**
 * A field of style stills in 3D. `setProgress(0..1)` flies the camera through it; the pointer
 * steers a little and picks tiles. Renders only between `start()` and `stop()`.
 */
export class FlyGallery {
  onHover: (tile: FlyTile | null, x: number, y: number) => void = () => {};
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, 1, 0.1, 60);
  private group = new Group();
  private tiles: Tile[] = [];
  /** The hero card, handed over from the page: it flies off into the tunnel in real perspective. */
  private hero: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  private heroT = 0;
  private heroOn = false;
  private heroScale = 0.6;
  private heroRadiusPx = 44;
  private raycaster = new Raycaster();
  private pointer = new Vector2(9, 9);
  private client = { x: 0, y: 0 };
  private steer = { x: 0, y: 0 };
  private progress = 0;
  private hovered: Tile | null = null;
  private raf = 0;
  private running = false;
  private disposed = false;
  private travel: number;

  constructor(private canvas: HTMLCanvasElement, infos: FlyTile[]) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(this.group);
    // The hero panel rides with the camera, so it starts exactly where the card was on screen.
    this.scene.add(this.camera);

    const geometry = new PlaneGeometry(TILE_W, TILE_H);
    infos.forEach((info, i) => {
      const angle = i * 2.39996; // golden angle: an even spiral with no repeats
      const r = 2.2 + ((i * 7919) % 17) / 17 * 1.5;
      const tile: Tile = {
        info,
        x: Math.cos(angle) * r * 1.45,
        y: Math.sin(angle) * r * 0.82,
        z: -i * STEP,
        phase: (i * 1.618) % (Math.PI * 2),
        mesh: new Mesh(
          geometry,
          new ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            transparent: true,
            depthWrite: false,
            uniforms: { uMap: { value: null }, uReady: { value: 0 }, uHover: { value: 0 }, uSize: { value: new Vector2(TILE_W, TILE_H) }, uRadius: { value: 0.07 } },
          }),
        ),
      };
      tile.mesh.position.set(tile.x, tile.y, tile.z);
      tile.mesh.rotation.y = -tile.x * 0.07;
      tile.mesh.rotation.x = tile.y * 0.06;
      this.group.add(tile.mesh);
      this.tiles.push(tile);
    });
    this.travel = infos.length * STEP;
    this.camera.position.z = Z_START;
    this.load();
  }

  /** Downscaled textures: plenty for tiles this size, and light on GPU memory. */
  private load() {
    const done = (tile: Tile, tex: Texture) => {
      if (this.disposed) return tex.dispose();
      tex.needsUpdate = true;
      tile.mesh.material.uniforms.uMap.value = tex;
      const u = tile.mesh.material.uniforms.uReady;
      const t0 = performance.now();
      const fade = () => {
        u.value = Math.min(1, (performance.now() - t0) / 500);
        if (u.value < 1 && !this.disposed) requestAnimationFrame(fade);
      };
      fade();
    };
    const bitmaps = typeof createImageBitmap === 'function';
    const loader = bitmaps
      ? new ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', resizeWidth: 384, resizeHeight: 240, resizeQuality: 'medium' })
      : null;
    const fallback = new TextureLoader();
    for (const tile of this.tiles) {
      const url = thumb(tile.info.id);
      if (loader)
        loader.load(
          url,
          (bmp) => {
            // Already flipped when decoded; WebGL ignores flipY for bitmaps.
            const tex = new Texture(bmp as ImageBitmap);
            tex.flipY = false;
            done(tile, tex);
          },
          undefined,
          () => fallback.load(url, (t) => done(tile, t)),
        );
      else fallback.load(url, (t) => done(tile, t));
    }
  }

  setProgress(p: number) {
    this.progress = p;
  }

  /** The picture on the hero panel: a still of the live hero, taken just before the hand-over. */
  setHeroImage(source: ImageBitmap | HTMLImageElement, flipped: boolean) {
    if (this.disposed) return;
    const tex = new Texture(source);
    tex.flipY = !flipped;
    tex.needsUpdate = true;
    if (!this.hero) {
      this.hero = new Mesh(
        new PlaneGeometry(1, 1),
        new ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: FRAG,
          transparent: true,
          depthWrite: false,
          uniforms: { uMap: { value: tex }, uReady: { value: 1 }, uHover: { value: 0 }, uSize: { value: new Vector2(1, 1) }, uRadius: { value: 0.1 } },
        }),
      );
      this.hero.renderOrder = 10;
      this.hero.visible = false;
      this.camera.add(this.hero);
    } else {
      (this.hero.material.uniforms.uMap.value as Texture | null)?.dispose();
      this.hero.material.uniforms.uMap.value = tex;
    }
  }

  /**
   * `t` 0: the panel covers exactly the card on screen (scaled `scale`, corners `radiusPx`).
   * `t` 1: far down the tunnel. `on` shows it (the page hides its own card at the same moment).
   */
  setHero(t: number, on: boolean, scale = 0.6, radiusPx = 44) {
    this.heroT = t;
    this.heroOn = on;
    this.heroScale = scale;
    this.heroRadiusPx = radiusPx;
  }

  private placeHero() {
    const hero = this.hero;
    if (!hero) return;
    hero.visible = this.heroOn;
    if (!this.heroOn) return;
    const D = 4; // distance in front of the camera at the hand-over
    const viewH = 2 * D * Math.tan((this.camera.fov * Math.PI) / 360);
    const viewW = viewH * this.camera.aspect;
    const w = viewW * this.heroScale;
    const h = viewH * this.heroScale;
    const e = this.heroT;
    // Away from the camera, accelerating, tipping back and drifting towards the tunnel wall.
    hero.position.set(e * e * 1.6, e * 0.9, -D - e * e * 30);
    hero.rotation.set(-e * 0.55, -e * 0.7, e * 0.18);
    hero.scale.set(w, h, 1);
    const u = hero.material.uniforms;
    (u.uSize.value as Vector2).set(w, h);
    u.uRadius.value = (this.heroRadiusPx * this.heroScale / Math.max(1, this.canvas.clientHeight)) * viewH;
  }

  setSize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    // Keep the tunnel wide enough on portrait screens.
    this.camera.fov = this.camera.aspect < 1 ? 70 : 50;
    this.camera.updateProjectionMatrix();
  }

  /** Pointer position in client pixels, for steering and picking. */
  pointerAt(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    this.client = { x: clientX, y: clientY };
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  pointerLeave() {
    this.pointer.set(9, 9);
  }

  /** The tile under the pointer, if any. */
  get current(): FlyTile | null {
    return this.hovered?.info ?? null;
  }

  start() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame = (now: number) => {
    if (!this.running) return;
    const t = now / 1000;
    const camZ = Z_START - this.progress * this.travel * 0.85;
    const aim = this.pointer.x > 5 ? { x: 0, y: 0 } : { x: this.pointer.x, y: this.pointer.y };
    this.steer.x += (aim.x - this.steer.x) * 0.05;
    this.steer.y += (aim.y - this.steer.y) * 0.05;

    this.camera.position.set(this.steer.x * 0.7, this.steer.y * 0.45, camZ);
    this.camera.lookAt(this.steer.x * 0.25, this.steer.y * 0.2, camZ - 10);
    // The whole field turns slowly, and a little more as you fly.
    this.group.rotation.z = t * 0.025 + this.progress * 0.9;

    // An endless tunnel: tiles that pass behind the camera wrap round to the far end.
    const front = camZ - 1.2;
    for (const tile of this.tiles) {
      const d = (((front - tile.z) % this.travel) + this.travel) % this.travel;
      tile.mesh.position.z = front - d;
      tile.mesh.position.y = tile.y + Math.sin(t * 0.7 + tile.phase) * 0.07;
      tile.mesh.rotation.z = -this.group.rotation.z;
    }

    this.placeHero();
    this.pick();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };

  private pick() {
    let next: Tile | null = null;
    if (this.pointer.x < 5) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.tiles.map((t) => t.mesh), false);
      for (const hit of hits) {
        const depth = this.camera.position.z - hit.object.position.z;
        if (depth > 2.4 && depth < 18) {
          next = this.tiles.find((t) => t.mesh === hit.object) ?? null;
          break;
        }
      }
    }
    for (const tile of this.tiles) {
      const u = tile.mesh.material.uniforms.uHover;
      u.value += ((tile === next ? 1 : 0) - u.value) * 0.15;
    }
    if (next !== this.hovered) {
      this.hovered = next;
      this.canvas.style.cursor = next ? 'pointer' : '';
    }
    this.onHover(next?.info ?? null, this.client.x, this.client.y);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    if (this.hero) {
      (this.hero.material.uniforms.uMap.value as Texture | null)?.dispose();
      this.hero.material.dispose();
      this.hero.geometry.dispose();
    }
    for (const tile of this.tiles) {
      (tile.mesh.material.uniforms.uMap.value as Texture | null)?.dispose();
      tile.mesh.material.dispose();
    }
    this.tiles[0]?.mesh.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
