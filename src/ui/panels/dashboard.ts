import { BALANCE } from '../../data/balance';
import { CARS } from '../../data/cars';
import { getModel } from '../../data/cars';
import { UPGRADES } from '../../data/upgrades';
import type { App, PanelDef } from '../app';
import { fmtH } from '../app';
import { LineChart, SERIES } from '../charts';
import { fmtMoney, h, icon, ICONS } from '../dom';

export const dashboardPanel: PanelDef = {
  id: 'dashboard',
  title: 'Übersicht',
  icon: ICONS.home,
  wide: true,
  render(app: App) {
    const g = app.game;
    const s = g.state;
    const lp = g.levelProgress();

    // Finanzen
    const chart = new LineChart({
      height: 120,
      xFmt: (v) => `T${Math.round(v)}`,
      yFmt: (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : `${Math.round(v)}`),
      tooltipX: (v) => `Tag ${Math.round(v)}`,
      xTicks: 4,
      xMinStep: 1,
    });
    const hist = s.history.slice(-30);
    chart.setSeries([{ name: 'Kontostand', color: SERIES.current, data: hist.map((p) => [p.day, p.money]) }]);
    const chartEl = hist.length > 1 ? chart.el : h('p.muted.small', { style: 'margin-top:28px' }, 'Der Verlauf erscheint ab Tag 2.');
    const first = hist[0]?.money ?? s.money;
    const delta = s.money - first;

    // Freischaltungen beim nächsten Level
    const nextLvl = g.level + 1;
    const unlocks = [
      ...CARS.filter((c) => c.repLevelRequired === nextLvl).map((c) => `${c.brand} ${c.name}`),
      ...UPGRADES.flatMap((u) => u.levels.map((l, i) => ({ u, l, i }))).filter((x) => x.l.repLevel === nextLvl).map((x) => `${x.u.name}${x.u.levels.length > 1 ? ` ${x.i + 1}` : ''}`),
    ];

    const active = g.activeContracts();
    const contractsTile = h('div.tile.c2.r2', null, h('div.k', null, icon(ICONS.contracts, 15), 'Aktive Aufträge'),
      active.length
        ? h('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:10px' }, ...active.map((c) => {
            const car = c.type === 'customer' && c.carUid ? g.car(c.carUid) : null;
            const checks = car ? g.contractCheck(c, car) : [];
            const done = checks.length > 0 && checks.every((x) => x.ok);
            const daysLeft = c.deadlineDay - s.day;
            return h('div.card', { style: 'margin:0;padding:10px 12px;cursor:pointer', onclick: () => app.open('contracts') },
              h('div.row', null, h('b', null, c.title), h('span.spacer'), h('span.tag', { class: daysLeft <= 1 ? 'bad' : 'accent' }, daysLeft <= 0 ? 'Heute fällig' : `${daysLeft} Tag${daysLeft === 1 ? '' : 'e'}`)),
              h('div.meta', null, `${c.client} · ${fmtMoney(c.reward)} · +${c.repReward} Rep`),
              car ? h('div.row', { style: 'margin-top:6px' }, h('span.tag', { class: done ? 'good' : '' }, done ? 'Bereit zur Übergabe' : `${checks.filter((x) => x.ok).length}/${checks.length} erfüllt`)) : null);
          }))
        : h('div', { style: 'margin-top:14px' }, h('p.muted', null, 'Keine aktiven Aufträge.'), h('button.btn.small', { onclick: () => app.open('contracts') }, 'Aufträge ansehen')),
    );

    const carsTile = h('div.tile.c2', null, h('div.k', null, icon(ICONS.car, 15), 'Werkstatt'),
      h('div.row', { style: 'margin-top:6px;align-items:baseline' }, h('span.big', null, `${s.cars.length}`), h('span.muted', null, `/ ${g.capacity} Stellplätze`)),
      h('div.row.wrap', { style: 'margin-top:6px' }, ...s.cars.slice(0, 6).map((c) => {
        const m = getModel(c.modelId);
        return h('span.tag', { class: c.owner === 'customer' ? 'blue' : '' }, `${m.name}${c.owner === 'customer' ? ' (Kunde)' : ''}`);
      })),
    );

    return h('div', null,
      h('div.bento', null,
        h('div.tile.c2.accent', null,
          h('div.k', null, icon(ICONS.coin, 15), 'Kontostand'),
          h('div.big', null, fmtMoney(s.money)),
          h('div.small', { class: `d ${delta >= 0 ? 'up' : 'down'}` }, `${delta >= 0 ? '+' : '−'}${fmtMoney(Math.abs(delta))} seit Tag ${hist[0]?.day ?? s.day}`),
          chartEl),
        h('div.tile.c2', null,
          h('div.k', null, icon(ICONS.star, 15), 'Reputation'),
          h('div.row', { style: 'align-items:baseline;margin-top:4px' }, h('span.big', null, `Lvl ${g.level}`), h('span.muted', null, g.levelName)),
          h('div.progress', null, h('i', { style: `width:${lp.frac * 100}%` })),
          h('div.small.muted', { style: 'margin-top:6px' }, lp.next ? `${s.rep} / ${lp.next} Punkte` : `${s.rep} Punkte – Maximallevel`),
          unlocks.length ? h('div.small', { style: 'margin-top:6px' }, h('span.muted', null, 'Nächstes Level: '), unlocks.join(', ')) : null),
        h('div.tile', null,
          h('div.k', null, icon(ICONS.clock, 15), 'Tag'),
          h('div.big', null, `${s.day}`),
          h('div.small.muted', null, `${fmtH(g.hoursLeft)} von ${g.hoursPerDay} h frei`),
          h('div.progress', null, h('i', { style: `width:${(g.hoursLeft / g.hoursPerDay) * 100}%` }))),
        h('div.tile', null,
          h('div.k', null, icon(ICONS.sell, 15), 'Fixkosten'),
          h('div.big', { style: 'font-size:24px' }, fmtMoney(g.upkeep)),
          h('div.small.muted', null, 'pro Tag (Miete + Ausbau)'),
          h('button.btn.small.primary', { style: 'margin-top:8px', onclick: () => app.endDay() }, 'Tag beenden')),
        contractsTile,
        carsTile,
        h('div.tile.c2', null,
          h('div.k', null, icon(ICONS.dyno, 15), 'Statistik'),
          h('div.grid3', { style: 'margin-top:8px' },
            stat('Gekauft', String(s.stats.carsBought)),
            stat('Verkauft', String(s.stats.carsSold)),
            stat('Aufträge', String(s.stats.contractsDone)),
            stat('Teile', String(s.stats.partsInstalled)),
            stat('Gewinn', fmtMoney(s.stats.profit)),
            stat('Rep', String(s.rep)))),
        h('div.tile.c4', null,
          h('div.k', null, icon(ICONS.table, 15), 'Letzte Buchungen'),
          s.log.length
            ? h('div.log', null, ...s.log.slice(0, 7).map((l) => h('div', null, h('span', null, `T${l.day}`), h('span', null, l.text), h('span', { class: l.amount >= 0 ? 'plus' : 'minus' }, `${l.amount >= 0 ? '+' : '−'}${fmtMoney(Math.abs(l.amount))}`))))
            : h('p.muted.small', null, 'Noch keine Buchungen.')),
      ),
      s.day <= 2 && s.stats.carsSold === 0 ? h('div.card', { style: 'margin-top:12px' },
        h('div.title', null, 'So startest du'),
        h('ol.small', { style: 'margin:8px 0 0;padding-left:18px;line-height:1.7' },
          h('li', null, 'Dein erstes Projekt steht schon auf der Hebebühne – öffne ', h('b', null, 'Fahrzeug'), ' und starte die ', h('b', null, 'Diagnose'), '.'),
          h('li', null, 'Repariere die schlechten Bauteile, dann verkaufe mit Gewinn – oder nimm einen Kundenauftrag an.'),
          h('li', null, 'Im ', h('b', null, 'Markt'), ' findest du neue Projekte. Ein Gutachten deckt versteckte Schäden auf.'),
          h('li', null, 'Ein ', h('b', null, 'Prüfstand'), ' (Ausbau) zeigt Leistungskurven, die Teststrecke Rundenzeiten.'),
          h('li', null, `Jeder Tag hat ${BALANCE.hoursPerLift} Arbeitsstunden. „Tag beenden“ zahlt die Fixkosten und bringt neue Angebote.`))) : null,
    );
  },
};

function stat(k: string, v: string) {
  return h('div.stat', null, h('div.k', null, k), h('div.v', { style: 'font-size:16px' }, v));
}
