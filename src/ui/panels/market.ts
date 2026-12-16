import { getModel, SEGMENT_NAMES } from '../../data/cars';
import { PART_CATEGORIES } from '../../data/parts';
import { TIER_NAMES } from '../../data/balance';
import { carValue } from '../../sim/economy';
import { avgCondition } from '../../sim/vehicle';
import type { Listing } from '../../sim/types';
import type { App, PanelDef } from '../app';
import { bar, condClass, fmtMoney, fmtNum, h, icon, ICONS, pct } from '../dom';

let sortMode: 'price' | 'cond' | 'new' = 'new';

export const marketPanel: PanelDef = {
  id: 'market',
  title: 'Gebrauchtwagenmarkt',
  icon: ICONS.market,
  render(app: App) {
    const g = app.game;
    const list = [...g.state.market];
    if (sortMode === 'price') list.sort((a, b) => a.price - b.price);
    if (sortMode === 'cond') list.sort((a, b) => avgCondition(b.car, true) - avgCondition(a.car, true));
    const full = g.state.cars.length >= g.capacity;
    const seg = h('div.seg', null, ...(['new', 'price', 'cond'] as const).map((m) => h('button', { class: sortMode === m ? 'on' : '', onclick: () => { sortMode = m; app.renderPanel(); } }, m === 'new' ? 'Neueste' : m === 'price' ? 'Preis' : 'Zustand')));
    return h('div', null,
      h('div.row', { style: 'margin-bottom:10px' }, seg, h('span.spacer'), h('span.muted.small', null, `${list.length} Angebote`)),
      full ? h('div.card', { style: 'border-color:rgba(255,159,10,0.4)' }, h('div.row', null, icon(ICONS.warn, 18), h('span', null, 'Alle Stellplätze belegt. Verkaufe ein Auto oder baue Stellplätze aus.'))) : null,
      ...list.map((l) => listingCard(app, l, full)),
      h('p.muted.small', { style: 'text-align:center;margin-top:12px' }, 'Neue Angebote erscheinen jeden Tag. Verkäufer: Händler verstecken seltener Schäden, Auktionen sind günstig, aber riskant.'),
    );
  },
};

function listingCard(app: App, l: Listing, full: boolean): HTMLElement {
  const g = app.game;
  const m = getModel(l.car.modelId);
  const shownAvg = avgCondition(l.car, true);
  const est = carValue(l.car, true);
  const daysLeft = l.expiresDay - g.state.day;
  const fee = g.inspectionFee(l.price);
  const tuned = PART_CATEGORIES.filter((c) => l.car.parts[c.id].tier > 0);
  const sellerTag = l.sellerType === 'dealer' ? h('span.tag.blue', null, 'Händler') : l.sellerType === 'auction' ? h('span.tag.bad', null, 'Auktion') : h('span.tag', null, 'Privat');
  const rows = PART_CATEGORIES.filter((c) => c.id !== 'weight').map((c) => {
    const p = l.car.parts[c.id];
    const shown = Math.min(1, p.condition + p.hidden);
    const uncertain = c.hiddenPossible && !l.inspected;
    return h('div.row', { style: 'font-size:12px;gap:6px' },
      h('span.muted', { style: 'width:74px;flex-shrink:0' }, c.short),
      bar(shown, condClass(shown), false),
      h('span.num', { style: 'width:44px;text-align:right' }, uncertain ? `≈${Math.round(shown * 100)}` : pct(shown)));
  });
  return h('div.card', null,
    h('div.row', null,
      h('div', { style: 'flex:1;min-width:0' },
        h('div.title', null, `${m.brand} ${m.name}`),
        h('div.meta', null, `${SEGMENT_NAMES[m.segment]} · ${l.car.year} · ${fmtNum(l.car.mileageKm)} km · ${m.engine.basePowerPS} PS`)),
      h('div', { style: 'text-align:right' }, h('div', { style: 'font-size:19px;font-weight:720' }, fmtMoney(l.price)), h('div.meta', null, `Wert ≈ ${fmtMoney(est)}`))),
    h('div.row.wrap', { style: 'margin:8px 0' }, sellerTag, h('span.tag', null, l.seller), h('span.tag', { class: daysLeft <= 1 ? 'bad' : '' }, daysLeft <= 0 ? 'Letzter Tag' : `noch ${daysLeft} Tage`),
      l.inspected ? h('span.tag.good', null, 'Begutachtet') : h('span.tag', null, 'Ungeprüft'),
      ...tuned.map((c) => h('span.tag.accent', null, `${c.short}: ${TIER_NAMES[l.car.parts[c.id].tier]}`))),
    h('div.meta', { style: 'margin-bottom:8px' }, `„${l.note}“`),
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:4px 14px' }, ...rows),
    h('div.row', { style: 'margin-top:10px' },
      h('span.muted.small', null, `Ø Zustand ${l.inspected ? '' : '≈ '}${pct(shownAvg)}`),
      h('span.spacer'),
      !l.inspected ? h('button.btn.small', { title: 'Deckt versteckte Schäden auf', onclick: () => g.inspectListing(l.id) }, icon(ICONS.search, 16), 'Gutachten', h('span.cost', null, fmtMoney(fee))) : null,
      h('button.btn.small.primary', { 'data-tut': 'buy', disabled: full || g.state.money < l.price, onclick: () => g.buyListing(l.id) }, 'Kaufen')),
  );
}
