/**
 * Vollständig prozeduraler Sound über die Web Audio API.
 * Motorklang: Zündfrequenz = U/min / 60 × Zylinder / 2, Obertöne + Rauschen,
 * Auspuffstufe steuert Filter, Verzerrung und Lautstärke; Turbo pfeift mit Ladedruck.
 */
export interface EngineProfile {
  cylinders: number;
  exhaustTier: number;
  turbo: boolean;
  idleRpm: number;
  redline: number;
}

export interface Volumes {
  master: number;
  sfx: number;
  engine: number;
}

class AudioManager {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private engineBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private engine: EngineVoice | null = null;
  private liftNodes: { osc: OscillatorNode; gain: GainNode } | null = null;
  volumes: Volumes = { master: 0.8, sfx: 0.8, engine: 0.7 };

  /** Muss aus einem Nutzer-Event aufgerufen werden (Autoplay-Regeln, v. a. iOS). */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.engineBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.engineBus.connect(this.master);
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(v: Volumes) {
    this.volumes = { ...v };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, t, 0.05);
    this.engineBus.gain.setTargetAtTime(this.volumes.engine, t, 0.05);
  }

  private noise(): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    return s;
  }

  private env(g: GainNode, t: number, a: number, peak: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  /* ------------------------------ Motor ------------------------------ */
  engineStart(p: EngineProfile) {
    if (!this.ctx) return;
    this.engineStop(true);
    this.engine = new EngineVoice(this.ctx, this.engineBus, this.noise(), this.noise(), p);
  }
  engineSet(rpm: number, load: number) {
    this.engine?.set(rpm, load);
  }
  engineStop(immediate = false) {
    this.engine?.stop(immediate);
    this.engine = null;
  }

  /* ------------------------------ Effekte ------------------------------ */
  impact() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this.noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 1.4;
    const am = ctx.createGain();
    am.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 24;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    lfo.connect(lfoGain).connect(am.gain);
    const out = ctx.createGain();
    this.env(out, t, 0.02, 0.5, 0.75);
    n.connect(bp).connect(am).connect(out).connect(this.sfxBus);
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(420, t);
    whine.frequency.exponentialRampToValueAtTime(180, t + 0.7);
    const wg = ctx.createGain();
    this.env(wg, t, 0.02, 0.06, 0.7);
    whine.connect(wg).connect(this.sfxBus);
    for (const s of [n, lfo, whine]) {
      s.start(t);
      s.stop(t + 0.8);
    }
  }

  ratchet(count = 8) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    for (let i = 0; i < count; i++) {
      const t = ctx.currentTime + i * 0.075;
      const n = this.noise();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3500;
      const g = ctx.createGain();
      this.env(g, t, 0.002, 0.45, 0.03);
      n.connect(hp).connect(g).connect(this.sfxBus);
      n.start(t);
      n.stop(t + 0.05);
    }
  }

  clank() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const [f, a, d] of [[420, 0.25, 0.5], [1130, 0.18, 0.35], [2210, 0.12, 0.25], [3150, 0.08, 0.2]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * (0.97 + Math.random() * 0.06);
      const g = ctx.createGain();
      this.env(g, t, 0.002, a, d);
      o.connect(g).connect(this.sfxBus);
      o.start(t);
      o.stop(t + d + 0.05);
    }
  }

  spray(dur = 1.6) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = this.noise();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.1);
    g.gain.setValueAtTime(0.18, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(this.sfxBus);
    n.start(t);
    n.stop(t + dur + 0.1);
  }

  lift(on: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (on && !this.liftNodes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 96;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.15);
      osc.connect(lp).connect(gain).connect(this.sfxBus);
      osc.start();
      this.liftNodes = { osc, gain };
    } else if (!on && this.liftNodes) {
      const { osc, gain } = this.liftNodes;
      gain.gain.setTargetAtTime(0.0001, t, 0.05);
      osc.stop(t + 0.3);
      this.liftNodes = null;
      this.clank();
    }
  }

  cash() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [1318.5, 1760].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      this.env(g, t + i * 0.09, 0.005, 0.22, 0.6);
      o.connect(g).connect(this.sfxBus);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.7);
    });
  }

  levelUp() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      this.env(g, t + i * 0.08, 0.01, 0.2, 0.5);
      o.connect(g).connect(this.sfxBus);
      o.start(t + i * 0.08);
      o.stop(t + i * 0.08 + 0.6);
    });
  }

  click() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.value = 1800;
    const g = ctx.createGain();
    this.env(g, t, 0.001, 0.06, 0.04);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.05);
  }

  error() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [0, 0.13].forEach((d) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 196;
      const g = ctx.createGain();
      this.env(g, t + d, 0.005, 0.06, 0.1);
      o.connect(g).connect(this.sfxBus);
      o.start(t + d);
      o.stop(t + d + 0.12);
    });
  }

  alert() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      this.env(g, t + i * 0.12, 0.005, 0.15, 0.25);
      o.connect(g).connect(this.sfxBus);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.3);
    });
  }
}

class EngineVoice {
  private oscs: OscillatorNode[] = [];
  private sub: OscillatorNode;
  private main: OscillatorNode;
  private detune: OscillatorNode;
  private noiseGain: GainNode;
  private bp: BiquadFilterNode;
  private lp: BiquadFilterNode;
  private out: GainNode;
  private turbo: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private lastLoad = 0;
  private boost = 0;

  constructor(private ctx: AudioContext, bus: AudioNode, noise: AudioBufferSourceNode, private bovNoise: AudioBufferSourceNode, private p: EngineProfile) {
    const t = ctx.currentTime;
    // Obertonreiche Wellenform: ungerade Zylinderzahlen klingen rauer
    const n = 16;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) imag[k] = (1 / Math.pow(k, 0.9)) * (k % 2 === 0 ? 0.6 : 1) * (p.cylinders % 2 ? 1 + 0.3 * Math.sin(k) : 1);
    const wave = ctx.createPeriodicWave(real, imag);
    this.main = ctx.createOscillator();
    this.main.setPeriodicWave(wave);
    this.detune = ctx.createOscillator();
    this.detune.setPeriodicWave(wave);
    this.sub = ctx.createOscillator();
    this.sub.type = 'triangle';
    const mainG = ctx.createGain();
    mainG.gain.value = 0.35;
    const detG = ctx.createGain();
    detG.gain.value = 0.2;
    const subG = ctx.createGain();
    subG.gain.value = 0.45 + (p.cylinders >= 8 ? 0.25 : 0);

    // Rauschen für Ansaug-/Auspuffcharakter
    this.bp = ctx.createBiquadFilter();
    this.bp.type = 'bandpass';
    this.bp.Q.value = 1.2;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.05;
    noise.connect(this.bp).connect(this.noiseGain);

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortion(8 + p.exhaustTier * 22);
    shaper.oversample = '2x';

    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 2 + p.exhaustTier * 1.5;

    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, t);
    this.out.gain.exponentialRampToValueAtTime(0.32 + p.exhaustTier * 0.1, t + 0.25);

    const mix = ctx.createGain();
    this.main.connect(mainG).connect(mix);
    this.detune.connect(detG).connect(mix);
    this.sub.connect(subG).connect(mix);
    this.noiseGain.connect(mix);
    mix.connect(shaper).connect(this.lp).connect(this.out).connect(bus);

    if (p.turbo) {
      this.turbo = ctx.createOscillator();
      this.turbo.type = 'sine';
      this.turboGain = ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turbo.connect(this.turboGain).connect(bus);
      this.turbo.start(t);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      this.bovGain = ctx.createGain();
      this.bovGain.gain.value = 0;
      bovNoise.connect(hp).connect(this.bovGain).connect(bus);
      bovNoise.start(t);
    }
    this.oscs = [this.main, this.detune, this.sub];
    for (const o of this.oscs) o.start(t);
    noise.start(t);
    this.noiseSrc = noise;
    this.set(p.idleRpm, 0);
  }
  private noiseSrc: AudioBufferSourceNode;
  private bovGain: GainNode | null = null;

  set(rpm: number, load: number) {
    const t = this.ctx.currentTime;
    const p = this.p;
    const f = (rpm / 60) * (p.cylinders / 2);
    const k = 0.03;
    this.main.frequency.setTargetAtTime(f, t, k);
    this.detune.frequency.setTargetAtTime(f * 1.012, t, k);
    this.sub.frequency.setTargetAtTime(f / 2, t, k);
    this.bp.frequency.setTargetAtTime(Math.min(8000, f * 3.5), t, k);
    this.noiseGain.gain.setTargetAtTime(0.03 + load * (0.05 + p.exhaustTier * 0.035), t, k);
    const rpmFrac = (rpm - p.idleRpm) / (p.redline - p.idleRpm);
    const cutoffBase = [700, 1100, 1700, 2600][p.exhaustTier] ?? 900;
    this.lp.frequency.setTargetAtTime(cutoffBase + rpmFrac * cutoffBase * 2.2 + load * 600, t, k);
    this.out.gain.setTargetAtTime((0.22 + p.exhaustTier * 0.08) * (0.55 + 0.45 * load + rpmFrac * 0.25), t, 0.05);
    if (this.turbo && this.turboGain) {
      const targetBoost = load > 0.5 ? Math.min(1, Math.max(0, rpmFrac * 1.4 - 0.15)) : 0;
      this.boost += (targetBoost - this.boost) * 0.15;
      this.turbo.frequency.setTargetAtTime(1800 + this.boost * 5200, t, 0.05);
      this.turboGain.gain.setTargetAtTime(this.boost * 0.035, t, 0.05);
      // Blow-off beim Gaswegnehmen unter Ladedruck
      if (this.lastLoad > 0.6 && load < 0.3 && this.boost > 0.4 && this.bovGain) {
        this.bovGain.gain.cancelScheduledValues(t);
        this.bovGain.gain.setValueAtTime(0.25 * this.boost, t);
        this.bovGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        this.boost = 0;
      }
    }
    this.lastLoad = load;
  }

  stop(immediate: boolean) {
    const t = this.ctx.currentTime;
    const d = immediate ? 0.05 : 0.6;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0.0001, t, d / 4);
    for (const o of this.oscs) o.stop(t + d);
    this.noiseSrc.stop(t + d);
    this.turbo?.stop(t + d);
    this.turboGain?.gain.setTargetAtTime(0, t, 0.05);
    if (this.p.turbo) this.bovNoise.stop(t + d);
  }
}

function makeDistortion(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export const audio = new AudioManager();
