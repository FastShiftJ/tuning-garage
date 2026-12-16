import { getModel } from '../../data/cars';
import { CATEGORY_BY_ID, PAINT_FINISHES, PAINT_PRESETS } from '../../data/parts';
import { paintPrice, partPrice } from '../../sim/economy';
import type { Finish, Tier } from '../../sim/types';
import type { App, PanelDef } from '../app';
import { fmtH } from '../app';
import { fmtMoney, h, icon, ICONS } from '../dom';

interface Draft {
  uid: string;
  color: string;
  finish: Finish;
  tier: Tier;
  stripe: string | null;
}
let draft: Draft | null = null;

export const paintPanel: PanelDef = {
  id: 'paint',
  title: 'Lack-Editor',
  icon: ICONS.paint,
  render(app: App) {
    const g = app.game;
    const car = g.activeCar;
    if (!g.hasUpgrade('paintBooth')) {
      return h('div.locked', null, icon(ICONS.paint, 42), h('p', null, 'Lackieren und Folieren erfordert eine Lackierkabine.'), h('button.btn.primary', { onclick: () => app.open('upgrades') }, 'Zum Ausbau'));
    }
    if (!car) return h('div.locked', null, icon(ICONS.car, 42), h('p', null, 'Wähle zuerst ein Fahrzeug.'));
    if (!draft || draft.uid !== car.uid) draft = { uid: car.uid, color: car.paint.color, finish: car.paint.finish, tier: Math.max(1, car.parts.paint.tier) as Tier, stripe: car.paint.stripe };
    const d = draft;
    const m = getModel(car.modelId);
    const preview = () => app.view.previewPaint({ color: d.color, finish: d.finish, wrap: d.tier === 1, stripe: d.stripe });
    preview();

    const stripeCost = d.stripe ? Math.round(partPrice(car.modelId, 'paint', 1) * 0.25) : 0;
    const cost = paintPrice(car.modelId, d.tier, d.finish, g.discount) + stripeCost;
    const hours = g.installHours('paint', d.tier);
    const rerender = () => app.renderPanel();

    const colorInput = h('input', { type: 'color', value: d.color, oninput: (e: Event) => { d.color = (e.target as HTMLInputElement).value; preview(); }, onchange: rerender });
    return h('div', null,
      h('div.muted.small', { style: 'margin-bottom:8px' }, `${m.brand} ${m.name} – Vorschau live am Fahrzeug. Lackzustand aktuell ${Math.round(car.parts.paint.condition * 100)} %.`),
      h('h3', null, 'Farbe'),
      h('div.swatches', null, ...PAINT_PRESETS.map((c) => h('button.swatch', { class: d.color.toLowerCase() === c ? 'on' : '', style: `background:${c}`, 'aria-label': c, onclick: () => { d.color = c; rerender(); } }))),
      h('div.row', { style: 'margin-top:10px' }, h('span.muted.small', null, 'Eigene Farbe'), colorInput, h('span.num.small', null, d.color.toUpperCase())),
      h('h3', null, 'Oberfläche'),
      h('div.seg', null, ...PAINT_FINISHES.map((f) => h('button', { class: d.finish === f.id ? 'on' : '', onclick: () => { d.finish = f.id; rerender(); } }, f.name))),
      h('h3', null, 'Ausführung'),
      h('div', { style: 'display:grid;gap:6px' }, ...([1, 2, 3, 0] as Tier[]).map((t) => {
        const def = CATEGORY_BY_ID.paint.tiers[t];
        return h('button.tier-opt', { class: d.tier === t ? 'cur' : '', style: d.tier === t ? 'border-color:var(--accent)' : '', onclick: () => { d.tier = t; rerender(); } },
          h('div', null, h('b', null, def.name)),
          h('div.num', { style: 'text-align:right' }, fmtMoney(paintPrice(car.modelId, t, d.finish, g.discount))),
          h('div.desc', null, `${def.description} Wertsteigerung ${Math.round(((def.valueMult ?? 1) - 1) * 100)} %.`));
      })),
      h('h3', null, 'Rennstreifen'),
      h('div.row', null,
        h('button.switch', { class: d.stripe ? 'on' : '', 'aria-label': 'Rennstreifen', onclick: () => { d.stripe = d.stripe ? null : '#ffffff'; rerender(); } }),
        h('span', null, d.stripe ? 'Mittelstreifen' : 'Ohne'),
        d.stripe ? h('input', { type: 'color', value: d.stripe, oninput: (e: Event) => { d.stripe = (e.target as HTMLInputElement).value; preview(); }, onchange: rerender }) : null,
        h('span.spacer'),
        d.stripe ? h('span.muted.small', null, `+${fmtMoney(stripeCost)}`) : null),
      h('div.card', { style: 'margin-top:16px' },
        h('div.row', null,
          h('div', { style: 'flex:1' }, h('div.title', null, fmtMoney(cost)), h('div.muted.small', null, `${fmtH(hours)} h Arbeitszeit · Lack danach 100 %`)),
          h('button.btn', { onclick: () => { draft = null; app.view.endPreview(); rerender(); } }, 'Zurücksetzen'),
          h('button.btn.primary', { onclick: () => { const r = g.paintCar(car.uid, d.color, d.finish, d.tier, d.tier === 1, d.stripe); if (r.ok) { draft = null; app.view.endPreview(); app.view.bounce(); } } }, icon(ICONS.paint, 16), 'Lackieren'))),
    );
  },
  leave(app: App) {
    draft = null;
    app.view.endPreview();
  },
};
