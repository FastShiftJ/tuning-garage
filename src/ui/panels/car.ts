import { TIER_COLORS, TIER_NAMES } from '../../data/balance';
import { getModel, SEGMENT_NAMES } from '../../data/cars';
import { CATEGORY_BY_ID, PART_CATEGORIES } from '../../data/parts';
import { perf } from '../../sim/cache';
import { peakTorque } from '../../sim/dyno';
import { carValue, partPrice, repairCost } from '../../sim/economy';
import { formatLap } from '../../sim/performance';
import type { Category, OwnedCar, Tier } from '../../sim/types';
import type { App, PanelDef } from '../app';
import { fmtH } from '../app';
import { bar, condClass, fmtMoney, fmtNum, h, icon, ICONS, pct } from '../dom';

let expanded: Category | null = null;

export const carPanel: PanelDef = {
  id: 'car',
  title: 'Fahrzeug & Werkstatt',
  icon: ICONS.car,
  render(app: App) {
    const g = app.game;
    const car = g.activeCar;
    if (!car) {
      return h('div.locked', null, icon(ICONS.car, 42), h('p', null, 'Kein Fahrzeug ausgewählt.'), h('button.btn.primary', { onclick: () => app.open('market') }, 'Zum Markt'));
    }
    const m = getModel(car.modelId);
    const s = perf.stats(car);
    const tq = peakTorque(s);
    const value = carValue(car);
    const contract = car.contractId ? g.state.contracts.find((c) => c.id === car.contractId) : null;
    const rep = g.repairAllCost(car);
    const todayRep = g.repairAllCost(car, g.hoursLeft);

    const header = h('div.card', null,
      h('div.row', null,
        h('div', { style: 'flex:1;min-width:0' },
          h('div.title', null, `${m.brand} ${m.name}`),
          h('div.meta', null, `${SEGMENT_NAMES[m.segment]} · ${car.year} · ${fmtNum(car.mileageKm)} km · ${m.engine.layout} ${m.engine.displacementL.toFixed(1)} l ${s.aspiration === 'turbo' ? 'Turbo' : 'Sauger'} · ${m.drivetrain}`)),
        car.owner === 'customer' ? h('span.tag.blue', null, 'Kundenfahrzeug') : car.diagnosed ? h('span.tag.good', null, 'Diagnostiziert') : h('span.tag.bad', null, 'Nicht diagnostiziert')),
      h('div.grid3', { style: 'margin-top:10px' },
        statTile('Leistung', `${car.diagnosed ? '' : '≈ '}${Math.round(s.powerPS)}`, 'PS', car.lastDyno ? `Prüfstand: ${Math.round(car.lastDyno.peakPS)} PS` : undefined),
        statTile('Drehmoment', `${Math.round(tq.nm)}`, 'Nm', `@ ${fmtNum(tq.rpm)} U/min`),
        statTile('Gewicht', fmtNum(s.massKg), 'kg', `${Math.round(s.powerToWeight)} PS/t`),
        statTile('0–100 km/h', car.best0100 ? car.best0100.toFixed(2).replace('.', ',') : '–', car.best0100 ? 's' : '', car.best0100 ? 'gemessen' : 'Teststrecke'),
        statTile('Rundenzeit', car.bestLap ? formatLap(car.bestLap) : '–', '', car.bestLap ? 'Bestzeit' : 'Teststrecke'),
        statTile('Ø Zustand', pct(car.diagnosed ? s.avgCondition : avgShown(car)), '', car.diagnosed ? 'tatsächlich' : 'geschätzt')),
    );

    const actions = h('div.row.wrap', { style: 'margin:4px 0 6px' },
      !car.diagnosed ? h('button.btn.primary', { 'data-tut': 'diagnose', onclick: () => g.diagnose(car.uid) }, icon(ICONS.search, 17), 'Diagnose', h('span.cost', null, `${fmtH(g.diagnosisHours())} h`)) : null,
      h('button.btn', { 'data-tut': 'repair', disabled: !rep.total, title: rep.total > todayRep.cats.length ? `Heute passen ${todayRep.cats.length} von ${rep.total} Reparaturen in die Arbeitszeit` : undefined, onclick: () => g.repairAll(car.uid) }, icon(ICONS.wrench, 17), rep.total > todayRep.cats.length ? `Reparieren (${todayRep.cats.length}/${rep.total})` : 'Alles reparieren', todayRep.cats.length ? h('span.cost', null, `${fmtMoney(todayRep.cost)} · ${fmtH(todayRep.hours)} h`) : null),
      h('button.btn', { onclick: () => app.view.setLift(!app.view.liftUp) }, icon(ICONS.lift, 17), app.view.liftUp ? 'Absenken' : 'Anheben'),
    );

    const parts = PART_CATEGORIES.map((c) => partRow(app, car, c.id));

    let footer: HTMLElement;
    if (contract) {
      const checks = g.contractCheck(contract, car);
      const ok = checks.every((x) => x.ok);
      footer = h('div.card', null,
        h('div.title', null, `Auftrag: ${contract.title}`),
        h('div.meta', null, `${contract.client} · Frist Tag ${contract.deadlineDay} · ${fmtMoney(contract.reward)} · +${contract.repReward} Rep`),
        h('div', { style: 'margin-top:8px' }, ...checks.map(checkRow)),
        h('div.row', { style: 'margin-top:10px' }, h('span.spacer'), h('button.btn.primary', { disabled: !ok, onclick: () => g.completeContract(contract.id) }, 'Fahrzeug übergeben')));
    } else {
      const offer = g.saleOffer(car);
      const profit = offer - car.purchasePrice - car.invested;
      footer = h('div.card', null,
        h('div.row', null, h('div.title', null, 'Verkaufen'), h('span.spacer'), h('span.muted.small', null, `Marktwert ${fmtMoney(value)}`)),
        h('div.grid3', { style: 'margin-top:8px' },
          statTile('Kauf', fmtMoney(car.purchasePrice), ''),
          statTile('Investiert', fmtMoney(car.invested), ''),
          statTile('Händlerangebot', fmtMoney(offer), '', `${profit >= 0 ? '+' : '−'}${fmtMoney(Math.abs(profit))}`, profit >= 0 ? 'up' : 'down')),
        h('div.row', { style: 'margin-top:10px' },
          h('span.muted.small', null, car.diagnosed ? 'Käufer prüfen den echten Zustand.' : 'Tipp: Erst diagnostizieren – Käufer sehen den echten Zustand.'),
          h('span.spacer'),
          h('button.btn.primary', {
            'data-tut': 'sell',
            onclick: async () => {
              if (await app.confirm('Fahrzeug verkaufen?', `${m.brand} ${m.name} für ${fmtMoney(offer)} an den Händler verkaufen? ${profit >= 0 ? 'Gewinn' : 'Verlust'}: ${fmtMoney(Math.abs(profit))}.`, 'Verkaufen')) g.sellCar(car.uid);
            },
          }, icon(ICONS.sell, 17), 'Verkaufen')));
    }

    return h('div', null, header, actions, h('h3', null, 'Bauteile'), ...parts, footer);
  },
};

function avgShown(car: OwnedCar) {
  let s = 0, w = 0;
  for (const c of PART_CATEGORIES) {
    const p = car.parts[c.id];
    s += Math.min(1, p.condition + p.hidden) * c.conditionWeight;
    w += c.conditionWeight;
  }
  return s / w;
}

export function statTile(k: string, v: string, unit: string, sub?: string, subCls = 'muted'): HTMLElement {
  return h('div.stat', null, h('div.k', null, k), h('div.v', null, v, unit ? h('small', null, unit) : null), sub ? h('div.d', { class: subCls }, sub) : null);
}

export function checkRow(c: { label: string; target: string; actual: string; ok: boolean }): HTMLElement {
  return h('div.check', { class: c.ok ? 'ok' : 'no' }, icon(c.ok ? ICONS.check : ICONS.cross, 16), h('span', null, `${c.label} ${c.target}`), h('b', null, c.actual));
}

function partRow(app: App, car: OwnedCar, cat: Category): HTMLElement {
  const g = app.game;
  const def = CATEGORY_BY_ID[cat];
  const p = car.parts[cat];
  const uncertain = def.hiddenPossible && !car.diagnosed;
  const shown = Math.min(1, p.condition + p.hidden);
  const isOpen = expanded === cat;
  const canRepair = p.condition < 0.995 && cat !== 'paint';
  const rc = canRepair ? repairCost(car, cat, g.discount) : 0;
  const rh = canRepair ? g.repairHours(car, cat) : 0;

  const row = h('div.part', { 'data-cat': cat },
    h('div.pic', null, icon(def.icon, 19)),
    h('div', { style: 'min-width:0' },
      h('div.name', null, def.name, h('span.tier', { style: `color:${TIER_COLORS[p.tier]};font-size:11.5px` }, TIER_NAMES[p.tier])),
      h('div.cond', null, bar(shown, condClass(shown), false), h('b', null, uncertain ? `≈${Math.round(shown * 100)}` : pct(p.condition)), uncertain ? h('span.tag', { title: 'Versteckte Schäden möglich – Diagnose durchführen' }, '?') : null)),
    h('div.acts', null,
      canRepair ? h('button.btn.small', { title: `Reparieren: ${fmtMoney(rc)}, ${fmtH(rh)} h`, onclick: () => g.repairPart(car.uid, cat) }, icon(ICONS.wrench, 15), h('span.cost', null, fmtMoney(rc))) : null,
      cat === 'paint'
        ? h('button.btn.small', { onclick: () => app.open('paint') }, icon(ICONS.paint, 15), 'Lack')
        : h('button.btn.small', { 'data-tut': 'parts', class: isOpen ? 'primary' : '', onclick: () => { expanded = isOpen ? null : cat; app.renderPanel(); } }, isOpen ? 'Schließen' : 'Teile')),
  );
  if (isOpen) row.append(tierOptions(app, car, cat));
  return row;
}

function tierOptions(app: App, car: OwnedCar, cat: Category): HTMLElement {
  const g = app.game;
  const def = CATEGORY_BY_ID[cat];
  const cur = car.parts[cat];
  const base = perf.stats(car);
  const baseAccel = perf.accel(car).t0100;
  const baseLap = perf.lap(car).time;
  return h('div.tiers', null, ...def.tiers.map((t, i) => {
    const tier = i as Tier;
    const test: OwnedCar = { ...car, parts: { ...car.parts, [cat]: { tier, condition: 1, hidden: 0 } } };
    const s = perf.stats(test);
    const dPS = s.powerPS - base.powerPS;
    const dKg = s.massKg - base.massKg;
    const dGrip = s.grip - base.grip;
    const dAcc = perf.accel(test).t0100 - baseAccel;
    const dLap = perf.lap(test).time - baseLap;
    const price = partPrice(car.modelId, cat, tier, g.discount);
    const hours = g.installHours(cat, tier);
    const isCur = cur.tier === tier;
    const eff: HTMLElement[] = [];
    const chip = (txt: string, good: boolean) => eff.push(h('span', { class: `d ${good ? 'up' : 'down'}` }, txt));
    if (Math.abs(dPS) >= 0.5) chip(`${dPS > 0 ? '+' : '−'}${Math.abs(Math.round(dPS))} PS`, dPS > 0);
    if (Math.abs(dKg) >= 0.5) chip(`${dKg > 0 ? '+' : '−'}${Math.abs(Math.round(dKg))} kg`, dKg < 0);
    if (Math.abs(dGrip) >= 0.005) chip(`Grip ${dGrip > 0 ? '+' : '−'}${Math.abs(dGrip * 100).toFixed(0)} %`, dGrip > 0);
    if (Math.abs(dAcc) >= 0.01) chip(`0–100 ${dAcc > 0 ? '+' : '−'}${Math.abs(dAcc).toFixed(2)} s`, dAcc < 0);
    if (Math.abs(dLap) >= 0.01) chip(`Runde ${dLap > 0 ? '+' : '−'}${Math.abs(dLap).toFixed(2)} s`, dLap < 0);
    if (!eff.length) eff.push(h('span.muted', null, isCur ? 'aktuell verbaut' : 'keine Leistungsänderung'));
    return h('button.tier-opt', {
      class: isCur ? 'cur' : '',
      onclick: () => {
        if (isCur && cur.condition >= 0.995) return;
        g.installPart(car.uid, cat, tier);
      },
    },
      h('div', null, h('b', { style: `color:${TIER_COLORS[i]}` }, TIER_NAMES[i]), ' · ', t.name),
      h('div.num', { style: 'text-align:right;font-weight:650' }, fmtMoney(price), h('div.muted.small', null, `${fmtH(hours)} h`)),
      h('div.desc', null, isCur ? `${t.description} (verbaut, ${pct(cur.condition)})` : t.description),
      h('div.eff', null, ...eff));
  }));
}
