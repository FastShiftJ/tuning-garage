import { UPGRADES } from '../../data/upgrades';
import type { App, PanelDef } from '../app';
import { fmtMoney, h, icon, ICONS } from '../dom';

export const upgradesPanel: PanelDef = {
  id: 'upgrades',
  title: 'Werkstatt-Ausbau',
  icon: ICONS.upgrades,
  render(app: App) {
    const g = app.game;
    return h('div', null,
      h('div.grid3', { style: 'margin-bottom:10px' },
        h('div.stat', null, h('div.k', null, 'Arbeitszeit/Tag'), h('div.v', null, `${g.hoursPerDay}`, h('small', null, 'h'))),
        h('div.stat', null, h('div.k', null, 'Stellplätze'), h('div.v', null, `${g.capacity}`)),
        h('div.stat', null, h('div.k', null, 'Fixkosten/Tag'), h('div.v', null, fmtMoney(g.upkeep)))),
      ...UPGRADES.map((u) => {
        const lvl = g.state.upgrades[u.id];
        const max = u.levels.length;
        const next = u.levels[lvl];
        const lockedByRep = next && g.level < next.repLevel;
        return h('div.card', null,
          h('div.row', null,
            h('div.pic', { style: 'width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:rgba(255,122,26,0.12);color:var(--accent)' }, icon(u.icon, 22)),
            h('div', { style: 'flex:1;min-width:0' },
              h('div.title', null, u.name),
              h('div.meta', null, u.description)),
            h('div.row', { style: 'gap:4px' }, ...u.levels.map((_, i) => h('span', { style: `width:9px;height:9px;border-radius:50%;background:${i < lvl ? 'var(--accent)' : 'rgba(255,255,255,0.15)'}` })))),
          next
            ? h('div.row', { style: 'margin-top:10px' },
                h('div', { style: 'flex:1' }, h('div', { style: 'font-weight:600' }, max > 1 ? `Stufe ${lvl + 1}: ${next.effect}` : next.effect), h('div.muted.small', null, `+${fmtMoney(next.upkeep)} Fixkosten/Tag${lockedByRep ? ` · ab Level ${next.repLevel}` : ''}`)),
                h('button.btn.small', { class: lockedByRep ? '' : 'primary', disabled: lockedByRep || g.state.money < next.price, onclick: () => g.buyUpgrade(u.id) }, lockedByRep ? `Level ${next.repLevel}` : fmtMoney(next.price)))
            : h('div.row', { style: 'margin-top:10px' }, h('span.tag.good', null, 'Voll ausgebaut'), h('span.muted.small', null, u.levels[max - 1].effect)));
      }));
  },
};
