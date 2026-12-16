import { audio } from '../audio/audio';
import { getModel } from '../data/cars';
import type { GarageView } from '../scene/garageView';
import type { Stage } from '../scene/stage';
import type { Game } from '../sim/game';
import { saveSlot, saveSettings, type Settings } from '../save/storage';
import { animateNumber, fmtMoney, h, icon, ICONS } from './dom';

export type PanelId = 'dashboard' | 'market' | 'car' | 'dyno' | 'track' | 'contracts' | 'upgrades' | 'paint' | 'photo' | 'system';

export interface PanelDef {
  id: PanelId;
  title: string;
  icon: string;
  wide?: boolean;
  render(app: App): HTMLElement;
  enter?(app: App): void;
  leave?(app: App): void;
}

/** UI-Shell: Topbar, Dock, Panel-Routing, Fahrzeugleiste, Toasts und Effekte. */
export class App {
  readonly root: HTMLElement;
  private panelEl!: HTMLElement;
  private panelBody!: HTMLElement;
  private panelTitle!: HTMLElement;
  private dockEl!: HTMLElement;
  private carbarEl!: HTMLElement;
  private toastsEl!: HTMLElement;
  private topbarEl!: HTMLElement;
  private fpsEl!: HTMLElement;
  private panels = new Map<PanelId, PanelDef>();
  current: PanelId | null = null;
  /** Solange true, wird das aktuelle Panel bei Spieländerungen nicht neu gerendert (laufende Animationen). */
  busy = false;
  private lastMoney: number;
  private saveTimer = 0;
  private moneyEl: HTMLElement | null = null;
  /** Wird nach jedem Öffnen eines Bereichs aufgerufen (Tutorial) */
  readonly openHooks: ((id: PanelId) => void)[] = [];
  /** Wird nach jedem Neuzeichnen aufgerufen (Tutorial-Hervorhebungen) */
  readonly renderHooks: (() => void)[] = [];
  /** Öffnet die Spielanleitung (vom Tutorial gesetzt) */
  showGuide: () => void = () => undefined;

  constructor(public game: Game, public stage: Stage, public view: GarageView, public settings: Settings, public slot: number, panels: PanelDef[], public onQuit: () => void) {
    for (const p of panels) this.panels.set(p.id, p);
    this.root = document.getElementById('ui')!;
    this.root.innerHTML = '';
    this.lastMoney = game.state.money;
    this.build();
    this.wire();
    this.refresh();
  }

  /* -------------------------------- Aufbau -------------------------------- */
  private build() {
    this.topbarEl = h('header.topbar.glass');
    this.dockEl = h('nav.dock.glass', { 'aria-label': 'Navigation' });
    this.panelTitle = h('h2');
    this.panelBody = h('div.panel-body');
    const collapseBtn = h('button.btn.icon.ghost', { title: 'Einklappen', onclick: () => { this.panelEl.classList.toggle('collapsed'); this.stage.setPanelShift(0, 0); if (!this.panelEl.classList.contains('collapsed')) this.updateShift(); } }, icon(ICONS.minimize));
    this.panelEl = h('section.panel.glass', { 'aria-live': 'polite' },
      h('div.handle', { onclick: () => this.panelEl.classList.toggle('collapsed') }),
      h('div.panel-head', null, this.panelTitle, collapseBtn, h('button.btn.icon.ghost', { title: 'Schließen (Esc)', onclick: () => this.close() }, icon(ICONS.close))),
      this.panelBody,
    );
    this.carbarEl = h('div.carbar.glass');
    this.toastsEl = h('div.toasts');
    this.fpsEl = h('div.fps');
    this.root.append(this.topbarEl, this.dockEl, this.panelEl, this.carbarEl, this.toastsEl, this.fpsEl);

    const order: (PanelId | 'sep' | 'help')[] = ['dashboard', 'market', 'car', 'dyno', 'track', 'contracts', 'upgrades', 'paint', 'sep', 'help', 'photo', 'system'];
    for (const id of order) {
      if (id === 'sep') {
        this.dockEl.append(h('div.sep'));
        continue;
      }
      if (id === 'help') {
        this.dockEl.append(h('button', { 'data-help': '1', 'aria-label': 'Anleitung', onclick: () => this.showGuide() }, icon(ICONS.help, 22), h('span.lbl', null, 'Anleitung')));
        continue;
      }
      const p = this.panels.get(id)!;
      const b = h('button', { 'data-id': id, 'aria-label': p.title, onclick: () => (this.current === id ? this.close() : this.open(id)) }, icon(p.icon, 22), h('span.lbl', null, p.title));
      this.dockEl.append(b);
    }
  }

  private wire() {
    const g = this.game;
    g.on('change', () => {
      this.refresh();
      this.scheduleSave();
    });
    g.on('toast', ({ text, kind }) => this.toast(text, kind));
    g.on('fx', ({ type, amount, data }) => {
      if (amount) this.floatMoney(amount);
      switch (type) {
        case 'buy': audio.cash(); this.view.focusActive(); break;
        case 'sell': audio.cash(); break;
        case 'install': audio.impact(); setTimeout(() => audio.ratchet(6), 650); this.view.bounce(); this.flashPart((data as { cat: string }).cat); break;
        case 'repair': audio.ratchet(10); setTimeout(() => audio.clank(), 750); if (typeof data === 'string') this.flashPart(data); break;
        case 'diagnose': this.view.setLift(true); audio.alert(); break;
        case 'paint': audio.spray(); break;
        case 'upgrade': audio.clank(); setTimeout(() => audio.levelUp(), 200); break;
        case 'contract': audio.alert(); break;
        case 'levelup': audio.levelUp(); this.levelUp(data as number); break;
        case 'day': this.dayFade(); break;
        case 'error': audio.error(); break;
        case 'hidden': audio.alert(); break;
      }
    });
    this.view.onLiftMove = (m) => audio.lift(m);
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        if (this.current === 'photo') this.close();
        else if (this.current) this.close();
      }
      const keys: Record<string, PanelId> = { '1': 'dashboard', '2': 'market', '3': 'car', '4': 'dyno', '5': 'track', '6': 'contracts', '7': 'upgrades', '8': 'paint', '9': 'photo', '0': 'system' };
      if (keys[e.key] && !this.busy) this.open(keys[e.key]);
      if (e.key === '?' || e.key === 'h' || e.key === 'H') this.showGuide();
      if (e.key === 'l' || e.key === 'L') this.view.setLift(!this.view.liftUp);
      if (e.key === 'f' || e.key === 'F') this.view.focusActive();
    });
    window.addEventListener('resize', () => this.updateShift());
    const save = () => this.saveNow();
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
    setInterval(() => {
      this.fpsEl.style.display = this.settings.showFps ? 'block' : 'none';
      if (this.settings.showFps) this.fpsEl.textContent = `${Math.round(this.stage.fps)} FPS · ${this.stage.quality}`;
    }, 500);
    // Erstes Tippen schaltet Audio frei (iOS)
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock, { once: false, passive: true });
  }

  /* -------------------------------- Routing -------------------------------- */
  open(id: PanelId) {
    if (this.busy) return;
    const prev = this.current ? this.panels.get(this.current) : null;
    prev?.leave?.(this);
    const p = this.panels.get(id)!;
    this.current = id;
    audio.click();
    if (id === 'photo') {
      this.panelEl.classList.remove('open');
      document.body.classList.remove('panel-open');
      this.stage.setPanelShift(0, 0);
      p.enter?.(this);
      this.updateDock();
      for (const fn of this.openHooks) fn(id);
      return;
    }
    this.panelTitle.textContent = p.title;
    this.panelEl.classList.toggle('wide', !!p.wide);
    this.panelEl.classList.remove('collapsed');
    this.panelEl.classList.add('open');
    document.body.classList.add('panel-open');
    p.enter?.(this);
    this.renderPanel(true);
    this.updateDock();
    this.updateShift();
    for (const fn of this.openHooks) fn(id);
  }

  /** 3D-Ausschnitt verschieben, damit das Auto nicht hinter dem Panel verschwindet */
  updateShift() {
    const open = this.current !== null && this.current !== 'photo';
    if (!open) return this.stage.setPanelShift(0, 0);
    if (window.innerWidth <= 860) this.stage.setPanelShift(0, window.innerHeight * 0.27);
    else this.stage.setPanelShift(this.panelEl.offsetWidth / 2 - 30, 0);
  }

  close() {
    if (this.busy && this.current !== 'photo') return;
    const p = this.current ? this.panels.get(this.current) : null;
    p?.leave?.(this);
    this.current = null;
    this.panelEl.classList.remove('open');
    document.body.classList.remove('panel-open');
    this.updateDock();
    this.updateShift();
  }

  /** Panel neu zeichnen, Scrollposition erhalten */
  renderPanel(reset = false) {
    if (!this.current || this.current === 'photo') return;
    const p = this.panels.get(this.current)!;
    const scroll = reset ? 0 : this.panelBody.scrollTop;
    this.panelBody.replaceChildren(p.render(this));
    this.panelBody.scrollTop = scroll;
    for (const fn of this.renderHooks) fn();
  }

  refresh() {
    this.renderTopbar();
    this.renderCarbar();
    this.updateDock();
    if (!this.busy) this.renderPanel();
    for (const fn of this.renderHooks) fn();
  }

  private updateDock() {
    const active = this.game.activeContracts().length;
    const offers = this.game.state.contracts.filter((c) => c.status === 'offer').length;
    for (const b of this.dockEl.querySelectorAll<HTMLButtonElement>('button[data-id]')) {
      b.classList.toggle('active', b.dataset.id === this.current);
      b.querySelector('.badge')?.remove();
      if (b.dataset.id === 'contracts' && (active || offers)) b.append(h('span.badge', null, String(active || offers)));
    }
  }

  /* -------------------------------- Topbar -------------------------------- */
  private renderTopbar() {
    const g = this.game;
    const s = g.state;
    const lp = g.levelProgress();
    const R = 9, C = 2 * Math.PI * R;
    const ring = `<svg class="ring" viewBox="0 0 22 22"><circle cx="11" cy="11" r="${R}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="3"/><circle cx="11" cy="11" r="${R}" fill="none" stroke="#ff7a1a" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - lp.frac)}" transform="rotate(-90 11 11)"/></svg>`;
    const moneyB = h('b', null, fmtMoney(this.lastMoney));
    this.moneyEl = moneyB;
    this.topbarEl.replaceChildren(
      h('div.brand', null, h('div.logo', null, icon(ICONS.wrench, 18)), h('div', null, 'Tuning Garage', h('small', null, 'Fast-Shift_J Studios'))),
      h('div.chips', null,
        h('div.chip.money', { class: s.money < 0 ? 'neg' : '', title: 'Kontostand' }, icon(ICONS.coin, 18), moneyB),
        h('div.chip.rep', { title: `Reputation ${s.rep}${lp.next ? ` / ${lp.next}` : ''}` }, h('span', { html: ring }), h('b', null, `Lvl ${g.level}`), h('span.sub.lvlname', null, g.levelName)),
        h('div.chip.day', { title: 'Tag und verbleibende Arbeitszeit' }, icon(ICONS.clock, 18), h('b', null, `Tag ${s.day}`),
          h('div.hours', null, h('span.sub', null, `${fmtH(g.hoursLeft)} h frei`), h('div.mini', null, h('i', { style: `width:${(g.hoursLeft / g.hoursPerDay) * 100}%` })))),
        h('button.btn.primary.endday', { 'data-tut': 'endday', title: 'Tag beenden', onclick: () => this.endDay() }, icon(ICONS.moonDay, 18), h('span.lbl', null, 'Tag beenden')),
      ),
    );
    if (this.lastMoney !== s.money) {
      animateNumber(moneyB, this.lastMoney, s.money, (v) => fmtMoney(Math.round(v)));
      this.lastMoney = s.money;
    }
  }

  async endDay() {
    if (this.busy) return;
    const ok = this.game.hoursLeft < 0.5 || (await this.confirm('Tag beenden?', `Du hast noch ${fmtH(this.game.hoursLeft)} h Arbeitszeit. Betriebskosten: ${fmtMoney(this.game.upkeep)}.`, 'Tag beenden'));
    if (ok) {
      this.game.endDay();
      this.saveNow();
    }
  }

  /* -------------------------------- Fahrzeugleiste -------------------------------- */
  private renderCarbar() {
    const g = this.game;
    const cars = g.state.cars;
    const list = h('div.cars');
    for (const c of cars) {
      const m = getModel(c.modelId);
      list.append(h('button.carchip', {
        class: c.uid === g.state.activeCarUid ? 'on' : '',
        onclick: () => {
          if (this.busy) return;
          g.setActiveCar(c.uid);
          this.view.focusActive();
        },
      }, h('b', null, h('span.dot', { style: `background:${c.paint.color}` }), `${m.brand} ${m.name}`), h('span', null, c.owner === 'customer' ? 'Kundenauftrag' : `${c.year} · ${Math.round(c.mileageKm / 1000)}tkm`)));
    }
    if (!cars.length) list.append(h('span.muted.small', { style: 'padding: 0 10px' }, 'Keine Fahrzeuge – schau auf den Gebrauchtwagenmarkt.'));
    this.carbarEl.replaceChildren(
      list,
      h('span.muted.small.num', { style: 'padding:0 4px', title: 'Stellplätze' }, `${cars.length}/${g.capacity}`),
      h('button.btn.icon', { title: 'Hebebühne heben/senken (L)', onclick: () => this.view.setLift(!this.view.liftUp), disabled: !g.activeCar }, icon(ICONS.lift)),
      h('button.btn.icon', { title: 'Kamera zentrieren (F)', onclick: () => this.view.focusActive() }, icon(ICONS.focus)),
    );
  }

  /* -------------------------------- Feedback -------------------------------- */
  toast(text: string, kind: 'info' | 'success' | 'warn' | 'error' = 'info') {
    const ic = kind === 'success' ? ICONS.check : kind === 'error' ? ICONS.cross : kind === 'warn' ? ICONS.warn : ICONS.info;
    const t = h('div.toast.glass', { class: kind }, icon(ic, 18), text);
    this.toastsEl.append(t);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstElementChild!.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 400);
    }, kind === 'error' ? 3800 : 3000);
  }

  floatMoney(amount: number) {
    const anchor = this.moneyEl?.getBoundingClientRect();
    const f = h('div.float', { class: amount >= 0 ? 'plus' : 'minus' }, `${amount >= 0 ? '+' : '−'}${fmtMoney(Math.abs(amount))}`);
    f.style.left = `${(anchor?.left ?? window.innerWidth / 2) + 4}px`;
    f.style.top = `${(anchor?.bottom ?? 60) + 6}px`;
    this.root.append(f);
    setTimeout(() => f.remove(), 1500);
  }

  private flashPart(cat: string) {
    requestAnimationFrame(() => {
      const el = this.panelBody.querySelector(`[data-cat="${cat}"]`);
      el?.classList.remove('flash');
      void (el as HTMLElement | null)?.offsetWidth;
      el?.classList.add('flash');
    });
  }

  private levelUp(level: number) {
    const el = h('div.levelup', null, h('div.card-l.glass', null, h('div.muted', null, 'Reputation'), h('div.n', null, `Level ${level}`), h('div', { style: 'font-weight:650;font-size:18px' }, this.game.levelName)));
    this.root.append(el);
    setTimeout(() => el.remove(), 2700);
  }

  private dayFade() {
    if (this.settings.reducedMotion) return;
    const el = h('div.dayfade', null, h('span', null, `Tag ${this.game.state.day}`));
    this.root.append(el);
    setTimeout(() => el.remove(), 1300);
  }

  confirm(title: string, text: string, okLabel = 'OK', danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      const close = (v: boolean) => {
        ov.remove();
        resolve(v);
      };
      const ov = h('div.overlay', { onclick: (e: Event) => e.target === ov && close(false) },
        h('div.modal.glass', null, h('h2', null, title), h('p.muted', null, text),
          h('div.row', { style: 'justify-content:flex-end;margin-top:16px' },
            h('button.btn', { onclick: () => close(false) }, 'Abbrechen'),
            h('button.btn', { class: danger ? 'danger' : 'primary', onclick: () => close(true) }, okLabel))));
      this.root.append(ov);
    });
  }

  /* -------------------------------- Speichern -------------------------------- */
  scheduleSave() {
    if (!this.settings.autosave) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 1200);
  }

  saveNow() {
    if (!saveSlot(this.slot, this.game.state)) this.toast('Speichern fehlgeschlagen (Speicher voll oder privat?).', 'error');
  }

  updateSettings(patch: Partial<Settings>) {
    Object.assign(this.settings, patch);
    saveSettings(this.settings);
    audio.setVolumes({ master: this.settings.master, sfx: this.settings.sfx, engine: this.settings.engine });
    document.body.classList.toggle('reduced', this.settings.reducedMotion);
  }
}

export function fmtH(v: number): string {
  return v.toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: v % 1 ? 1 : 0 });
}
