import { audio } from '../../audio/audio';
import { BALANCE } from '../../data/balance';
import { getModel } from '../../data/cars';
import { TRACK } from '../../data/track';
import { perf } from '../../sim/cache';
import { formatLap, getTrack, type AccelResult, type LapResult } from '../../sim/performance';
import type { App, PanelDef } from '../app';
import { fmtH } from '../app';
import { LineChart, SERIES, TrackMap } from '../charts';
import { fmtMoney, fmtNum, h, icon, ICONS } from '../dom';
import { statTile } from './car';

let mode: 'accel' | 'lap' = 'accel';
let speed = 4;
let raf = 0;
const lastAccel = new Map<string, AccelResult>();
const lastLap = new Map<string, LapResult>();

export const trackPanel: PanelDef = {
  id: 'track',
  title: 'Teststrecke',
  icon: ICONS.track,
  render(app: App) {
    const g = app.game;
    const car = g.activeCar;
    if (!car) return h('div.locked', null, icon(ICONS.car, 42), h('p', null, 'Wähle zuerst ein Fahrzeug.'));
    const m = getModel(car.modelId);
    const fee = g.hasUpgrade('trackPass') ? 0 : BALANCE.trackRentalFee;
    const hours = BALANCE.trackHours * g.hourMult * (mode === 'accel' ? 0.5 : 1);
    const s = perf.stats(car);
    const prof = { cylinders: s.cylinders, exhaustTier: car.parts.exhaust.tier, turbo: s.aspiration === 'turbo', idleRpm: s.idleRpm, redline: s.redline };

    const seg = h('div.seg', null,
      h('button', { class: mode === 'accel' ? 'on' : '', onclick: () => { mode = 'accel'; app.renderPanel(); } }, 'Beschleunigung'),
      h('button', { class: mode === 'lap' ? 'on' : '', onclick: () => { mode = 'lap'; app.renderPanel(); } }, `Runde ${TRACK.name}`));

    const speedEl = h('div.v', null, '0');
    const rpmEl = h('div.v', null, '0');
    const gearEl = h('div.v', null, 'N');
    const rpmBar = h('i', { style: 'width:0%' });
    const gauges = h('div.gauges', { style: 'margin:10px 0' },
      h('div.stat.gauge', null, speedEl, h('div.k', null, 'km/h')),
      h('div.stat.gauge', null, rpmEl, h('div.k', null, 'U/min'), h('div.rpmbar', null, rpmBar)),
      h('div.stat.gauge', null, gearEl, h('div.k', null, 'Gang')));
    const setGauge = (v: number, rpm: number, gear: number) => {
      speedEl.textContent = fmtNum(v);
      rpmEl.textContent = fmtNum(Math.round(rpm / 50) * 50);
      gearEl.textContent = String(gear);
      rpmBar.style.width = `${Math.min(100, (rpm / s.redline) * 100)}%`;
    };

    const results = h('div.grid3');
    const skipBtn = h('button.btn.small', { style: 'display:none' }, 'Überspringen');
    let skip = false;
    skipBtn.onclick = () => (skip = true);
    const startBtn = h('button.btn.primary', { 'data-tut': 'track-start' }, icon(ICONS.play, 16), 'Test starten', h('span.cost', null, `${fee ? fmtMoney(fee) + ' · ' : ''}${fmtH(hours)} h`));

    const begin = () => {
      app.busy = true;
      startBtn.setAttribute('disabled', '');
      skipBtn.style.display = '';
      skip = false;
      audio.unlock();
      audio.engineStart(prof);
    };
    const end = () => {
      audio.engineStop();
      app.busy = false;
      startBtn.removeAttribute('disabled');
      skipBtn.style.display = 'none';
      app.renderPanel();
    };

    if (mode === 'accel') {
      const chart = new LineChart({ title: 'Geschwindigkeit (km/h) über Zeit (s)', height: 200, xFmt: (v) => fmtNum(v, v < 10 && v % 1 ? 1 : 0), yFmt: (v) => fmtNum(v), tooltipX: (v) => `${v.toFixed(2).replace('.', ',')} s`, yMin: 0, xMin: 0, refLines: [{ y: 100, label: '100 km/h' }] });
      const showResult = (r: AccelResult) => {
        const end = r.t0200 ?? r.t400m;
        chart.setSeries([{ name: 'Geschwindigkeit', color: SERIES.current, data: r.samples.filter((x) => x.t <= end + 0.5).map((x) => [x.t, x.v * 3.6]) }]);
        results.replaceChildren(
          statTile('0–100 km/h', r.t0100.toFixed(2).replace('.', ','), 's', car.best0100 ? `Bestwert ${car.best0100.toFixed(2).replace('.', ',')} s` : undefined),
          statTile('0–200 km/h', r.t0200 ? r.t0200.toFixed(2).replace('.', ',') : '–', r.t0200 ? 's' : ''),
          statTile('Viertelmeile', r.t400m.toFixed(2).replace('.', ','), 's', `${fmtNum(r.v400m)} km/h`),
          statTile('Vmax', fmtNum(r.topSpeedKmh), 'km/h', 'berechnet'),
          statTile('Bremsweg', fmtNum(r.brake1000, 1), 'm', '100–0 km/h'),
          statTile('Leistungsgewicht', fmtNum(s.massKg / s.powerPS, 2), 'kg/PS'));
      };
      const prev = lastAccel.get(car.uid);
      if (prev) showResult(prev);
      else chart.setSeries([]);
      startBtn.onclick = () => {
        app.busy = true;
        const res = g.trackTest(car.uid, 'accel');
        if (!res.accel) { app.busy = false; return; }
        const r = res.accel;
        lastAccel.set(car.uid, r);
        begin();
        const endT = Math.min(r.samples[r.samples.length - 1].t, (r.t0200 ?? r.t400m) + 0.5);
        const data = r.samples.filter((x) => x.t <= endT).map((x) => [x.t, x.v * 3.6] as [number, number]);
        chart.setSeries([{ name: 'Geschwindigkeit', color: SERIES.current, data }]);
        const t0 = performance.now();
        const step = () => {
          const t = skip ? endT : ((performance.now() - t0) / 1000) - 0.8;
          if (t < 0) {
            audio.engineSet(s.idleRpm + 1500 * Math.min(1, (t + 0.8) / 0.5), 0.6);
            setGauge(0, s.idleRpm, 1);
            chart.setProgress(0);
            raf = requestAnimationFrame(step);
            return;
          }
          const i = Math.min(r.samples.length - 1, Math.floor(t / 0.05));
          const smp = r.samples[i];
          audio.engineSet(smp.rpm, t >= endT ? 0 : 1);
          setGauge(smp.v * 3.6, smp.rpm, smp.gear);
          chart.setProgress(t);
          if (t >= endT) {
            showResult(r);
            app.toast(`0–100 km/h in ${r.t0100.toFixed(2).replace('.', ',')} s`, 'success');
            setTimeout(end, 600);
            return;
          }
          raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      };
      return h('div', null, seg, header(m.brand + ' ' + m.name, 'Stehender Start, Launch-Control, Schaltpunkte automatisch.', startBtn, skipBtn), gauges, results, h('div', { style: 'height:10px' }), chart.el);
    }

    // Rundenzeit
    const tr = getTrack();
    const map = new TrackMap(tr.x, tr.y, 210);
    const trace = new LineChart({ title: 'Geschwindigkeit (km/h) über Strecke (m)', height: 170, xFmt: (v) => fmtNum(v), yFmt: (v) => fmtNum(v), tooltipX: (v) => `${fmtNum(v)} m`, yMin: 0, xMin: 0, xMax: tr.length });
    const lapClock = h('div', { style: 'font-size:34px;font-weight:760;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;text-align:center' }, '0:00.00');
    const showLap = (r: LapResult) => {
      trace.setSeries([{ name: 'Geschwindigkeit', color: SERIES.current, data: Array.from(r.v, (v, i) => [i * tr.ds, v * 3.6] as [number, number]).filter((_, i) => i % 3 === 0) }]);
      lapClock.textContent = formatLap(r.time);
      results.replaceChildren(
        statTile('Rundenzeit', formatLap(r.time), '', car.bestLap ? `Bestzeit ${formatLap(car.bestLap)}` : undefined),
        statTile('Sektor 1 / 2 / 3', r.sectors.map((x) => x.toFixed(1).replace('.', ',')).join(' / '), 's'),
        statTile('Ø Tempo', fmtNum(r.avgKmh), 'km/h'),
        statTile('Vmax', fmtNum(r.vMaxKmh), 'km/h'),
        statTile('Langsamste Kurve', fmtNum(r.vMinKmh), 'km/h'),
        statTile('Grip µ', s.grip.toFixed(2).replace('.', ','), ''));
    };
    const prevLap = lastLap.get(car.uid);
    if (prevLap) showLap(prevLap);
    else trace.setSeries([]);
    const speedSeg = h('div.seg', null, ...[1, 4, 10].map((k) => h('button', { class: speed === k ? 'on' : '', onclick: (e: Event) => { speed = k; (e.currentTarget as HTMLElement).parentElement!.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, `${k}×`)));

    startBtn.onclick = () => {
      app.busy = true;
      const res = g.trackTest(car.uid, 'lap');
      if (!res.lap) { app.busy = false; return; }
      const r = res.lap;
      lastLap.set(car.uid, r);
      begin();
      const data = Array.from(r.v, (v, i) => [i * tr.ds, v * 3.6] as [number, number]).filter((_, i) => i % 3 === 0);
      trace.setSeries([{ name: 'Geschwindigkeit', color: SERIES.current, data }]);
      map.reset();
      let simT = 0;
      let last = performance.now();
      let idx = 0;
      const step = (now: number) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        simT = skip ? r.time : simT + dt * speed;
        while (idx < r.t.length - 1 && r.t[idx + 1] <= simT) idx++;
        const v = r.v[idx] * 3.6;
        const accel = idx < r.v.length - 1 ? r.v[idx + 1] - r.v[idx] : 0;
        audio.engineSet(r.rpm[idx], accel > 0.0005 ? 1 : accel < -0.01 ? 0 : 0.5);
        setGauge(v, r.rpm[idx], r.gear[idx]);
        map.setPos(idx);
        trace.setProgress(idx * tr.ds);
        lapClock.textContent = formatLap(Math.min(simT, r.time));
        if (simT >= r.time) {
          showLap(r);
          app.toast(`Rundenzeit: ${formatLap(r.time)}`, 'success');
          setTimeout(end, 700);
          return;
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    return h('div', null, seg,
      header(m.brand + ' ' + m.name, `${TRACK.name} · ${fmtNum(tr.length)} m · fliegende Runde`, startBtn, skipBtn),
      h('div.row', { style: 'margin-top:8px' }, h('span.muted.small', null, 'Wiedergabe'), speedSeg, h('span.spacer'), lapClock),
      map.el, gauges, results, h('div', { style: 'height:10px' }), trace.el);
  },
  leave(app: App) {
    cancelAnimationFrame(raf);
    audio.engineStop(true);
    app.busy = false;
  },
};

function header(title: string, sub: string, ...btns: HTMLElement[]) {
  return h('div.row.wrap', { style: 'margin-top:12px' }, h('div', { style: 'flex:1 1 180px;min-width:0' }, h('div.title', null, title), h('div.muted.small', null, sub)), ...btns);
}
