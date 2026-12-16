import { BALANCE } from '../../data/balance';
import { getModel } from '../../data/cars';
import { formatLap } from '../../sim/performance';
import type { Contract } from '../../sim/types';
import type { App, PanelDef } from '../app';
import { fmtMoney, h, icon, ICONS } from '../dom';
import { checkRow } from './car';

const deliverChoice = new Map<string, string>();

export const contractsPanel: PanelDef = {
  id: 'contracts',
  title: 'Kundenaufträge',
  icon: ICONS.contracts,
  render(app: App) {
    const g = app.game;
    const active = g.activeContracts();
    const offers = g.state.contracts.filter((c) => c.status === 'offer');
    return h('div', null,
      h('h3', null, `Aktiv (${active.length}/${BALANCE.maxActiveContracts})`),
      active.length ? active.map((c) => activeCard(app, c)) : h('p.muted.small', { style: 'margin:0 4px 8px' }, 'Keine aktiven Aufträge.'),
      h('h3', null, 'Angebote'),
      offers.length ? offers.map((c) => offerCard(app, c)) : h('p.muted.small', { style: 'margin:0 4px' }, 'Morgen kommen neue Anfragen.'),
      h('p.muted.small', { style: 'margin-top:12px;text-align:center' }, `Verpasste Fristen kosten ${BALANCE.contractFailRepPenalty} Reputation. Kundenfahrzeuge belegen einen Stellplatz.`),
    );
  },
};

function reqTags(c: Contract): HTMLElement[] {
  const r = c.req;
  const out: HTMLElement[] = [];
  if (r.minPowerPS) out.push(h('span.tag.accent', null, `≥ ${r.minPowerPS} PS`));
  if (r.max0100S) out.push(h('span.tag.accent', null, `0–100 ≤ ${r.max0100S.toFixed(1).replace('.', ',')} s`));
  if (r.maxLapS) out.push(h('span.tag.accent', null, `Runde ≤ ${formatLap(r.maxLapS)}`));
  if (r.minCondition) out.push(h('span.tag', null, `${c.type === 'customer' && !r.minPowerPS && !r.max0100S && !r.maxLapS ? 'Jedes Teil' : 'Ø-Zustand'} ≥ ${Math.round(r.minCondition * 100)} %`));
  return out;
}

function offerCard(app: App, c: Contract): HTMLElement {
  const g = app.game;
  const left = c.offerExpiresDay - g.state.day;
  const model = c.customerCar ? getModel(c.customerCar.modelId) : null;
  return h('div.card', null,
    h('div.row', null, h('div.title', { style: 'flex:1' }, c.title), c.type === 'customer' ? h('span.tag.blue', null, 'Kundenfahrzeug') : h('span.tag', null, 'Fahrzeug liefern')),
    h('div.meta', null, `${c.client}${model ? ` · ${model.brand} ${model.name}` : ''} · ${c.durationDays} Tage Zeit · Angebot noch ${left <= 0 ? 'heute' : `${left} Tag${left === 1 ? '' : 'e'}`}`),
    h('p', { style: 'margin:8px 0' }, `„${c.text}“`),
    h('div.row.wrap', null, ...reqTags(c)),
    h('div.row', { style: 'margin-top:10px' },
      h('b', { style: 'font-size:17px' }, fmtMoney(c.reward)), h('span.tag.good', null, `+${c.repReward} Rep`),
      h('span.spacer'),
      h('button.btn.primary.small', { onclick: () => g.acceptContract(c.id) }, 'Annehmen')));
}

function activeCard(app: App, c: Contract): HTMLElement {
  const g = app.game;
  const daysLeft = c.deadlineDay - g.state.day;
  const card = h('div.card', { style: 'border-color:rgba(255,122,26,0.35)' },
    h('div.row', null, h('div.title', { style: 'flex:1' }, c.title), h('span.tag', { class: daysLeft <= 1 ? 'bad' : 'accent' }, daysLeft <= 0 ? 'Heute fällig' : `${daysLeft} Tag${daysLeft === 1 ? '' : 'e'} übrig`)),
    h('div.meta', null, `${c.client} · ${fmtMoney(c.reward)} · +${c.repReward} Rep`),
    h('p', { style: 'margin:8px 0' }, `„${c.text}“`));

  if (c.type === 'customer') {
    const car = c.carUid ? g.car(c.carUid) : undefined;
    if (car) {
      const checks = g.contractCheck(c, car);
      const ok = checks.every((x) => x.ok);
      card.append(
        h('div', null, ...checks.map(checkRow)),
        h('div.row', { style: 'margin-top:10px' },
          h('button.btn.small.danger', { onclick: async () => { if (await app.confirm('Auftrag abbrechen?', `Das Kundenfahrzeug geht zurück und du verlierst ${BALANCE.contractFailRepPenalty} Reputation. Bereits verbaute Teile sind verloren.`, 'Abbrechen', true)) g.abandonContract(c.id); } }, 'Abbrechen'),
          h('span.spacer'),
          h('button.btn.small', { onclick: () => { g.setActiveCar(car.uid); app.view.focusActive(); app.open('car'); } }, icon(ICONS.wrench, 15), 'Zum Fahrzeug'),
          h('button.btn.small.primary', { disabled: !ok, onclick: () => g.completeContract(c.id) }, 'Übergeben')));
    }
  } else {
    const cars = g.playerCars();
    let sel = deliverChoice.get(c.id);
    if (!sel || !cars.some((x) => x.uid === sel)) sel = cars[0]?.uid;
    const car = sel ? g.car(sel) : undefined;
    const select = h('select', { onchange: (e: Event) => { deliverChoice.set(c.id, (e.target as HTMLSelectElement).value); app.renderPanel(); } },
      ...cars.map((x) => {
        const m = getModel(x.modelId);
        const o = h('option', { value: x.uid }, `${m.brand} ${m.name} (${x.year})`);
        if (x.uid === sel) o.selected = true;
        return o;
      }));
    const checks = car ? g.contractCheck(c, car) : [];
    const ok = checks.length > 0 && checks.every((x) => x.ok);
    card.append(
      cars.length ? h('div.row', { style: 'margin-bottom:6px' }, h('span.muted.small', null, 'Fahrzeug:'), select) : h('p.muted.small', null, 'Du besitzt kein passendes Fahrzeug – kaufe eines im Markt und baue es auf.'),
      h('div', null, ...checks.map(checkRow)),
      h('div.row', { style: 'margin-top:10px' },
        h('button.btn.small.danger', { onclick: async () => { if (await app.confirm('Auftrag abbrechen?', `Du verlierst ${BALANCE.contractFailRepPenalty} Reputation.`, 'Abbrechen', true)) g.abandonContract(c.id); } }, 'Abbrechen'),
        h('span.spacer'),
        h('button.btn.small.primary', { disabled: !ok, onclick: async () => { if (car && (await app.confirm('Fahrzeug liefern?', `Das Fahrzeug geht für ${fmtMoney(c.reward)} an ${c.client}.`, 'Liefern'))) g.completeContract(c.id, car.uid); } }, 'Liefern')));
  }
  return card;
}
