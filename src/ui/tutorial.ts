import { audio } from '../audio/audio';
import { GUIDE_SECTIONS, TUTORIAL_GOAL, TUTORIAL_STEPS, type TutorialFlag, type TutorialStep } from '../data/tutorial';
import type { TutorialState } from '../sim/types';
import type { App } from './app';
import { h, icon, ICONS } from './dom';

/**
 * Geführtes Tutorial: Begrüßung mit Spielziel, eine Anleitungskarte mit dem aktuellen Schritt,
 * Hervorhebung der passenden Schaltfläche und eine jederzeit aufrufbare Spielanleitung.
 * Schritte gelten als erledigt, sobald das zugehörige Ereignis einmal passiert ist –
 * auch wenn der Spieler die Reihenfolge nicht einhält.
 */
export class Tutorial {
  private card: HTMLElement;
  private collapsed = false;
  private lastStep: TutorialStep | null | undefined = undefined;

  constructor(private app: App) {
    const st = app.game.state;
    st.tutorial ??= { active: false, introSeen: true, flags: [] };
    this.card = h('aside.coach.glass', { 'aria-live': 'polite' });
    app.root.append(this.card);
    // Höhe der Karte für das Layout (Mobil: Panel wird entsprechend kürzer)
    new ResizeObserver(() => {
      document.body.style.setProperty('--coach-h', `${this.card.offsetHeight}px`);
      app.updateShift();
    }).observe(this.card);

    const g = app.game;
    g.on('fx', ({ type }) => {
      const map: Partial<Record<string, TutorialFlag>> = { diagnose: 'diagnose', repair: 'repair', install: 'install', day: 'endDay', buy: 'buy', sell: 'earn' };
      const f = map[type];
      if (f) this.flag(f);
    });
    g.on('change', () => {
      if (g.state.cars.some((c) => c.best0100 || c.bestLap || c.lastDyno)) this.flag('test');
      if (g.state.cars.some((c) => c.owner === 'player' && c.diagnosed)) this.flag('diagnose');
      this.update();
    });
    app.openHooks.push((id) => {
      if (id === 'car') this.flag('openCar');
      if (id === 'contracts') this.flag('openContracts');
      this.update();
    });
    app.renderHooks.push(() => this.highlight());
    app.showGuide = () => this.showGuide();

    this.update();
    if (!this.state.introSeen) setTimeout(() => this.showIntro(), 700);
  }

  private get state(): TutorialState {
    return this.app.game.state.tutorial!;
  }

  private get step(): TutorialStep | null {
    return TUTORIAL_STEPS.find((s) => !this.state.flags.includes(s.flag)) ?? null;
  }

  private flag(f: TutorialFlag) {
    if (this.state.flags.includes(f)) return;
    this.state.flags.push(f);
    this.update();
    this.app.scheduleSave();
  }

  /** Tutorial von vorn beginnen (aus Anleitung oder Einstellungen) */
  restart() {
    this.state.flags = [];
    this.state.active = true;
    this.collapsed = false;
    this.lastStep = undefined;
    // Was gerade schon sichtbar erledigt ist, gilt sofort
    if (this.app.current === 'car') this.state.flags.push('openCar');
    this.update();
    this.app.saveNow();
  }

  private finish() {
    this.state.active = false;
    this.update();
    this.app.saveNow();
  }

  /* ------------------------------ Anleitungskarte ------------------------------ */
  private update() {
    const st = this.state;
    const visible = st.active && st.introSeen;
    document.body.classList.toggle('has-coach', visible);
    this.card.classList.toggle('show', visible);
    if (!visible) {
      this.clearHighlight();
      return;
    }
    const step = this.step;
    const changed = step !== this.lastStep;
    if (changed && this.lastStep !== undefined) audio.click();
    this.lastStep = step;
    const idx = step ? TUTORIAL_STEPS.indexOf(step) : TUTORIAL_STEPS.length;
    const total = TUTORIAL_STEPS.length;

    if (this.collapsed) {
      this.card.className = 'coach glass show mini';
      this.card.replaceChildren(h('button.coach-pill', { onclick: () => { this.collapsed = false; this.update(); }, 'aria-label': 'Tutorial aufklappen' },
        icon(ICONS.help, 16), step ? `Tutorial ${idx + 1}/${total}` : 'Tutorial fertig'));
      this.highlight();
      return;
    }
    this.card.className = 'coach glass show' + (changed ? ' enter' : '');
    const head = h('div.coach-head', null,
      h('span.coach-step', null, step ? `Tutorial · Schritt ${idx + 1} von ${total}` : 'Tutorial abgeschlossen'),
      h('span.spacer'),
      step ? h('button.btn.icon.ghost.small.m-only', { title: 'Anleitung', onclick: () => this.showGuide() }, icon(ICONS.info, 16)) : null,
      step ? h('button.btn.icon.ghost.small.m-only', { title: 'Diesen Schritt überspringen', onclick: () => this.flag(step.flag) }, icon(ICONS.next, 16)) : null,
      h('button.btn.icon.ghost.small', { title: 'Einklappen', onclick: () => { this.collapsed = true; this.update(); } }, icon(ICONS.minimize, 16)),
      h('button.btn.icon.ghost.small', { title: 'Tutorial beenden', onclick: () => this.finish() }, icon(ICONS.close, 16)));
    const prog = h('div.coach-prog', null, h('i', { style: `width:${(idx / total) * 100}%` }));
    if (step) {
      this.card.replaceChildren(head, prog,
        h('h4', null, step.title),
        h('p', null, step.text),
        h('div.row.d-only', null,
          h('button.btn.small.ghost', { onclick: () => this.showGuide() }, icon(ICONS.info, 15), 'Anleitung'),
          h('span.spacer'),
          h('button.btn.small.ghost', { title: 'Diesen Schritt überspringen', onclick: () => this.flag(step.flag) }, 'Überspringen', icon(ICONS.next, 15))));
    } else {
      this.card.replaceChildren(head, prog,
        h('h4', null, 'Du kennst jetzt die Grundlagen'),
        h('p', null, TUTORIAL_GOAL),
        h('p.muted.small', null, 'Tipp: Die Spielanleitung findest du jederzeit im Menü links unter „Anleitung“.'),
        h('div.row', null, h('span.spacer'), h('button.btn.small.primary', { onclick: () => this.finish() }, 'Los geht’s')));
    }
    this.highlight();
  }

  private clearHighlight() {
    for (const el of document.querySelectorAll('.tut-hl')) el.classList.remove('tut-hl');
  }

  private highlight() {
    this.clearHighlight();
    const st = this.state;
    if (!st.active || !st.introSeen) return;
    const step = this.step;
    if (!step) return;
    const target = step.target ? document.querySelector<HTMLElement>(`[data-tut="${step.target}"]:not([disabled])`) : null;
    if (target) {
      target.classList.add('tut-hl');
      return;
    }
    if (step.dock && this.app.current !== step.dock) document.querySelector(`.dock button[data-id="${step.dock}"]`)?.classList.add('tut-hl');
  }

  /* ------------------------------ Begrüßung ------------------------------ */
  showIntro() {
    const close = (withTutorial: boolean) => {
      ov.remove();
      this.state.introSeen = true;
      this.state.active = withTutorial;
      this.update();
      this.app.saveNow();
    };
    const loop: [string, string, string][] = [
      [ICONS.market, 'Kaufen', 'Gebrauchtwagen günstig vom Markt holen'],
      [ICONS.search, 'Diagnose', 'Versteckte Schäden auf der Hebebühne finden'],
      [ICONS.wrench, 'Reparieren & Tunen', 'Teile in 11 Kategorien, vier Stufen bis Race'],
      [ICONS.track, 'Testen', 'Prüfstand, 0–100 km/h und Rundenzeit'],
      [ICONS.sell, 'Verkaufen & Aufträge', 'Gewinn machen und Reputation sammeln'],
    ];
    const ov = h('div.overlay',
      null,
      h('div.modal.glass.intro', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Willkommen' },
        h('div.intro-kicker', null, 'Willkommen in der'),
        h('h2', null, 'Tuning ', h('span.accent-t', null, 'Garage')),
        h('p.goal', null, h('b', null, 'Dein Ziel: '), TUTORIAL_GOAL.replace(/^Mach /, 'mach ')),
        h('div.loop', null, ...loop.map(([ic, t, d], i) => h('div.loop-i', { style: `animation-delay:${0.08 * i + 0.15}s` }, h('div.loop-ic', null, icon(ic, 20)), h('div', null, h('b', null, t), h('span', null, d))))),
        h('p.muted.small', null, 'Startkapital: 22.000 € und ein abgerockter Kleinwagen als erstes Projekt. Jede Arbeit kostet Zeit – pro Tag hast du 8 Stunden.'),
        h('div.row', { style: 'justify-content:flex-end;margin-top:14px;gap:8px;flex-wrap:wrap' },
          h('button.btn', { onclick: () => close(false) }, 'Ohne Tutorial spielen'),
          h('button.btn.primary', { onclick: () => close(true) }, icon(ICONS.play, 16), 'Tutorial starten'))));
    this.app.root.append(ov);
  }

  /* ------------------------------ Spielanleitung ------------------------------ */
  showGuide() {
    if (this.app.root.querySelector('.modal.guide')) return;
    const close = () => {
      ov.remove();
      window.removeEventListener('keydown', onKey);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const ov = h('div.overlay', { onclick: (e: Event) => e.target === ov && close() },
      h('div.modal.glass.guide', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Spielanleitung' },
        h('div.row', null, h('h2', { style: 'margin:0' }, 'Spielanleitung'), h('span.spacer'), h('button.btn.icon.ghost', { title: 'Schließen', onclick: close }, icon(ICONS.close))),
        h('div.guide-body', null,
          ...GUIDE_SECTIONS.map((sec) => h('section', null, h('h3', null, sec.title), h('ul', null, ...sec.items.map((it) => h('li', null, it))))),
          h('section', null, h('h3', null, 'Steuerung'), h('ul', null,
            h('li', null, 'Maus oder Finger: Kamera drehen, zoomen und verschieben.'),
            h('li', null, 'Tasten 1–0: Bereiche öffnen · L: Hebebühne · F: Kamera zentrieren · H: diese Anleitung · Esc: schließen.')))),
        h('div.row', { style: 'margin-top:14px' },
          h('button.btn', { onclick: () => { close(); this.restart(); } }, icon(ICONS.play, 16), 'Tutorial neu starten'),
          h('span.spacer'),
          h('button.btn.primary', { onclick: close }, 'Verstanden'))));
    this.app.root.append(ov);
  }
}
