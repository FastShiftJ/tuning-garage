import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Quality = 'low' | 'medium' | 'high';

export function detectQuality(): Quality {
  const ua = navigator.userAgent;
  const mobile = /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua) && window.innerWidth < 1100);
  if (mobile) return 'medium';
  return 'high';
}

/** Renderer, Kamera, Orbit-Steuerung und Postprocessing. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private bokeh: BokehPass;
  private timer = new THREE.Timer();
  private callbacks: ((dt: number, t: number) => void)[] = [];
  private frames = 0;
  private fpsTime = 0;
  fps = 60;
  quality: Quality;
  photoMode = false;
  private camTween: { fromPos: THREE.Vector3; toPos: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number; dur: number } | null = null;

  constructor(container: HTMLElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x0b0c0e);
    this.scene.fog = new THREE.Fog(0x0b0c0e, 18, 34);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(env, 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    env.dispose?.();

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(5.5, 2.6, 5.2);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0.8, -1.6);
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.6;
    this.controls.addEventListener('start', () => (this.camTween = null));

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 6, aperture: 0.004, maxblur: 0.012 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.composer.addPass(new OutputPass());

    this.setQuality(quality);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(q: Quality) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.5) : 1);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.bloom.enabled = q !== 'low';
    this.resize();
  }

  private shift = { x: 0, y: 0 };
  private shiftTarget = { x: 0, y: 0 };

  /** Verschiebt den Bildausschnitt, damit das Auto neben bzw. über einem offenen Panel sichtbar bleibt. */
  setPanelShift(x: number, y: number) {
    this.shiftTarget = { x, y };
  }

  private applyShift() {
    const el = this.renderer.domElement.parentElement!;
    const w = el.clientWidth, h = el.clientHeight;
    if (Math.abs(this.shift.x) < 0.5 && Math.abs(this.shift.y) < 0.5) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h);
  }

  resize() {
    const el = this.renderer.domElement.parentElement!;
    const w = el.clientWidth, h = el.clientHeight;
    this.camera.aspect = w / Math.max(1, h);
    // Hochformat (Smartphone): mehr Sichtfeld
    this.camera.fov = this.camera.aspect < 0.8 ? 62 : 42;
    this.applyShift();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom.resolution.set(w / 2, h / 2);
  }

  onFrame(cb: (dt: number, t: number) => void) {
    this.callbacks.push(cb);
  }

  flyTo(pos: THREE.Vector3, target: THREE.Vector3, dur = 1.2) {
    this.camTween = { fromPos: this.camera.position.clone(), toPos: pos.clone(), fromT: this.controls.target.clone(), toT: target.clone(), t: 0, dur };
  }

  setDof(enabled: boolean, focus = 6, aperture = 0.004, maxblur = 0.012) {
    this.bokeh.enabled = enabled;
    const u = this.bokeh.uniforms as unknown as Record<string, { value: number }>;
    u.focus.value = focus;
    u.aperture.value = aperture;
    u.maxblur.value = maxblur;
  }

  start() {
    const loop = () => {
      requestAnimationFrame(loop);
      this.timer.update();
      const dt = Math.min(0.05, this.timer.getDelta());
      const t = this.timer.getElapsed();
      if (this.camTween) {
        const c = this.camTween;
        c.t += dt / c.dur;
        const k = c.t >= 1 ? 1 : 1 - Math.pow(1 - c.t, 3);
        this.camera.position.lerpVectors(c.fromPos, c.toPos, k);
        this.controls.target.lerpVectors(c.fromT, c.toT, k);
        if (c.t >= 1) this.camTween = null;
      }
      const dx = this.shiftTarget.x - this.shift.x, dy = this.shiftTarget.y - this.shift.y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        const k = Math.min(1, dt * 6);
        this.shift.x += dx * k;
        this.shift.y += dy * k;
        this.applyShift();
        this.camera.updateProjectionMatrix();
      }
      this.controls.update();
      for (const cb of this.callbacks) cb(dt, t);
      this.render();
      this.frames++;
      this.fpsTime += dt;
      if (this.fpsTime >= 0.5) {
        this.fps = this.frames / this.fpsTime;
        this.frames = 0;
        this.fpsTime = 0;
      }
    };
    loop();
  }

  render() {
    if (this.quality === 'low' && !this.bokeh.enabled) this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  /** Screenshot (rendert synchron und liest den Puffer sofort aus) */
  capture(): string {
    this.render();
    return this.renderer.domElement.toDataURL('image/png');
  }
}
