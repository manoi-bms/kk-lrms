// The province as a 3D model, drawn with three.js: one tile per sub-district,
// a column per hospital, an arc per referral route. Loaded on demand by
// ProvinceScene, which owns the labels, tooltips and fallbacks.
import {
  BatchedMesh,
  Box2,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  ShadowMaterial,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { MapLayer } from '@/config/province-map';
import type { ReferralRoute } from '@/types/api';
import {
  createProjection,
  labelPoint,
  outerRings,
  type AreaShapes,
  type GroundPoint,
  type LonLat,
} from './geometry';
import {
  AREA_BASE_HEIGHT,
  AREA_MAX_HEIGHT,
  PROVINCE_SIZE,
  areaHeights,
  areaShade,
  columnHeight,
  mixColor,
  routeArcs,
  type ArcShape,
} from './scene-model';
import type { SceneTheme } from './theme';

export interface SceneHospital {
  hcode: string;
  position: LonLat;
  /** Women in labour. */
  count: number;
  color: string;
  isHigh: boolean;
}

export interface SceneData {
  layer: MapLayer;
  hospitals: readonly SceneHospital[];
  routes: readonly ReferralRoute[];
  /** Pregnant women by sub-district code. */
  homes: ReadonlyMap<string, number>;
  selected: string | null;
}

export type SceneTarget = { kind: 'hospital' | 'area'; id: string };

export interface SceneOptions {
  shapes: AreaShapes;
  theme: SceneTheme;
  /** No movement of its own: every change is shown at once. */
  still: boolean;
  /** Lets the wheel zoom and the right button pan. Off where the page scrolls. */
  zoomable: boolean;
  /** Sways slowly by itself, for a wall display. */
  drifting: boolean;
  onFrame: () => void;
  onLost: () => void;
}

const COLUMN_RADIUS = 1.7;
const PUCK_HEIGHT = 0.7;
const HIT_RADIUS = 3.4;
const TWEEN_MS = 900;
const STAGGER_MS = 500;
const IDLE_FRAME_MS = 1000 / 30;
const MAX_PIXEL_RATIO = 1.75;
const ARC_SECONDS = 4.5;
const FIELD_OF_VIEW = 28;
const START_PITCH = (43 * Math.PI) / 180; // from straight above
const START_TURN = (-14 * Math.PI) / 180;
/** Share of the frame the province fills; the names need the rest. */
const VIEW_FILL_X = 0.94;
const VIEW_FILL_Y = 0.88;
/** Slower than this while moving, and the scene gives up its extras. */
const SLOW_FRAME_MS = 50;
const SLOW_FRAMES = 25;

const SWAY_MS = 9000;
const SWAY_ANGLE = 0.16;
const UP = new Vector3(0, 1, 0);

interface Tween {
  from: number;
  to: number;
}

const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const at = ({ from, to }: Tween, t: number): number => from + (to - from) * t;

/** A WebGL context, or null where drawing would fall to the processor. */
export function openContext(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  return canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
}

function insideRing([x, y]: LonLat, ring: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export class ProvinceScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 10, 900);
  private readonly controls: OrbitControls;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly project;

  private readonly tiles: BatchedMesh;
  private readonly tileCodes: string[] = [];
  /** One index per sub-district; a sub-district in two pieces has two tiles. */
  private readonly areaIndex = new Map<string, number>();
  private readonly tileArea: number[] = [];
  private readonly areaDelay: number[] = [];
  private readonly areaAnchor: GroundPoint[] = [];
  private readonly areaRings: LonLat[][][] = [];
  private readonly height: Tween[] = [];
  private readonly shade: { from: Color; to: Color }[] = [];
  private readonly edges: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly edgeArea: number[] = [];
  /** The outline at both ends of the height range, for fitting the view. */
  private readonly corners: Vector3[];

  private hospitals: (SceneHospital & { ground: GroundPoint; area: number; column: Tween })[] = [];
  private pucks: InstancedMesh | null = null;
  private columns: InstancedMesh | null = null;
  private hits: InstancedMesh | null = null;
  private pulses: Mesh<RingGeometry, MeshBasicMaterial>[] = [];
  private arcs: { curve: CatmullRomCurve3; mesh: Mesh<TubeGeometry, MeshBasicMaterial> }[] = [];
  private arcKeys = '';
  private travellers: InstancedMesh | null = null;

  private layer: MapLayer | null = null;
  private frame = 0;
  private tweenStart = 0;
  private tweening = false;
  private lastDrawn = 0;
  private dirty = true;
  private active = true;
  private slowFrames = 0;
  private still: boolean;
  private swayed = 0;
  private outline: Mesh<TubeGeometry, MeshBasicMaterial>[] = [];
  private outlined: string | null = null;
  private size = { width: 1, height: 1 };

  constructor(
    canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
    private readonly options: SceneOptions,
  ) {
    const { shapes, theme } = options;
    this.still = options.still;
    this.project = createProjection(shapes.amphoe.features, PROVINCE_SIZE);

    this.corners = shapes.amphoe.features.flatMap((feature) =>
      outerRings(feature)
        .flat()
        .map(this.project)
        .flatMap(({ x, z }) => [new Vector3(x, -2, z), new Vector3(x, AREA_MAX_HEIGHT / 3, z)]),
    );
    this.renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    canvas.addEventListener('webglcontextlost', this.onContextLost);

    this.addLights();
    this.addPlinth();
    this.tiles = this.buildTiles();
    this.edges = this.buildEdges();
    this.addDistrictLines();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !options.still;
    this.controls.enableZoom = options.zoomable;
    this.controls.enablePan = options.zoomable;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.25;
    this.controls.minDistance = 60;
    this.controls.maxDistance = 420;
    this.controls.addEventListener('change', this.invalidate);
    // Where the page scrolls, a finger moving up or down still scrolls it.
    if (!options.zoomable) canvas.style.touchAction = 'pan-y';
    this.resetView();
    this.frame = requestAnimationFrame(this.tick);
  }

  // ─── Building ──────────────────────────────────────────────────────────

  private keep<T extends { dispose(): void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private addLights(): void {
    const { theme } = this.options;
    this.scene.add(new HemisphereLight(theme.sky, theme.ground, theme.skyStrength));
    const sun = new DirectionalLight(0xffffff, theme.sunStrength);
    sun.position.set(-60, 95, 45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.normalBias = 0.06;
    const reach = PROVINCE_SIZE * 0.68;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 260 });
    this.scene.add(sun);
  }

  /** Outline of one piece of an area, ready to be raised by a height of 1. */
  private raised(ring: readonly LonLat[]): ExtrudeGeometry {
    const points = ring.slice(0, -1).map((p) => {
      const { x, z } = this.project(p);
      return new Vector2(x, -z);
    });
    const geometry = new ExtrudeGeometry(new Shape(points), { depth: 1, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }

  /** The dark base the tiles stand on, and its shadow on the page. */
  private addPlinth(): void {
    const { shapes, theme } = this.options;
    const material = this.keep(new MeshLambertMaterial({ color: theme.plinth }));
    for (const ring of shapes.amphoe.features.flatMap(outerRings)) {
      const mesh = new Mesh(this.keep(this.raised(ring)), material);
      mesh.scale.y = 2.2;
      mesh.position.y = -2.2;
      mesh.castShadow = true;
      this.scene.add(mesh);
    }
    const floor = new Mesh(
      this.keep(new PlaneGeometry(PROVINCE_SIZE * 3, PROVINCE_SIZE * 3)),
      this.keep(new ShadowMaterial({ opacity: theme.shadow })),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.25;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private buildTiles(): BatchedMesh {
    const { features } = this.options.shapes.tambons;
    const pieces: { geometry: ExtrudeGeometry; area: number }[] = [];
    for (const feature of features) {
      const area = this.areaIndex.size;
      const rings = outerRings(feature);
      const anchor = this.project(labelPoint(feature));
      this.areaIndex.set(feature.properties.code, area);
      this.areaAnchor.push(anchor);
      this.areaRings.push(rings);
      this.areaDelay.push((Math.hypot(anchor.x, anchor.z) / PROVINCE_SIZE) * STAGGER_MS);
      this.height.push({ from: 0.05, to: AREA_BASE_HEIGHT });
      const flat = this.flatColor(feature.properties.code);
      this.shade.push({ from: flat.clone(), to: flat.clone() });
      for (const ring of rings) pieces.push({ geometry: this.raised(ring), area });
    }
    const vertices = pieces.reduce((n, p) => n + p.geometry.attributes.position.count, 0);
    const material = this.keep(new MeshLambertMaterial());
    const mesh = new BatchedMesh(pieces.length, vertices, 0, material);
    mesh.sortObjects = false;
    mesh.perObjectFrustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (const { geometry, area } of pieces) {
      geometry.deleteAttribute('uv');
      const id = mesh.addInstance(mesh.addGeometry(geometry));
      this.tileArea[id] = area;
      this.tileCodes[id] = features[area].properties.code;
      geometry.dispose();
    }
    this.scene.add(this.keep(mesh));
    return mesh;
  }

  /** Neighbouring districts get different tints of the same colour. */
  private flatColor(code: string): Color {
    const { land } = this.options.theme;
    return new Color(land[Number(code.slice(2, 4)) % land.length]);
  }

  private buildEdges(): LineSegments<BufferGeometry, LineBasicMaterial> {
    const points: number[] = [];
    this.areaRings.forEach((rings, area) => {
      for (const ring of rings) {
        const ground = ring.map(this.project);
        for (let i = 0; i < ground.length - 1; i++) {
          points.push(ground[i].x, 0, ground[i].z, ground[i + 1].x, 0, ground[i + 1].z);
          this.edgeArea.push(area, area);
        }
      }
    });
    const geometry = this.keep(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    const lines = new LineSegments(
      geometry,
      this.keep(new LineBasicMaterial({ color: this.options.theme.edge, transparent: true, opacity: this.options.theme.edgeOpacity })),
    );
    lines.frustumCulled = false;
    this.scene.add(lines);
    return lines;
  }

  private addDistrictLines(): void {
    const { shapes, theme } = this.options;
    const material = this.keep(new MeshBasicMaterial({ color: theme.border }));
    for (const ring of shapes.amphoe.features.flatMap(outerRings)) {
      const line = new Mesh(this.keep(this.ridge(ring, 0.13)), material);
      line.position.y = AREA_BASE_HEIGHT;
      this.scene.add(line);
    }
  }

  // ─── Data ──────────────────────────────────────────────────────────────

  show(data: SceneData): void {
    const { theme } = this.options;
    const homes = data.layer === 'homes';
    const now = performance.now();
    this.settle(now);

    const heights = areaHeights(data.homes);
    const most = Math.max(0, ...data.homes.values());
    for (const [code, area] of this.areaIndex) {
      this.height[area].to = homes ? (heights.get(code) ?? AREA_BASE_HEIGHT) : AREA_BASE_HEIGHT;
      this.shade[area].to = homes
        ? new Color(mixColor(...theme.ramp, areaShade(data.homes.get(code) ?? 0, most)))
        : this.flatColor(code);
    }
    this.placeHospitals(data, homes);
    this.placeArcs(homes ? [] : data.routes);
    this.placeOutline(homes ? data.selected : null);

    // Redraw the opening only when the picture changes, not on every refresh.
    this.tweenStart = now;
    this.tweening = true;
    if (this.still) this.apply(Infinity);
    this.layer = data.layer;
    this.invalidate();
  }

  /** Where the running change has got to becomes the start of the next one. */
  private settle(now: number): void {
    const t = this.layer === null ? 0 : this.progress(now, 0);
    this.height.forEach((h, area) => (h.from = at(h, this.progressOf(now, area))));
    this.shade.forEach((s, area) => s.from.lerp(s.to, this.progressOf(now, area)));
    for (const hospital of this.hospitals) hospital.column.from = at(hospital.column, t);
  }

  private progress(now: number, delay: number): number {
    const elapsed = now - this.tweenStart - delay;
    return easeOut(Math.min(1, Math.max(0, elapsed / TWEEN_MS)));
  }

  private progressOf(now: number, area: number): number {
    return this.layer === null && !this.tweening ? 0 : this.progress(now, this.areaDelay[area]);
  }

  private placeHospitals(data: SceneData, homes: boolean): void {
    const before = new Map(this.hospitals.map((h) => [h.hcode, h.column.from]));
    const most = Math.max(0, ...data.hospitals.map((h) => h.count));
    this.hospitals = data.hospitals.map((hospital) => ({
      ...hospital,
      ground: this.project(hospital.position),
      area: this.areaRings.findIndex((rings) => rings.some((r) => insideRing(hospital.position, r))),
      column: {
        from: before.get(hospital.hcode) ?? 0,
        to: homes ? 0 : columnHeight(hospital.count, most),
      },
    }));

    const count = this.hospitals.length;
    if (!this.pucks || this.pucks.count !== count) {
      for (const mesh of [this.pucks, this.columns, this.hits]) mesh?.removeFromParent();
      const cylinder = this.keep(new CylinderGeometry(1, 1, 1, 32).translate(0, 0.5, 0));
      const material = this.keep(new MeshLambertMaterial());
      const hidden = this.keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      const instanced = (m: Material) => new InstancedMesh(cylinder, m, count);
      this.pucks = this.keep(instanced(material));
      this.columns = this.keep(instanced(material));
      this.hits = this.keep(instanced(hidden));
      for (const mesh of [this.pucks, this.columns]) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      for (const mesh of [this.pucks, this.columns, this.hits]) {
        mesh.frustumCulled = false;
        this.scene.add(mesh);
      }
    }
    // Where the land carries the figures, unnamed dots would only distract.
    for (const mesh of [this.pucks, this.columns, this.hits]) if (mesh) mesh.visible = !homes;
    const paint = new Color();
    this.hospitals.forEach((hospital, i) => {
      paint.set(hospital.color);
      this.pucks!.setColorAt(i, paint);
      this.columns!.setColorAt(i, paint);
    });
    for (const mesh of [this.pucks, this.columns])
      if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.placePulses(homes ? [] : this.hospitals.filter((h) => h.isHigh));
  }

  /** A ring around each hospital with a high-risk woman in labour. */
  private placePulses(high: readonly SceneHospital[]): void {
    while (this.pulses.length > high.length) {
      const ring = this.pulses.pop()!;
      ring.removeFromParent();
      ring.material.dispose();
      ring.geometry.dispose();
    }
    high.forEach((hospital, i) => {
      if (!this.pulses[i]) {
        const geometry = new RingGeometry(COLUMN_RADIUS * 1.25, COLUMN_RADIUS * 1.6, 48).rotateX(-Math.PI / 2);
        this.pulses[i] = new Mesh(geometry, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
        this.scene.add(this.pulses[i]);
      }
      const { x, z } = this.project(hospital.position);
      this.pulses[i].position.set(x, AREA_BASE_HEIGHT + 0.15, z);
      this.pulses[i].material.color.set(hospital.color);
      this.pulses[i].material.opacity = 0.7;
    });
  }

  private placeArcs(routes: readonly ReferralRoute[]): void {
    const key = routes.map((r) => `${r.from}>${r.to}:${r.count}`).join('|');
    if (key === this.arcKeys) return;
    this.arcKeys = key;
    for (const { mesh } of this.arcs) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.travellers?.removeFromParent();
    this.travellers?.dispose();
    this.travellers = null;

    const places = new Map(this.hospitals.map((h) => [h.hcode, h.ground]));
    this.arcs = routeArcs(routes, places).map((arc) => this.drawArc(arc));
    if (this.arcs.length === 0 || this.still) return;
    this.travellers = new InstancedMesh(
      this.keep(new SphereGeometry(0.62, 12, 8)),
      this.keep(new MeshBasicMaterial({ color: this.options.theme.traveller })),
      this.arcs.length,
    );
    this.travellers.frustumCulled = false;
    this.scene.add(this.travellers);
  }

  /** A ridge around the chosen sub-district. */
  private placeOutline(code: string | null): void {
    if (code === this.outlined) return;
    this.outlined = code;
    for (const mesh of this.outline) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    const area = code === null ? undefined : this.areaIndex.get(code);
    this.outline = (area === undefined ? [] : this.areaRings[area]).map((ring) => {
      const mesh = new Mesh(
        this.ridge(ring, 0.32),
        new MeshBasicMaterial({ color: this.options.theme.selected }),
      );
      this.scene.add(mesh);
      return mesh;
    });
  }

  /** A closed line along a border. WebGL's own lines are always one pixel. */
  private ridge(ring: readonly LonLat[], radius: number): TubeGeometry {
    const points = ring.slice(0, -1).map((p) => {
      const { x, z } = this.project(p);
      return new Vector3(x, 0, z);
    });
    const path = new CatmullRomCurve3(points, true, 'catmullrom', 0);
    return new TubeGeometry(path, ring.length * 2, radius, 5, true);
  }

  private drawArc({ from, to, mid, height, width }: ArcShape) {
    const ground = AREA_BASE_HEIGHT + PUCK_HEIGHT;
    const lift = (p: GroundPoint, q: GroundPoint, t: number, y: number) =>
      new Vector3(p.x + (q.x - p.x) * t, y, p.z + (q.z - p.z) * t);
    const curve = new CatmullRomCurve3([
      new Vector3(from.x, ground, from.z),
      lift(from, mid, 0.5, ground + height * 0.72),
      new Vector3(mid.x, ground + height, mid.z),
      lift(mid, to, 0.5, ground + height * 0.72),
      new Vector3(to.x, ground, to.z),
    ]);
    const material = new MeshBasicMaterial({
      color: this.options.theme.arc,
      transparent: true,
      opacity: this.options.theme.arcOpacity,
      depthWrite: false,
    });
    const mesh = new Mesh(new TubeGeometry(curve, 48, width, 8), material);
    this.scene.add(mesh);
    return { curve, mesh };
  }

  // ─── Drawing ───────────────────────────────────────────────────────────

  private apply(now: number): void {
    const matrix = new Matrix4();
    const color = new Color();
    const heights = this.height.map((h, area) => at(h, this.progressOf(now, area)));
    this.tileArea.forEach((area, id) => {
      this.tiles.setMatrixAt(id, matrix.makeScale(1, heights[area], 1));
      const { from, to } = this.shade[area];
      this.tiles.setColorAt(id, color.copy(from).lerp(to, this.progressOf(now, area)));
    });
    const line = this.edges.geometry.attributes.position as BufferAttribute;
    this.edgeArea.forEach((area, i) => line.setY(i, heights[area] + 0.03));
    line.needsUpdate = true;
    const chosen = this.outlined === null ? undefined : this.areaIndex.get(this.outlined);
    if (chosen !== undefined)
      for (const mesh of this.outline) mesh.position.y = heights[chosen] + 0.1;

    const place = (mesh: InstancedMesh, i: number, p: GroundPoint, y: number, r: number, h: number) =>
      mesh.setMatrixAt(
        i,
        matrix.compose(new Vector3(p.x, y, p.z), new Quaternion(), new Vector3(r, Math.max(h, 0.001), r)),
      );
    const grown = this.progress(now, STAGGER_MS);
    this.hospitals.forEach((hospital, i) => {
      const land = heights[hospital.area] ?? AREA_BASE_HEIGHT;
      const tall = at(hospital.column, grown);
      place(this.pucks!, i, hospital.ground, land, COLUMN_RADIUS * 0.8, PUCK_HEIGHT);
      place(this.columns!, i, hospital.ground, land, COLUMN_RADIUS, tall);
      place(this.hits!, i, hospital.ground, land, HIT_RADIUS, Math.max(tall, 3));
    });
    for (const mesh of [this.pucks, this.columns, this.hits]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  private animate(now: number): void {
    const matrix = new Matrix4();
    this.arcs.forEach(({ curve }, i) => {
      const t = (now / 1000 / ARC_SECONDS + i * 0.37) % 1;
      const { x, y, z } = curve.getPoint(t);
      this.travellers?.setMatrixAt(i, matrix.makeTranslation(x, y, z));
    });
    if (this.travellers) this.travellers.instanceMatrix.needsUpdate = true;
    const beat = (now / 1600) % 1;
    for (const ring of this.pulses) {
      ring.scale.setScalar(1 + beat * 1.3);
      ring.material.opacity = 0.7 * (1 - beat);
    }
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    if (!this.active) return;
    const { drifting } = this.options;
    const moving = !this.still && (this.arcs.length > 0 || this.pulses.length > 0 || drifting);
    const idle = !this.tweening && !this.dirty;
    if (idle && (!moving || now - this.lastDrawn < IDLE_FRAME_MS)) return;
    this.watchSpeed(now);
    this.lastDrawn = now;
    this.dirty = false;
    if (drifting && !this.still) this.sway(now);
    this.controls.update();
    if (this.tweening) {
      this.apply(now);
      if (now - this.tweenStart > TWEEN_MS + STAGGER_MS * 2) this.tweening = false;
    }
    if (moving) this.animate(now);
    this.renderer.render(this.scene, this.camera);
    this.options.onFrame();
  };

  /** A few degrees each way, so north stays at the top. */
  private sway(now: number): void {
    const turn = Math.sin(now / SWAY_MS) * SWAY_ANGLE;
    const { target } = this.controls;
    this.camera.position.sub(target).applyAxisAngle(UP, turn - this.swayed).add(target);
    this.swayed = turn;
  }

  /** On a computer that cannot keep up, stop the shadows and the movement. */
  private watchSpeed(now: number): void {
    if (this.still || !this.tweening) return;
    const took = now - this.lastDrawn;
    this.slowFrames = took > SLOW_FRAME_MS && took < 1000 ? this.slowFrames + 1 : this.slowFrames;
    if (this.slowFrames < SLOW_FRAMES) return;
    this.still = true;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(1);
    this.travellers?.removeFromParent();
    this.apply(Infinity);
    this.tweening = false;
    this.invalidate();
  }

  private readonly invalidate = (): void => {
    this.dirty = true;
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.options.onLost();
  };

  // ─── View ──────────────────────────────────────────────────────────────

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) return;
    const fresh = this.size.width === 1;
    this.size = { width, height };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (fresh || !this.options.zoomable) this.resetView();
    this.invalidate();
  }

  /** The whole province in view, seen from the south. */
  resetView(): void {
    const target = this.controls.target.set(0, 0, 0);
    let distance = 300;
    // Perspective makes the near edge larger, so close in on the fit.
    for (let step = 0; step < 6; step++) {
      this.camera.position.setFromSphericalCoords(distance, START_PITCH, START_TURN).add(target);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      const seen = new Box2();
      for (const corner of this.corners) {
        const { x, y } = corner.clone().project(this.camera);
        seen.expandByPoint(new Vector2(x, y));
      }
      const middle = seen.getCenter(new Vector2());
      const room = seen.getSize(new Vector2()).divide(new Vector2(VIEW_FILL_X * 2, VIEW_FILL_Y * 2));
      const reach = distance * Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
      const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const ahead = new Vector3().crossVectors(UP, right).normalize();
      target
        .addScaledVector(right, middle.x * reach * this.camera.aspect)
        .addScaledVector(ahead, (middle.y * reach) / Math.cos(START_PITCH));
      distance *= Math.max(room.x, room.y);
    }
    this.camera.position.setFromSphericalCoords(distance, START_PITCH, START_TURN).add(target);
    this.swayed = 0;
    this.controls.update();
    this.invalidate();
  }

  zoomBy(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const { minDistance, maxDistance } = this.controls;
    offset.setLength(Math.min(maxDistance, Math.max(minDistance, offset.length() * factor)));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.invalidate();
  }

  /** Off while the page or tab is out of sight. */
  setActive(active: boolean): void {
    this.active = active;
    if (active) this.invalidate();
  }

  // ─── Pointing ──────────────────────────────────────────────────────────

  /** What is under a point of the canvas, in CSS pixels. */
  pick(x: number, y: number): SceneTarget | null {
    const { width, height } = this.size;
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    const [hospital] = this.hits?.visible ? caster.intersectObject(this.hits) : [];
    const [tile] = caster.intersectObject(this.tiles);
    if (this.layer === 'homes') {
      const code = tile?.batchId === undefined ? undefined : this.tileCodes[tile.batchId];
      return code ? { kind: 'area', id: code } : null;
    }
    if (hospital?.instanceId === undefined) return null;
    return { kind: 'hospital', id: this.hospitals[hospital.instanceId].hcode };
  }

  /** Where the top of a hospital's column or an area's tile is on the canvas. */
  screenPoint(target: SceneTarget): { x: number; y: number } | null {
    let point: Vector3;
    if (target.kind === 'area') {
      const area = this.areaIndex.get(target.id);
      if (area === undefined) return null;
      const { x, z } = this.areaAnchor[area];
      point = new Vector3(x, at(this.height[area], this.progressOf(performance.now(), area)), z);
    } else {
      const hospital = this.hospitals.find((h) => h.hcode === target.id);
      if (!hospital) return null;
      const land = this.height[hospital.area];
      const now = performance.now();
      const top =
        (land ? at(land, this.progressOf(now, hospital.area)) : AREA_BASE_HEIGHT) +
        Math.max(PUCK_HEIGHT, at(hospital.column, this.progress(now, STAGGER_MS)));
      point = new Vector3(hospital.ground.x, top, hospital.ground.z);
    }
    point.project(this.camera);
    const { width, height } = this.size;
    return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.controls.dispose();
    this.placePulses([]);
    this.placeArcs([]);
    this.placeOutline(null);
    for (const item of this.disposables) item.dispose();
    this.renderer.dispose();
  }
}
