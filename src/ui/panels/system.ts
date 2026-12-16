import { detectQuality, type Quality } from '../../scene/stage';
import { deleteSlot, exportState, importStateFromFile, saveSlot, SLOT_COUNT, slotMeta } from '../../save/storage';
import type { App, PanelDef } from '../app';
import { fmtMoney, h, icon, ICONS } from '../dom';

export const systemPanel: PanelDef = {
  id: 'system',
  title: 'Spielstand & Einstellungen',
  icon: ICONS.system,
  render(app: App) {
    const st = app.settings;
    const fileInput = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        const state = await importStateFromFile(f);
        if (await app.confirm('Spielstand importieren?', `Der importierte Stand (Tag ${state.day}, ${fmtMoney(state.money)}) ersetzt Platz ${app.slot}.`, 'Importieren')) {
          saveSlot(app.slot, state);
          location.reload();
        }
      } catch (e) {
        app.toast(`Import fehlgeschlagen: ${(e as Error).message}`, 'error');
      }
    });

    const slots = Array.from({ length: SLOT_COUNT }, (_, i) => {
      const n = i + 1;
      const meta = slotMeta(n);
      const isCur = n === app.slot;
      return h('div.slot', null,
        h('div.n', null, String(n)),
        h('div', { style: 'flex:1;min-width:0' },
          h('div', { style: 'font-weight:600' }, meta ? `Tag ${meta.day} · ${fmtMoney(meta.money)}` : 'Leer', isCur ? h('span.tag.accent', { style: 'margin-left:6px' }, 'aktiv') : null),
          h('div.muted.small', null, meta ? `${meta.cars} Fahrzeuge · ${meta.rep} Rep · ${new Date(meta.savedAt).toLocaleString('de-DE')}` : '—')),
        isCur
          ? h('button.btn.small.primary', { onclick: () => { app.saveNow(); app.toast('Gespeichert.', 'success'); app.renderPanel(); } }, 'Speichern')
          : h('div.row', { style: 'gap:6px' },
              h('button.btn.small', { onclick: async () => { if (!meta || (await app.confirm(`Platz ${n} überschreiben?`, 'Der aktuelle Spielstand wird dorthin kopiert und dort weitergespielt.', 'Überschreiben', true))) { saveSlot(n, app.game.state); location.reload(); } } }, 'Hierhin'),
              meta ? h('button.btn.small', { onclick: async () => { if (await app.confirm(`Platz ${n} laden?`, 'Ungespeicherter Fortschritt im aktuellen Platz wird vorher gesichert.', 'Laden')) { app.saveNow(); localStorage.setItem('tuning-garage:lastSlot', String(n)); location.reload(); } } }, 'Laden') : null,
              meta ? h('button.btn.small.danger', { onclick: async () => { if (await app.confirm(`Platz ${n} löschen?`, 'Das kann nicht rückgängig gemacht werden.', 'Löschen', true)) { deleteSlot(n); app.renderPanel(); } } }, 'Löschen') : null));
    });

    const qualitySel = h('select', {
      onchange: (e: Event) => {
        const v = (e.target as HTMLSelectElement).value as Quality | 'auto';
        app.updateSettings({ quality: v });
        const q = v === 'auto' ? detectQuality() : v;
        app.stage.setQuality(q);
        app.view.setQuality(q);
      },
    }, ...(['auto', 'low', 'medium', 'high'] as const).map((q) => {
      const o = h('option', { value: q }, q === 'auto' ? 'Automatisch' : q === 'low' ? 'Niedrig (iPhone, Akku)' : q === 'medium' ? 'Mittel' : 'Hoch (Spiegelungen)');
      if (st.quality === q) o.selected = true;
      return o;
    }));

    const range = (label: string, key: 'master' | 'sfx' | 'engine') =>
      h('div.setting', null, h('span', null, label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st[key], oninput: (e: Event) => app.updateSettings({ [key]: Number((e.target as HTMLInputElement).value) }) }));
    const toggle = (label: string, key: 'showFps' | 'autosave' | 'reducedMotion') =>
      h('div.setting', null, h('span', null, label), h('button.switch', { class: st[key] ? 'on' : '', 'aria-label': label, onclick: (e: Event) => { app.updateSettings({ [key]: !st[key] }); (e.currentTarget as HTMLElement).classList.toggle('on', st[key]); } }));

    return h('div', null,
      h('h3', null, 'Speicherplätze'),
      ...slots,
      h('div.row', { style: 'margin-top:10px' },
        h('button.btn.small', { onclick: () => exportState(app.game.state) }, icon(ICONS.download, 15), 'Exportieren'),
        h('button.btn.small', { onclick: () => fileInput.click() }, icon(ICONS.upload, 15), 'Importieren'),
        fileInput,
        h('span.spacer'),
        h('button.btn.small', { onclick: () => { app.saveNow(); app.onQuit(); } }, 'Hauptmenü')),
      h('h3', null, 'Grafik'),
      h('div.setting', null, h('span', null, 'Qualität', h('div.muted.small', null, `Aktiv: ${app.stage.quality}`)), qualitySel),
      toggle('FPS anzeigen', 'showFps'),
      toggle('Reduzierte Bewegung', 'reducedMotion'),
      h('h3', null, 'Ton'),
      range('Gesamt', 'master'),
      range('Effekte', 'sfx'),
      range('Motor', 'engine'),
      h('h3', null, 'Spiel'),
      toggle('Autosave', 'autosave'),
      h('h3', null, 'Hilfe'),
      h('div.row', null, h('button.btn', { onclick: () => app.showGuide() }, icon(ICONS.help, 17), 'Spielanleitung & Tutorial')),
      h('h3', null, 'Tastatur'),
      h('div.small.muted', { style: 'line-height:1.9;padding:0 4px' },
        h('span.kbd', null, '1–0'), ' Bereiche · ', h('span.kbd', null, 'L'), ' Hebebühne · ', h('span.kbd', null, 'F'), ' Kamera zentrieren · ', h('span.kbd', null, 'H'), ' Anleitung · ', h('span.kbd', null, 'Esc'), ' Schließen'),
      h('p.muted.small', { style: 'margin-top:18px;text-align:center' }, 'Tuning Garage · Fast-Shift_J Studios · Alle Fahrzeuge und Marken sind frei erfunden.'),
    );
  },
};
