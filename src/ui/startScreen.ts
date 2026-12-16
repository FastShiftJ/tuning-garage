import { audio } from '../audio/audio';
import { deleteSlot, importStateFromFile, lastSlot, loadSlot, saveSlot, SLOT_COUNT, slotMeta } from '../save/storage';
import { Game } from '../sim/game';
import type { GameState } from '../sim/types';
import { fmtMoney, h, icon, ICONS } from './dom';

/** Startbildschirm mit 3 Speicherplätzen. Löst mit (Slot, Zustand) auf. */
export function showStartScreen(root: HTMLElement): Promise<{ slot: number; state: GameState }> {
  return new Promise((resolve) => {
    const el = h('div.start');
    const done = (slot: number, state: GameState) => {
      audio.unlock();
      el.style.transition = 'opacity .5s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 500);
      resolve({ slot, state });
    };
    const render = () => {
      const last = lastSlot();
      const fileInput = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
      fileInput.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        try {
          const state = await importStateFromFile(f);
          const free = [1, 2, 3].find((n) => !slotMeta(n)) ?? 1;
          saveSlot(free, state);
          done(free, state);
        } catch (e) {
          alert(`Import fehlgeschlagen: ${(e as Error).message}`);
        }
      });
      el.replaceChildren(h('div.box.glass', null,
        h('div.row', null, h('div.brand', null, h('div.logo', null, icon(ICONS.wrench, 18)), h('div', null, h('small', null, 'Fast-Shift_J Studios')))),
        h('h1', null, 'Tuning ', h('span', null, 'Garage')),
        h('p.muted', { style: 'margin:6px 0 18px' }, 'Kaufen. Schrauben. Messen. Verkaufen. Mach aus der Hinterhofwerkstatt eine High-End-Tuningschmiede.'),
        ...Array.from({ length: SLOT_COUNT }, (_, i) => {
          const n = i + 1;
          const meta = slotMeta(n);
          return h('div.slot', null,
            h('div.n', null, String(n)),
            h('div', { style: 'flex:1;min-width:0' },
              h('div', { style: 'font-weight:650' }, meta ? `Tag ${meta.day} · ${fmtMoney(meta.money)}` : 'Freier Speicherplatz', last === n && meta ? h('span.tag.accent', { style: 'margin-left:6px' }, 'zuletzt') : null),
              h('div.muted.small', null, meta ? `${meta.cars} Fahrzeuge · ${meta.rep} Reputation · ${new Date(meta.savedAt).toLocaleDateString('de-DE')}` : 'Neues Spiel mit 22.000 € Startkapital')),
            meta ? h('button.btn.small.danger', { 'aria-label': `Platz ${n} löschen`, onclick: () => { if (confirm(`Speicherplatz ${n} wirklich löschen?`)) { deleteSlot(n); render(); } } }, icon(ICONS.close, 15)) : null,
            meta
              ? h('button.btn.primary', { onclick: () => { const st = loadSlot(n); if (st) done(n, st); else alert('Spielstand beschädigt.'); } }, 'Weiter')
              : h('button.btn', { onclick: () => { const st = Game.newState(); saveSlot(n, st); done(n, st); } }, 'Neues Spiel'));
        }),
        h('div.row', { style: 'margin-top:14px' },
          h('button.btn.small', { onclick: () => fileInput.click() }, icon(ICONS.upload, 15), 'Spielstand importieren'), fileInput,
          h('span.spacer'),
          h('span.muted.small', null, 'Speichert lokal im Browser')),
      ));
    };
    render();
    root.append(el);
  });
}
