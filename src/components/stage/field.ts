import * as THREE from "three";
import { buildShapes, type ShapeName } from "./shapes";

export type Layout = "center" | "right" | "low";

interface MorphOpts {
  dur?: number;
  spin?: number;
}

const VERT = /* glsl */ `
  attribute vec3 aColor;
  uniform float uSize;
  uniform float uPR;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPR * (4.0 / -mv.z);
  }
`;

const FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.28, d);
    gl_FragColor = vec4(vColor, a * uOpacity);
  }
`;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * A field of particles that flies from one shape to another (gear, wrench, wheel, piston, the GEARO word).
 * Positions are interpolated on the CPU with a small per-particle delay so the shape dissolves and rebuilds organically.
 */
export class MorphField {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  private group = new THREE.Group();
  private geom = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private n: number;
  private shapes: Record<ShapeName, Float32Array> | null = null;
  private cur: Float32Array;
  private from: Float32Array;
  private delays: Float32Array;
  private seeds: Float32Array;
  private shape: ShapeName = "scatter";
  private morphStart = 0;
  private morphDur = 1.6;
  private spin = 0;
  private spinAngle = 0;
  private cycleList: ShapeName[] = [];
  private cycleEvery = 0;
  private cycleAt = 0;
  private cycleIdx = 0;
  private layoutName: Layout = "center";
  private lay = { x: 0, y: 0, s: 1, o: 0 };
  private layTarget = { x: 0, y: 0, s: 1, o: 1 };
  private wantVisible = true;
  private mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  private raf = 0;
  private last = 0;
  private reduced: boolean;
  private pending: Array<() => void> = [];
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.innerWidth < 760;
    this.n = small ? 2600 : 5200;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.camera.position.set(0, 0, 4);

    this.cur = new Float32Array(this.n * 3);
    this.from = new Float32Array(this.n * 3);
    this.delays = new Float32Array(this.n);
    this.seeds = new Float32Array(this.n);
    const colors = new Float32Array(this.n * 3);
    const palette = [
      [0.961, 0.769, 0.0],
      [0.98, 0.83, 0.25],
      [0.878, 0.631, 0.0],
      [0.83, 0.84, 0.83],
      [0.6, 0.62, 0.65],
    ];
    for (let i = 0; i < this.n; i++) {
      this.delays[i] = Math.random() * 0.4;
      this.seeds[i] = Math.random() * 1000;
      const r = Math.random();
      const c = r < 0.5 ? palette[0] : r < 0.66 ? palette[1] : r < 0.74 ? palette[2] : r < 0.92 ? palette[3] : palette[4];
      colors.set(c, i * 3);
    }
    this.geom.setAttribute("position", new THREE.BufferAttribute(this.cur, 3).setUsage(THREE.DynamicDrawUsage));
    this.geom.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSize: { value: small ? 3.0 : 2.5 },
        uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uOpacity: { value: 0 },
      },
    });
    const pts = new THREE.Points(this.geom, this.mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.scene.add(this.group);

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);
    this.resize();
  }

  async init() {
    this.shapes = await buildShapes(this.n);
    if (this.disposed) return;
    this.cur.set(this.shapes.scatter);
    this.from.set(this.shapes.scatter);
    this.morphStart = performance.now() / 1000;
    this.pending.splice(0).forEach((fn) => fn());
    this.start();
  }

  private whenReady(fn: () => void) {
    if (this.shapes) fn();
    else this.pending.push(fn);
  }

  morph(name: ShapeName, opts: MorphOpts = {}) {
    this.whenReady(() => {
      this.from.set(this.cur);
      this.shape = name;
      this.morphDur = this.reduced ? 0.01 : opts.dur ?? 1.7;
      this.spin = this.reduced ? 0 : opts.spin ?? 0;
      this.spinAngle = 0;
      this.morphStart = performance.now() / 1000;
      this.start();
    });
  }

  cycle(list: ShapeName[], everyMs: number) {
    this.cycleList = list;
    this.cycleEvery = everyMs / 1000;
    this.cycleIdx = 0;
    this.cycleAt = performance.now() / 1000;
    if (list.length) this.morph(list[0], { dur: 1.9 });
  }

  layout(l: Layout) {
    this.layoutName = l;
    this.computeLayout();
  }

  show(v: boolean) {
    this.wantVisible = v;
    this.computeLayout();
    if (v) this.start();
  }

  private computeLayout() {
    const vh = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z;
    const vw = vh * this.camera.aspect;
    const wide = window.innerWidth >= 900 && this.camera.aspect > 1.05;
    let l = this.layoutName;
    if (l === "right" && !wide) l = "low";
    if (l === "center") this.layTarget = { x: 0, y: 0, s: Math.min(vh * 0.32, vw * 0.3), o: 1 };
    if (l === "right") this.layTarget = { x: vw * 0.2, y: 0, s: Math.min(vh * 0.31, vw * 0.2), o: 1 };
    if (l === "low") this.layTarget = { x: 0, y: -vh * 0.3, s: Math.min(vw * 0.45, vh * 0.3), o: 0.35 };
    if (!this.wantVisible) this.layTarget.o = 0;
  }

  private resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.computeLayout();
    this.start();
  };

  private onPointer = (e: PointerEvent) => {
    this.mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };

  private onVisibility = () => {
    if (document.hidden) this.stop();
    else this.start();
  };

  private start() {
    if (!this.raf && !this.disposed && !document.hidden) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame = (nowMs: number) => {
    this.raf = 0;
    if (this.disposed || !this.shapes) return;
    const dt = Math.min(0.05, (nowMs - this.last) / 1000);
    this.last = nowMs;
    const now = nowMs / 1000;

    if (this.cycleList.length > 1 && now - this.cycleAt > this.cycleEvery) {
      this.cycleAt = now;
      this.cycleIdx = (this.cycleIdx + 1) % this.cycleList.length;
      this.morph(this.cycleList[this.cycleIdx], { dur: 1.9 });
    }

    const k = 1 - Math.pow(0.0025, dt);
    this.lay.x += (this.layTarget.x - this.lay.x) * k;
    this.lay.y += (this.layTarget.y - this.lay.y) * k;
    this.lay.s += (this.layTarget.s - this.lay.s) * k;
    this.lay.o += (this.layTarget.o - this.lay.o) * Math.min(1, k * 1.4);
    this.mouse.x += (this.mouse.tx - this.mouse.x) * k;
    this.mouse.y += (this.mouse.ty - this.mouse.y) * k;

    this.spinAngle += this.spin * dt;
    const cs = Math.cos(this.spinAngle);
    const sn = Math.sin(this.spinAngle);
    const target = this.shapes[this.shape];
    const prog = (now - this.morphStart) / this.morphDur;
    const flying = prog < 1;
    const cur = this.cur;
    const from = this.from;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      const tx0 = target[j];
      const ty0 = target[j + 1];
      const tx = tx0 * cs - ty0 * sn;
      const ty = tx0 * sn + ty0 * cs;
      const tz = target[j + 2];
      const seed = this.seeds[i];
      if (flying) {
        const local = Math.min(1, Math.max(0, (prog - this.delays[i]) / 0.6));
        const e = ease(local);
        const w = this.reduced ? 0 : Math.sin(local * Math.PI) * 0.45;
        cur[j] = from[j] + (tx - from[j]) * e + Math.sin(seed + local * 6.0) * w;
        cur[j + 1] = from[j + 1] + (ty - from[j + 1]) * e + Math.cos(seed * 1.3 + local * 5.0) * w;
        cur[j + 2] = from[j + 2] + (tz - from[j + 2]) * e + Math.sin(seed * 0.7) * w * 0.8;
      } else {
        const b = this.reduced ? 0 : 0.006;
        cur[j] = tx + Math.sin(now * 1.3 + seed) * b;
        cur[j + 1] = ty + Math.cos(now * 1.1 + seed) * b;
        cur[j + 2] = tz;
      }
    }
    (this.geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    const sway = this.reduced ? 0 : Math.sin(now * 0.32) * 0.32;
    this.group.position.x = this.lay.x;
    this.group.position.y = this.lay.y;
    this.group.scale.setScalar(this.lay.s);
    this.group.rotation.y = sway + this.mouse.x * 0.22;
    this.group.rotation.x = this.mouse.y * 0.12 - 0.06;
    this.mat.uniforms.uOpacity.value = this.lay.o;
    this.renderer.render(this.scene, this.camera);

    const idle = !this.wantVisible && this.lay.o < 0.01;
    if (!idle) this.raf = requestAnimationFrame(this.frame);
  };

  destroy() {
    this.disposed = true;
    this.stop();
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.geom.dispose();
    this.mat.dispose();
    this.renderer.dispose();
  }
}
