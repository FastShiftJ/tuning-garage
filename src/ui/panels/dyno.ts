import { audio } from '../../audio/audio';
import { getModel } from '../../data/cars';
import { perf } from '../../sim/cache';
import { makeDrive } from '../../sim/performance';
import type { DynoResult, OwnedCar } from '../../sim/types';
import type { App, PanelDef } from '../app';
import { fmtH } from '../app';
import { legend, LineChart, SERIES, type Series } from '../charts';
import { fmtNum, h, icon, ICONS } from '../dom';
import { statTile } from './car';

let showTable = false;
let raf = 0;

function engineProfile(car: OwnedCar) {
  const s = perf.stats(car);
  return { cylinders: s.cylinders, exhaustTier: car.parts.exhaust.tier, turbo: s.aspiration === 'turbo', idleRpm: s.idleRpm, redline: s.redline };
}

export const dynoPanel: PanelDef = {
  id: 'dyno',
  title: 'Leistungsprüfstand',
  icon: ICONS.dyno,
  render(app: App) {
    const g = app.game;
    const car = g.activeCar;
    if (!g.hasUpgrade('dyno')) {
      return h('div.locked', null, icon(ICONS.dyno, 42), h('p', null, 'Du hast noch keinen Leistungsprüfstand.'), h('p.muted.small', null, 'Baue ihn in der Werkstatt aus, um Leistungs- und Drehmomentkurven zu messen.'), h('button.btn.primary', { onclick: () => app.open('upgrades') }, 'Zum Ausbau'));
    }
    if (!car) return h('div.locked', null, icon(ICONS.car, 42), h('p', null, 'Wähle zuerst ein Fahrzeug.'));
    if (car.parts.engine.condition < 0.12) return h('div.locked', null, icon(ICONS.warn, 42), h('p', null, 'Der Motor ist defekt – erst reparieren.'));

    const m = getModel(car.modelId);
    const cur = car.lastDyno;
    const base = car.baselineDyno && cur && car.baselineDyno !== cur && (car.baselineDyno.peakPS !== cur.peakPS || car.baselineDyno.day !== cur.day) ? car.baselineDyno : undefined;

    const tiles = h('div.grid3');
    const power = new LineChart({ title: 'Leistung (PS)', height: 190, xFmt: (v) => fmtNum(v), yFmt: (v) => fmtNum(v), tooltipX: (v) => `${fmtNum(Math.round(v / 50) * 50)} U/min`, yMin: 0 });
    const torque = new LineChart({ title: 'Drehmoment (Nm)', height: 170, xFmt: (v) => fmtNum(v), yFmt: (v) => fmtNum(v), tooltipX: (v) => `${fmtNum(Math.round(v / 50) * 50)} U/min`, yMin: 0 });
    power.onHover = (x) => torque.setHover(x);
    torque.onHover = (x) => power.setHover(x);

    const setData = (d: DynoResult | undefined, before: DynoResult | undefined, progressRpm = Infinity) => {
      const ps: Series[] = [];
      const nm: Series[] = [];
      if (before) {
        ps.push({ name: 'Erste Messung', color: SERIES.before, dashed: true, data: before.rpm.map((r, i) => [r, before.powerPS[i]]), peakLabel: (_x, y) => `${Math.round(y)} PS` });
        nm.push({ name: 'Erste Messung', color: SERIES.before, dashed: true, data: before.rpm.map((r, i) => [r, before.torqueNm[i]]), peakLabel: (_x, y) => `${Math.round(y)} Nm` });
      }
      if (d) {
        ps.push({ name: 'Aktuell', color: SERIES.current, data: d.rpm.map((r, i) => [r, d.powerPS[i]]), peakLabel: (x, y) => `${Math.round(y)} PS @ ${fmtNum(x)}` });
        nm.push({ name: 'Aktuell', color: SERIES.current, data: d.rpm.map((r, i) => [r, d.torqueNm[i]]), peakLabel: (x, y) => `${Math.round(y)} Nm @ ${fmtNum(x)}` });
      }
      power.setSeries(ps);
      torque.setSeries(nm);
      power.setProgress(progressRpm);
      torque.setProgress(progressRpm);
      const dPS = d && before ? d.peakPS - before.peakPS : 0;
      const dNm = d && before ? d.peakNm - before.peakNm : 0;
      tiles.replaceChildren(
        statTile('Spitzenleistung', d ? fmtNum(d.peakPS) : '–', 'PS', d ? `@ ${fmtNum(d.peakPSRpm)} U/min` : undefined),
        statTile('Max. Drehmoment', d ? fmtNum(d.peakNm) : '–', 'Nm', d ? `@ ${fmtNum(d.peakNmRpm)} U/min` : undefined),
        statTile('vs. erste Messung', before && d ? `${dPS >= 0 ? '+' : '−'}${fmtNum(Math.abs(dPS))}` : '–', before ? 'PS' : '', before && d ? `${dNm >= 0 ? '+' : '−'}${fmtNum(Math.abs(dNm))} Nm` : 'Noch kein Vergleich', dPS >= 0 ? 'up' : 'down'),
      );
    };
    setData(cur, base);

    const gauges = h('div.gauges', { style: 'display:none;margin-bottom:8px' });
    const rpmEl = h('div.v', null, '0');
    const psEl = h('div.v', null, '0');
    const nmEl = h('div.v', null, '0');
    const rpmBar = h('i', { style: 'width:0%' });
    gauges.append(
      h('div.stat.gauge', null, rpmEl, h('div.k', null, 'U/min'), h('div.rpmbar', null, rpmBar)),
      h('div.stat.gauge', null, psEl, h('div.k', null, 'PS')),
      h('div.stat.gauge', null, nmEl, h('div.k', null, 'Nm')),
    );

    const table = h('div', { style: `display:${showTable ? 'block' : 'none'}` });
    const fillTable = (d?: DynoResult) => {
      if (!d) return table.replaceChildren(h('p.muted.small', null, 'Noch keine Messung.'));
      const rows = d.rpm.map((r, i) => ({ r, p: d.powerPS[i], t: d.torqueNm[i] })).filter((x) => x.r % 500 === 0);
      table.replaceChildren(h('table.data', null,
        h('thead', null, h('tr', null, h('th', null, 'U/min'), h('th', null, 'PS'), h('th', null, 'Nm'), base ? h('th', null, 'PS (erste)') : null)),
        h('tbody', null, ...rows.map((x) => {
          const bi = base ? base.rpm.indexOf(x.r) : -1;
          return h('tr', null, h('td', null, fmtNum(x.r)), h('td', null, fmtNum(x.p)), h('td', null, fmtNum(x.t)), base ? h('td', null, bi >= 0 ? fmtNum(base.powerPS[bi]) : '–') : null);
        }))));
    };
    fillTable(cur);

    const startBtn = h('button.btn.primary', {
      onclick: () => {
        app.busy = true; // verhindert Neuaufbau des Panels durch das change-Event
        const res = g.dyno(car.uid);
        if (!res.dyno) {
          app.busy = false;
          return;
        }
        runAnimation(app, car, res.dyno, car.baselineDyno !== res.dyno ? car.baselineDyno : undefined);
      },
    }, icon(ICONS.play, 16), 'Messung starten', h('span.cost', null, `${fmtH(0.5 * g.hourMult)} h`));

    const runAnimation = (app: App, car: OwnedCar, d: DynoResult, before?: DynoResult) => {
      app.busy = true;
      startBtn.setAttribute('disabled', '');
      gauges.style.display = 'grid';
      app.view.enterDyno();
      audio.unlock();
      const prof = engineProfile(car);
      audio.engineStart(prof);
      const drive = makeDrive(perf.stats(car));
      const ratio = drive.ratios[Math.max(0, drive.ratios.length - 3)];
      const start = d.rpm[0], end = d.rpm[d.rpm.length - 1];
      const t0 = performance.now();
      const T_IDLE = 1.4, T_SWEEP = 5.2, T_OFF = 1.6;
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        let rpm: number, load: number, progress = -1;
        if (t < T_IDLE) {
          rpm = prof.idleRpm + (start - prof.idleRpm) * Math.min(1, t / T_IDLE) * 0.6 + Math.sin(t * 14) * 25;
          load = 0.15;
        } else if (t < T_IDLE + T_SWEEP) {
          const k = (t - T_IDLE) / T_SWEEP;
          rpm = start + (end - start) * Math.pow(k, 0.92);
          load = 1;
          progress = rpm;
        } else if (t < T_IDLE + T_SWEEP + T_OFF) {
          const k = (t - T_IDLE - T_SWEEP) / T_OFF;
          rpm = end - (end - prof.idleRpm) * (1 - Math.pow(1 - k, 2));
          load = 0;
          progress = end;
        } else {
          finish();
          return;
        }
        audio.engineSet(rpm, load);
        app.view.setDynoSpin(((rpm / ratio) * 2 * Math.PI) / 60);
        if (progress > 0) {
          setData(d, before, progress);
          const i = Math.min(d.rpm.length - 1, Math.max(0, Math.round((Math.min(progress, end) - start) / 100)));
          psEl.textContent = fmtNum(load > 0 ? d.powerPS[i] : 0);
          nmEl.textContent = fmtNum(load > 0 ? d.torqueNm[i] : 0);
        }
        rpmEl.textContent = fmtNum(rpm);
        rpmBar.style.width = `${Math.min(100, (rpm / prof.redline) * 100)}%`;
        raf = requestAnimationFrame(step);
      };
      const finish = () => {
        audio.engineStop();
        app.view.setDynoSpin(0);
        app.busy = false;
        setData(d, before);
        fillTable(d);
        startBtn.removeAttribute('disabled');
        app.toast(`Prüfstand: ${fmtNum(d.peakPS)} PS / ${fmtNum(d.peakNm)} Nm`, 'success');
        audio.cash();
      };
      raf = requestAnimationFrame(step);
    };

    return h('div', null,
      h('div.row.wrap', { style: 'margin-bottom:8px' }, h('div', { style: 'flex:1 1 200px' }, h('div.title', null, `${m.brand} ${m.name}`), h('div.muted.small', null, `${m.drivetrain === 'AWD' ? 'Allrad' : m.drivetrain === 'FWD' ? 'Front' : 'Heck'}-Rollen · Radleistung hochgerechnet auf Motorleistung`)), h('span.spacer'), startBtn),
      gauges,
      tiles,
      h('div', { style: 'margin-top:12px' }, base ? legend([{ name: 'Aktuell', color: SERIES.current }, { name: 'Erste Messung', color: SERIES.before, dashed: true }]) : null),
      power.el,
      h('div', { style: 'height:8px' }),
      torque.el,
      h('div.row', { style: 'margin-top:12px' }, h('span.muted.small', null, 'Tippe/fahre über die Kurve für Werte.'), h('span.spacer'),
        h('button.btn.small', { onclick: () => { showTable = !showTable; table.style.display = showTable ? 'block' : 'none'; } }, icon(ICONS.table, 15), 'Tabelle')),
      table,
    );
  },
  leave(app: App) {
    cancelAnimationFrame(raf);
    audio.engineStop(true);
    app.busy = false;
    app.view.exitDyno();
  },
  enter(app: App) {
    if (app.game.hasUpgrade('dyno') && app.game.activeCar) app.view.enterDyno();
  },
};
