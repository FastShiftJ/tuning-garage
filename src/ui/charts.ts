import { h } from './dom';

/** Validierte Serienfarben (dunkle Oberfläche): Slot 1 Aktuell = Orange, Slot 2 Vorher = Blau */
export const SERIES = { current: '#F06A10', before: '#338CED' };
const INK = { primary: '#f2f2f4', secondary: '#9c9ca3', grid: 'rgba(255,255,255,0.07)', axis: 'rgba(255,255,255,0.18)', surface: '#15161a' };

export interface Series {
  name: string;
  color: string;
  data: [number, number][];
  dashed?: boolean;
  /** Direkt-Label am Maximum */
  peakLabel?: (x: number, y: number) => string;
}

export interface LineChartOptions {
  title?: string;
  height?: number;
  xFmt: (v: number) => string;
  yFmt: (v: number) => string;
  xTicks?: number;
  yMin?: number;
  xMin?: number;
  xMax?: number;
  refLines?: { y?: number; x?: number; label: string }[];
  tooltipX?: (x: number) => string;
  xMinStep?: number;
}

/** Canvas-Liniendiagramm mit Fadenkreuz, Tooltip, Direkt-Labels und animiertem Zeichnen. */
export class LineChart {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private tip: HTMLElement;
  private series: Series[] = [];
  private hoverX: number | null = null;
  private progress = Infinity;
  private ro: ResizeObserver;
  private pad = { l: 46, r: 14, t: 14, b: 26 };
  onHover?: (x: number | null) => void;

  constructor(private opts: LineChartOptions) {
    this.canvas = h('canvas.chart-canvas');
    this.tip = h('div.chart-tip');
    this.el = h('div.chart', { style: `height:${opts.height ?? 180}px` }, opts.title ? h('div.chart-title', null, opts.title) : null, this.canvas, this.tip);
    const move = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      const x = this.invX(e.clientX - r.left);
      this.setHover(x);
      this.onHover?.(x);
    };
    this.canvas.addEventListener('pointermove', move);
    this.canvas.addEventListener('pointerdown', move);
    this.canvas.addEventListener('pointerleave', () => {
      this.setHover(null);
      this.onHover?.(null);
    });
    this.ro = new ResizeObserver(() => {
      if (!this.el.isConnected) return this.ro.disconnect();
      this.draw();
    });
    this.ro.observe(this.el);
  }

  setSeries(s: Series[]) {
    this.series = s;
    this.draw();
  }
  setProgress(x: number) {
    this.progress = x;
    this.draw();
  }
  setHover(x: number | null) {
    this.hoverX = x;
    this.draw();
  }
  destroy() {
    this.ro.disconnect();
  }

  private bounds() {
    let x0 = this.opts.xMin ?? Infinity, x1 = this.opts.xMax ?? -Infinity, y1 = -Infinity;
    let y0 = this.opts.yMin ?? Infinity;
    for (const s of this.series) for (const [x, y] of s.data) {
      if (this.opts.xMin === undefined) x0 = Math.min(x0, x);
      if (this.opts.xMax === undefined) x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if (this.opts.yMin === undefined) y0 = Math.min(y0, y);
    }
    if (!isFinite(x0)) { x0 = 0; x1 = 1; }
    if (!isFinite(y1)) { y0 = 0; y1 = 1; }
    for (const r of this.opts.refLines ?? []) if (r.y !== undefined) y1 = Math.max(y1, r.y);
    if (y1 - y0 < 1e-6) {
      const pad = Math.max(1, Math.abs(y1) * 0.1);
      y0 -= pad;
      y1 += pad;
    }
    if (x1 - x0 < 1e-6) x1 = x0 + 1;
    const step = niceStep((y1 - y0) / 4);
    y1 = Math.ceil((y1 * 1.05) / step) * step;
    y0 = Math.floor(y0 / step) * step;
    return { x0, x1, y0, y1, step };
  }
  private w() { return this.canvas.clientWidth; }
  private invX(px: number) {
    const b = this.bounds();
    return b.x0 + ((px - this.pad.l) / (this.w() - this.pad.l - this.pad.r)) * (b.x1 - b.x0);
  }

  draw() {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const { l, r, t, b } = this.pad;
    const pw = W - l - r, ph = H - t - b;
    const B = this.bounds();
    const sx = (x: number) => l + ((x - B.x0) / (B.x1 - B.x0)) * pw;
    const sy = (y: number) => t + ph - ((y - B.y0) / (B.y1 - B.y0)) * ph;

    // Raster (zurückhaltend)
    g.font = '11px -apple-system, "SF Pro Text", Inter, system-ui, sans-serif';
    g.fillStyle = INK.secondary;
    g.strokeStyle = INK.grid;
    g.lineWidth = 1;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let y = B.y0; y <= B.y1 + 1e-6; y += B.step) {
      const py = Math.round(sy(y)) + 0.5;
      g.beginPath();
      g.moveTo(l, py);
      g.lineTo(W - r, py);
      g.stroke();
      g.fillText(this.opts.yFmt(y), l - 8, py);
    }
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const xt = this.opts.xTicks ?? 5;
    const xs = Math.max(this.opts.xMinStep ?? 0, niceStep((B.x1 - B.x0) / xt));
    for (let x = Math.ceil(B.x0 / xs) * xs; x <= B.x1 + 1e-6; x += xs) g.fillText(this.opts.xFmt(x), sx(x), H - b + 8);
    g.strokeStyle = INK.axis;
    g.beginPath();
    g.moveTo(l, t + ph + 0.5);
    g.lineTo(W - r, t + ph + 0.5);
    g.stroke();

    // Referenzlinien
    for (const ref of this.opts.refLines ?? []) {
      g.setLineDash([4, 4]);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      if (ref.y !== undefined) {
        g.moveTo(l, sy(ref.y));
        g.lineTo(W - r, sy(ref.y));
      }
      if (ref.x !== undefined) {
        g.moveTo(sx(ref.x), t);
        g.lineTo(sx(ref.x), t + ph);
      }
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = INK.secondary;
      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      if (ref.y !== undefined) g.fillText(ref.label, l + 4, sy(ref.y) - 3);
      else if (ref.x !== undefined) g.fillText(ref.label, sx(ref.x) + 4, t + 12);
    }

    // Serien
    for (const s of this.series) {
      const pts = s.data.filter(([x]) => x <= this.progress);
      if (pts.length < 2) continue;
      g.save();
      g.beginPath();
      g.rect(l, t - 2, pw, ph + 4);
      g.clip();
      // dezente Fläche nur für die aktuelle Serie
      if (!s.dashed) {
        const grad = g.createLinearGradient(0, t, 0, t + ph);
        grad.addColorStop(0, hexA(s.color, 0.22));
        grad.addColorStop(1, hexA(s.color, 0));
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(sx(pts[0][0]), sy(B.y0));
        for (const [x, y] of pts) g.lineTo(sx(x), sy(y));
        g.lineTo(sx(pts[pts.length - 1][0]), sy(B.y0));
        g.closePath();
        g.fill();
      }
      g.strokeStyle = s.color;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.setLineDash(s.dashed ? [6, 5] : []);
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))));
      g.stroke();
      g.setLineDash([]);
      g.restore();
      // Direkt-Label am Maximum (nur wenn vollständig gezeichnet)
      if (s.peakLabel && pts.length === s.data.length) {
        let best = pts[0];
        for (const p of pts) if (p[1] > best[1]) best = p;
        const px = sx(best[0]), py = sy(best[1]);
        g.fillStyle = INK.surface;
        g.beginPath();
        g.arc(px, py, 5.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = s.color;
        g.beginPath();
        g.arc(px, py, 4, 0, Math.PI * 2);
        g.fill();
        g.font = '600 11px -apple-system, "SF Pro Text", Inter, system-ui, sans-serif';
        g.fillStyle = INK.primary;
        const label = s.peakLabel(best[0], best[1]);
        const tw = g.measureText(label).width;
        const lx = Math.min(W - r - tw / 2 - 2, Math.max(l + tw / 2 + 2, px));
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        const ly = s.dashed ? py + 18 : py - 8;
        g.fillText(label, lx, Math.max(t + 12, ly));
      }
    }

    // Fadenkreuz + Tooltip
    if (this.hoverX !== null && this.hoverX >= B.x0 && this.hoverX <= B.x1 && this.series.length) {
      const px = sx(this.hoverX);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.moveTo(px + 0.5, t);
      g.lineTo(px + 0.5, t + ph);
      g.stroke();
      const rows: string[] = [];
      for (const s of this.series) {
        const y = interp(s.data, this.hoverX);
        if (y === null) continue;
        g.fillStyle = INK.surface;
        g.beginPath();
        g.arc(px, sy(y), 5.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = s.color;
        g.beginPath();
        g.arc(px, sy(y), 4, 0, Math.PI * 2);
        g.fill();
        rows.push(`<div><i style="background:${s.color}"></i>${s.name}<b>${this.opts.yFmt(y)}</b></div>`);
      }
      this.tip.innerHTML = `<div class="tip-x">${(this.opts.tooltipX ?? this.opts.xFmt)(this.hoverX)}</div>${rows.join('')}`;
      this.tip.style.display = rows.length ? 'block' : 'none';
      const tipW = this.tip.offsetWidth;
      this.tip.style.left = `${px + 12 + tipW > W ? px - tipW - 12 : px + 12}px`;
      this.tip.style.top = `${t + 4}px`;
    } else this.tip.style.display = 'none';
  }
}

function interp(data: [number, number][], x: number): number | null {
  if (!data.length || x < data[0][0] || x > data[data.length - 1][0]) return null;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] >= x) {
      const [x0, y0] = data[i - 1], [x1, y1] = data[i];
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-9, x1 - x0);
    }
  }
  return data[data.length - 1][1];
}

function niceStep(raw: number): number {
  if (raw <= 0 || !isFinite(raw)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Legende (für ≥ 2 Serien) */
export function legend(items: { name: string; color: string; dashed?: boolean }[]): HTMLElement {
  return h('div.legend', null, ...items.map((i) => h('span', null, h('i', { class: i.dashed ? 'dashed' : '', style: `--c:${i.color}` }), i.name)));
}

/** Streckenkarte mit animiertem Fahrzeugpunkt */
export class TrackMap {
  readonly el: HTMLCanvasElement;
  private pos = -1;
  private trail: number[] = [];
  constructor(private x: Float32Array, private y: Float32Array, height = 220) {
    this.el = h('canvas.track-canvas', { style: `height:${height}px` });
    const ro = new ResizeObserver(() => (this.el.isConnected ? this.draw() : ro.disconnect()));
    ro.observe(this.el);
  }
  setPos(i: number) {
    this.pos = i;
    this.trail.push(i);
    if (this.trail.length > 40) this.trail.shift();
    this.draw();
  }
  reset() {
    this.pos = -1;
    this.trail = [];
    this.draw();
  }
  draw() {
    const c = this.el;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this.x.length; i++) {
      minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
      minY = Math.min(minY, this.y[i]); maxY = Math.max(maxY, this.y[i]);
    }
    const s = Math.min((W - 30) / (maxX - minX), (H - 30) / (maxY - minY));
    const ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2;
    const px = (i: number) => ox + (this.x[i] - minX) * s;
    const py = (i: number) => H - (oy + (this.y[i] - minY) * s);
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = '#2b2d33';
    g.lineWidth = 12;
    g.beginPath();
    for (let i = 0; i < this.x.length; i++) (i ? g.lineTo(px(i), py(i)) : g.moveTo(px(i), py(i)));
    g.closePath();
    g.stroke();
    g.strokeStyle = '#4a4d55';
    g.lineWidth = 1.5;
    g.setLineDash([6, 8]);
    g.stroke();
    g.setLineDash([]);
    // Start/Ziel
    g.fillStyle = '#f2f2f4';
    g.fillRect(px(0) - 1.5, py(0) - 9, 3, 18);
    g.font = '600 11px -apple-system, Inter, system-ui, sans-serif';
    g.fillStyle = INK.secondary;
    g.fillText('Start / Ziel', px(0) + 8, py(0) + 20);
    if (this.pos >= 0) {
      for (let k = 0; k < this.trail.length; k++) {
        const i = this.trail[k];
        g.fillStyle = hexA(SERIES.current, (k / this.trail.length) * 0.5);
        g.beginPath();
        g.arc(px(i), py(i), 3, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = INK.surface;
      g.beginPath();
      g.arc(px(this.pos), py(this.pos), 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = SERIES.current;
      g.beginPath();
      g.arc(px(this.pos), py(this.pos), 6, 0, Math.PI * 2);
      g.fill();
    }
  }
}
