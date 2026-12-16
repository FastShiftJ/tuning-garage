type Attrs = Record<string, string | number | boolean | EventListener | undefined | null>;
type Child = Node | string | number | null | undefined | false | Child[];

/** Minimaler Hyperscript-Helfer: h('div.card', { onclick }, ...children) */
export function h<K extends keyof HTMLElementTagNameMap>(sel: K | `${K}.${string}` | `${K}#${string}`, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [tagPart, ...classes] = sel.split('.');
  const [tag, id] = tagPart.split('#');
  const el = document.createElement(tag) as HTMLElementTagNameMap[K];
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.className += (el.className ? ' ' : '') + String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'html') el.innerHTML = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function icon(path: string, size = 20, cls = 'ic'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.8');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(p);
  return svg;
}

export const ICONS = {
  home: 'M3 11l9-7l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  help: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M9.6 9.3a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2.9-1.2 1.7v.4 M12 16.8v.2',
  market: 'M3 6h18l-2 9H6z M6 15l-1 4h14 M9 21a1 1 0 1 0 0-2a1 1 0 0 0 0 2z M17 21a1 1 0 1 0 0-2a1 1 0 0 0 0 2z',
  car: 'M4 15l1.5-5A2 2 0 0 1 7.4 8.6h9.2a2 2 0 0 1 1.9 1.4L20 15v3h-2 M4 15v3h2 M4 15h16 M7.5 18a1.5 1.5 0 1 0 0 .1 M16.5 18a1.5 1.5 0 1 0 0 .1',
  dyno: 'M4 18h16 M4 14l4-4l3 2l5-6l4 3',
  track: 'M5 21V4 M5 4h12l-3 4l3 4H5',
  contracts: 'M7 3h10v18H7z M10 7h4 M10 11h4 M10 15h2',
  upgrades: 'M12 3l3 6l6 1l-4.5 4l1 6L12 17l-5.5 3l1-6L3 10l6-1z',
  paint: 'M4 20l4-1l10-10l-3-3L5 16z M14 7l3 3',
  photo: 'M4 7h3l2-3h6l2 3h3v12H4z M12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z',
  system: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M19 12l2-1l-1-3l-2 .5l-1.5-1.5l.5-2l-3-1l-1 2h-2l-1-2l-3 1l.5 2L6 8.5L4 8l-1 3l2 1v2l-2 1l1 3l2-.5l1.5 1.5l-.5 2l3 1l1-2h2l1 2l3-1l-.5-2l1.5-1.5l2 .5l1-3l-2-1z',
  lift: 'M5 4v16 M19 4v16 M5 12h14 M9 9l3-3l3 3',
  focus: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 12h.01',
  close: 'M6 6l12 12 M18 6L6 18',
  minimize: 'M5 12h14',
  check: 'M5 12l5 5l9-10',
  cross: 'M7 7l10 10 M17 7L7 17',
  warn: 'M12 3l10 18H2z M12 10v4 M12 17v.01',
  info: 'M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20z M12 11v6 M12 7v.01',
  sun: 'M12 17a5 5 0 1 0 0-10a5 5 0 0 0 0 10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  wrench: 'M14 6a4 4 0 0 0-5 5l-6 6l3 3l6-6a4 4 0 0 0 5-5l-3 3l-3-3z',
  search: 'M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14z M21 21l-5-5',
  coin: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M9 9.5c0-1 1.3-2 3-2s3 .8 3 2s-1.3 1.7-3 2.2s-3 1-3 2.3s1.3 2 3 2s3-1 3-2 M12 6v1.5 M12 16.5V18',
  star: 'M12 3l2.7 5.6l6.1.9l-4.4 4.3l1 6.1L12 17l-5.4 2.9l1-6.1L3.2 9.5l6.1-.9z',
  clock: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M12 7v5l3 2',
  play: 'M7 5l12 7l-12 7z',
  download: 'M12 4v12 M7 11l5 5l5-5 M5 20h14',
  upload: 'M12 20V8 M7 13l5-5l5 5 M5 4h14',
  camera: 'M4 7h3l2-3h6l2 3h3v12H4z M12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z',
  sell: 'M3 12l9-9h8v8l-9 9z M16 8h.01',
  table: 'M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14',
  next: 'M9 6l6 6l-6 6',
  moonDay: 'M17 18a5 5 0 0 0-10 0 M12 2v7 M4.2 10.2l1.4 1.4 M1 18h2 M21 18h2 M18.4 11.6l1.4-1.4 M23 22H1 M8 6l4-4l4 4',
};

export function fmtNum(v: number, digits = 0): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
}

export function fmtMoney(v: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
}

export function pct(v: number): string {
  return `${Math.round(v * 100)} %`;
}

/** Zustandsfarbe (Status-Skala, immer mit Zahl kombiniert) */
export function condClass(c: number): string {
  if (c >= 0.75) return 'good';
  if (c >= 0.5) return 'ok';
  if (c >= 0.25) return 'warn';
  return 'bad';
}

export function bar(value: number, cls = condClass(value), unknown = false): HTMLElement {
  return h('div.bar', { class: unknown ? 'unknown' : cls, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(value * 100) }, h('i', { style: `width:${Math.max(2, value * 100)}%` }));
}

export function animateNumber(el: HTMLElement, from: number, to: number, fmt: (v: number) => string, dur = 700) {
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / dur);
    const k = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(from + (to - from) * k);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
