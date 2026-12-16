import { BALANCE } from '../data/balance';
import { getModel } from '../data/cars';
import { CATEGORY_BY_ID } from '../data/parts';
import { UPGRADE_BY_ID, UPGRADE_EFFECTS, UPGRADES } from '../data/upgrades';
import { perf } from './cache';
import { checkRequirements, generateContract } from './contracts';
import { runDyno } from './dyno';
import { carValue, formatMoney, paintPrice, partPrice, repairCost } from './economy';
import { generateCar, generateListing, marketSize } from './market';
import type { AccelResult, LapResult } from './performance';
import { hash01, Rng } from './rng';
import type { Category, Contract, DynoResult, Finish, GameState, OwnedCar, Tier, UpgradeId } from './types';
import { CATEGORIES } from './types';

export const SAVE_VERSION = 1;

export type FxType = 'buy' | 'sell' | 'install' | 'repair' | 'diagnose' | 'levelup' | 'paint' | 'upgrade' | 'contract' | 'day' | 'error' | 'hidden';

export interface GameEvents {
  change: void;
  toast: { text: string; kind: 'info' | 'success' | 'warn' | 'error' };
  fx: { type: FxType; amount?: number; data?: unknown };
}

export interface ActionResult {
  ok: boolean;
  msg: string;
}

type Handler<T> = (payload: T) => void;

export class Game {
  state: GameState;
  private rng: Rng;
  private handlers: { [K in keyof GameEvents]?: Handler<GameEvents[K]>[] } = {};

  constructor(state: GameState) {
    this.state = state;
    this.rng = new Rng(state.seed);
  }

  /* -------------------------------- Events -------------------------------- */
  on<K extends keyof GameEvents>(ev: K, fn: Handler<GameEvents[K]>): () => void {
    const list = (this.handlers[ev] ??= []) as Handler<GameEvents[K]>[];
    list.push(fn);
    return () => list.splice(list.indexOf(fn), 1);
  }
  emit<K extends keyof GameEvents>(ev: K, payload: GameEvents[K]) {
    (this.handlers[ev] as Handler<GameEvents[K]>[] | undefined)?.forEach((h) => h(payload));
  }
  private commit() {
    this.state.seed = this.rng.state;
    this.emit('change', undefined);
  }
  private fail(msg: string): ActionResult {
    this.emit('toast', { text: msg, kind: 'error' });
    this.emit('fx', { type: 'error' });
    return { ok: false, msg };
  }
  private ok(msg: string, kind: 'info' | 'success' = 'success'): ActionResult {
    if (msg) this.emit('toast', { text: msg, kind });
    this.commit();
    return { ok: true, msg };
  }

  /* ------------------------------ Neues Spiel ----------------------------- */
  static newState(seed = (Math.random() * 2 ** 31) | 0): GameState {
    const state: GameState = {
      version: SAVE_VERSION,
      seed,
      day: 1,
      hoursUsed: 0,
      money: BALANCE.startMoney,
      rep: BALANCE.startRep,
      cars: [],
      activeCarUid: null,
      market: [],
      contracts: [],
      upgrades: { lift2: 0, dyno: 0, paintBooth: 0, tools: 0, storage: 0, warehouse: 0, scanner: 0, trackPass: 0, showroom: 0 },
      stats: { carsBought: 0, carsSold: 0, profit: 0, contractsDone: 0, partsInstalled: 0 },
      history: [{ day: 1, money: BALANCE.startMoney }],
      log: [],
      nextId: 1,
      createdAt: Date.now(),
      savedAt: Date.now(),
      tutorial: { active: true, introSeen: false, flags: [] },
    };
    const g = new Game(state);
    // Startfahrzeug: ein abgerockter Kleinwagen als Projekt
    const starter = generateCar(g.rng, g.uid('c'), 'piccolo', 1, { hiddenChance: 1, tunedChance: 0, wearBias: 1.3 });
    starter.purchasePrice = 2500;
    state.cars.push(starter);
    state.activeCarUid = starter.uid;
    g.refreshMarket();
    g.refreshContracts();
    state.seed = g.rng.state;
    return state;
  }

  uid(prefix: string): string {
    return `${prefix}${this.state.nextId++}`;
  }

  /* ------------------------------- Abgeleitet ------------------------------ */
  get level(): number {
    const L = BALANCE.repLevels;
    let lvl = 1;
    for (let i = 0; i < L.length; i++) if (this.state.rep >= L[i]) lvl = i + 1;
    return lvl;
  }
  get levelName(): string {
    return BALANCE.repLevelNames[this.level - 1];
  }
  levelProgress(): { cur: number; next: number | null; frac: number } {
    const L = BALANCE.repLevels;
    const lvl = this.level;
    const cur = L[lvl - 1];
    const next = lvl < L.length ? L[lvl] : null;
    return { cur, next, frac: next === null ? 1 : (this.state.rep - cur) / (next - cur) };
  }
  get hoursPerDay(): number {
    return BALANCE.hoursPerLift * (1 + this.state.upgrades.lift2);
  }
  get hoursLeft(): number {
    return Math.max(0, this.hoursPerDay - this.state.hoursUsed);
  }
  get hourMult(): number {
    return UPGRADE_EFFECTS.toolsHourMult[this.state.upgrades.tools];
  }
  get discount(): number {
    return UPGRADE_EFFECTS.warehouseDiscount[this.state.upgrades.warehouse];
  }
  get capacity(): number {
    return UPGRADE_EFFECTS.baseCarCapacity + UPGRADE_EFFECTS.storageExtra[this.state.upgrades.storage];
  }
  get upkeep(): number {
    let sum = BALANCE.baseRentPerDay;
    for (const u of UPGRADES) {
      const lvl = this.state.upgrades[u.id];
      for (let i = 0; i < lvl; i++) sum += u.levels[i].upkeep;
    }
    return sum;
  }
  get activeCar(): OwnedCar | null {
    return this.state.cars.find((c) => c.uid === this.state.activeCarUid) ?? null;
  }
  car(uid: string): OwnedCar | undefined {
    return this.state.cars.find((c) => c.uid === uid);
  }
  hasUpgrade(id: UpgradeId): boolean {
    return this.state.upgrades[id] > 0;
  }
  activeContracts(): Contract[] {
    return this.state.contracts.filter((c) => c.status === 'active');
  }
  diagnosisHours(): number {
    return UPGRADE_EFFECTS.scannerDiagnosisHours[this.state.upgrades.scanner] * this.hourMult;
  }
  installHours(cat: Category, tier: Tier): number {
    return Math.round(CATEGORY_BY_ID[cat].tiers[tier].hours * this.hourMult * 4) / 4;
  }
  repairHours(car: OwnedCar, cat: Category): number {
    const base = CATEGORY_BY_ID[cat].tiers[car.parts[cat].tier].hours || 0.5;
    return Math.round((base * (1 - car.parts[cat].condition) * BALANCE.repairHourFactor + 0.25) * this.hourMult * 4) / 4;
  }
  saleOffer(car: OwnedCar): number {
    const noise = 1 + (hash01(`${car.uid}:${this.state.day}`) * 2 - 1) * BALANCE.saleNoise;
    const factor = BALANCE.saleBaseFactor + BALANCE.saleLevelBonus * (this.level - 1);
    const showroom = 1 + UPGRADE_EFFECTS.showroomBonus[this.state.upgrades.showroom];
    return Math.round((carValue(car) * factor * showroom * noise) / 50) * 50;
  }
  inspectionFee(price: number): number {
    return Math.round((BALANCE.inspectionBaseFee + price * BALANCE.inspectionPriceShare) / 10) * 10;
  }

  /* ------------------------------ Hilfsfunktionen ------------------------- */
  private spend(amount: number, text: string) {
    this.state.money -= amount;
    this.state.log.unshift({ day: this.state.day, text, amount: -amount });
    if (this.state.log.length > BALANCE.logLimit) this.state.log.length = BALANCE.logLimit;
  }
  private earn(amount: number, text: string) {
    this.state.money += amount;
    this.state.log.unshift({ day: this.state.day, text, amount });
    if (this.state.log.length > BALANCE.logLimit) this.state.log.length = BALANCE.logLimit;
  }
  private useHours(h: number): boolean {
    if (this.state.hoursUsed + h > this.hoursPerDay + 1e-6) return false;
    this.state.hoursUsed += h;
    return true;
  }
  private addRep(amount: number) {
    const before = this.level;
    this.state.rep = Math.max(0, this.state.rep + amount);
    const after = this.level;
    if (after > before) {
      this.emit('fx', { type: 'levelup', data: after });
      this.emit('toast', { text: `Level ${after}: ${this.levelName}! Neue Fahrzeuge und Ausbauten verfügbar.`, kind: 'success' });
    }
  }
  private carName(car: OwnedCar): string {
    const m = getModel(car.modelId);
    return `${m.brand} ${m.name}`;
  }
  private needHours(h: number): ActionResult | null {
    if (this.state.hoursUsed + h > this.hoursPerDay + 1e-6) {
      return this.fail(`Nicht genug Arbeitszeit (${h.toFixed(1)} h nötig, ${this.hoursLeft.toFixed(1)} h übrig). Beende den Tag.`);
    }
    return null;
  }
  private needMoney(amount: number): ActionResult | null {
    if (this.state.money < amount) return this.fail(`Nicht genug Geld (${formatMoney(amount)} nötig).`);
    return null;
  }

  /* --------------------------------- Aktionen ------------------------------ */
  setActiveCar(uid: string | null) {
    this.state.activeCarUid = uid;
    this.commit();
  }

  buyListing(id: string): ActionResult {
    const l = this.state.market.find((x) => x.id === id);
    if (!l) return this.fail('Angebot nicht mehr verfügbar.');
    if (this.state.cars.length >= this.capacity) return this.fail('Kein freier Stellplatz. Verkaufe ein Auto oder baue aus.');
    const err = this.needMoney(l.price);
    if (err) return err;
    this.spend(l.price, `Kauf ${this.carName(l.car)}`);
    const car = l.car;
    car.uid = this.uid('c');
    car.purchasePrice = l.price;
    car.acquiredDay = this.state.day;
    car.owner = 'player';
    if (l.inspected) car.diagnosed = true;
    this.state.cars.push(car);
    this.state.market = this.state.market.filter((x) => x.id !== id);
    this.state.activeCarUid = car.uid;
    this.state.stats.carsBought++;
    this.emit('fx', { type: 'buy', amount: -l.price });
    return this.ok(`${this.carName(car)} gekauft für ${formatMoney(l.price)}.`);
  }

  inspectListing(id: string): ActionResult {
    const l = this.state.market.find((x) => x.id === id);
    if (!l || l.inspected) return this.fail('Gutachten nicht möglich.');
    const fee = this.inspectionFee(l.price);
    const err = this.needMoney(fee);
    if (err) return err;
    this.spend(fee, `Gutachten ${this.carName(l.car)}`);
    l.inspected = true;
    let found = 0;
    for (const c of CATEGORIES) {
      if (l.car.parts[c].hidden > 0) found++;
      l.car.parts[c].hidden = 0;
    }
    if (found) this.emit('fx', { type: 'hidden' });
    return this.ok(found ? `Gutachten: ${found} versteckte(r) Schaden/Schäden gefunden!` : 'Gutachten: keine versteckten Schäden.', found ? 'info' : 'success');
  }

  diagnose(uid: string): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    if (car.diagnosed) return this.fail('Bereits diagnostiziert.');
    const h = this.diagnosisHours();
    const e = this.needHours(h);
    if (e) return e;
    this.useHours(h);
    car.diagnosed = true;
    const found = CATEGORIES.filter((c) => car.parts[c].hidden > 0);
    for (const c of CATEGORIES) car.parts[c].hidden = 0;
    this.emit('fx', { type: 'diagnose', data: found });
    if (found.length) {
      this.emit('fx', { type: 'hidden' });
      return this.ok(`Diagnose: versteckter Schaden an ${found.map((c) => CATEGORY_BY_ID[c].name).join(', ')}!`, 'info');
    }
    return this.ok('Diagnose abgeschlossen – keine versteckten Schäden.');
  }

  repairPart(uid: string, cat: Category): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    if (car.parts[cat].condition >= 0.995) return this.fail('Bauteil ist bereits in Top-Zustand.');
    if (cat === 'paint') return this.fail('Lack wird in der Lackierkabine erneuert.');
    const cost = repairCost(car, cat, this.discount);
    const h = this.repairHours(car, cat);
    const e = this.needHours(h) ?? this.needMoney(cost);
    if (e) return e;
    this.useHours(h);
    this.spend(cost, `Reparatur ${CATEGORY_BY_ID[cat].name} (${this.carName(car)})`);
    car.invested += cost;
    car.parts[cat].condition = 1;
    car.parts[cat].hidden = 0;
    this.emit('fx', { type: 'repair', amount: -cost, data: cat });
    return this.ok(`${CATEGORY_BY_ID[cat].name} repariert (${formatMoney(cost)}, ${h.toFixed(1)} h).`);
  }

  installPart(uid: string, cat: Category, tier: Tier): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    if (cat === 'paint') return this.fail('Bitte den Lack-Editor verwenden.');
    const cur = car.parts[cat];
    if (cur.tier === tier && cur.condition >= 0.995) return this.fail('Dieses Teil ist bereits neuwertig verbaut.');
    const cost = partPrice(car.modelId, cat, tier, this.discount);
    const h = this.installHours(cat, tier);
    const e = this.needHours(h) ?? this.needMoney(cost);
    if (e) return e;
    this.useHours(h);
    this.spend(cost, `${CATEGORY_BY_ID[cat].tiers[tier].name} (${this.carName(car)})`);
    car.invested += cost;
    car.parts[cat] = { tier, condition: 1, hidden: 0 };
    this.state.stats.partsInstalled++;
    this.emit('fx', { type: 'install', amount: -cost, data: { cat, tier } });
    return this.ok(`${CATEGORY_BY_ID[cat].tiers[tier].name} eingebaut.`);
  }

  /** Reparaturplan: schlechteste Teile zuerst, so viele wie in die restliche Tageszeit passen. */
  repairAllCost(car: OwnedCar, limitHours = Infinity): { cost: number; hours: number; cats: Category[]; total: number } {
    let cost = 0, hours = 0;
    const cats: Category[] = [];
    const todo = CATEGORIES.filter((c) => c !== 'paint' && car.parts[c].condition < 0.995).sort((a, b) => car.parts[a].condition - car.parts[b].condition);
    for (const c of todo) {
      const h = this.repairHours(car, c);
      if (hours + h > limitHours + 1e-6) continue;
      cost += repairCost(car, c, this.discount);
      hours += h;
      cats.push(c);
    }
    return { cost, hours, cats, total: todo.length };
  }

  repairAll(uid: string): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    const all = this.repairAllCost(car);
    if (!all.total) return this.fail('Nichts zu reparieren.');
    const { cost, hours, cats } = this.repairAllCost(car, this.hoursLeft);
    if (!cats.length) return this.fail('Für heute reicht die Arbeitszeit für keine Reparatur mehr. Beende den Tag.');
    const e = this.needMoney(cost);
    if (e) return e;
    this.useHours(hours);
    this.spend(cost, `Reparaturen (${this.carName(car)})`);
    car.invested += cost;
    for (const c of cats) car.parts[c] = { ...car.parts[c], condition: 1, hidden: 0 };
    this.emit('fx', { type: 'repair', amount: -cost, data: 'all' });
    const rest = all.total - cats.length;
    return this.ok(`${cats.length} Bauteile repariert (${formatMoney(cost)}).${rest ? ` ${rest} weitere passen heute nicht mehr in die Arbeitszeit.` : ''}`);
  }

  paintCar(uid: string, color: string, finish: Finish, tier: Tier, wrap: boolean, stripe: string | null): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    if (!this.hasUpgrade('paintBooth')) return this.fail('Dafür brauchst du die Lackierkabine.');
    const cost = paintPrice(car.modelId, tier, finish, this.discount) + (stripe ? Math.round(partPrice(car.modelId, 'paint', 1) * 0.25) : 0);
    const h = this.installHours('paint', tier);
    const e = this.needHours(h) ?? this.needMoney(cost);
    if (e) return e;
    this.useHours(h);
    this.spend(cost, `Lackierung (${this.carName(car)})`);
    car.invested += cost;
    car.paint = { color, finish, wrap, stripe };
    car.parts.paint = { tier, condition: 1, hidden: 0 };
    this.emit('fx', { type: 'paint', amount: -cost });
    return this.ok(`Neue Lackierung fertig (${formatMoney(cost)}).`);
  }

  private testFee(): number {
    return this.hasUpgrade('trackPass') ? 0 : BALANCE.trackRentalFee;
  }

  dyno(uid: string): { res: ActionResult; dyno?: DynoResult; before?: DynoResult } {
    const car = this.car(uid);
    if (!car) return { res: this.fail('Fahrzeug nicht gefunden.') };
    if (!this.hasUpgrade('dyno')) return { res: this.fail('Dafür brauchst du einen Leistungsprüfstand (Ausbau).') };
    const h = BALANCE.dynoHours * this.hourMult;
    const e = this.needHours(h);
    if (e) return { res: e };
    this.useHours(h);
    const before = car.lastDyno ?? car.baselineDyno;
    const d = runDyno(perf.stats(car), this.state.day, this.state.nextId);
    if (!car.baselineDyno) car.baselineDyno = d;
    car.lastDyno = d;
    this.commit();
    return { res: { ok: true, msg: '' }, dyno: d, before };
  }

  trackTest(uid: string, kind: 'accel' | 'lap'): { res: ActionResult; accel?: AccelResult; lap?: LapResult } {
    const car = this.car(uid);
    if (!car) return { res: this.fail('Fahrzeug nicht gefunden.') };
    const fee = this.testFee();
    const h = BALANCE.trackHours * this.hourMult * (kind === 'accel' ? 0.5 : 1);
    const e = this.needHours(h) ?? this.needMoney(fee);
    if (e) return { res: e };
    if (car.parts.engine.condition < 0.12 || car.parts.transmission.condition < 0.12) {
      return { res: this.fail('Das Auto ist nicht fahrbereit (Motor oder Getriebe defekt). Erst reparieren!') };
    }
    this.useHours(h);
    if (fee) this.spend(fee, 'Streckenmiete');
    if (kind === 'accel') {
      const accel = perf.accel(car);
      car.best0100 = Math.min(car.best0100 ?? 99, accel.t0100);
      this.commit();
      return { res: { ok: true, msg: '' }, accel };
    }
    const lap = perf.lap(car);
    car.bestLap = Math.min(car.bestLap ?? 9999, lap.time);
    this.commit();
    return { res: { ok: true, msg: '' }, lap };
  }

  sellCar(uid: string): ActionResult {
    const car = this.car(uid);
    if (!car) return this.fail('Fahrzeug nicht gefunden.');
    if (car.owner !== 'player') return this.fail('Kundenfahrzeuge kannst du nicht verkaufen.');
    if (this.state.contracts.some((c) => c.status === 'active' && c.carUid === uid)) return this.fail('Dieses Auto ist für einen Auftrag reserviert.');
    const offer = this.saleOffer(car);
    const profit = offer - car.purchasePrice - car.invested;
    this.earn(offer, `Verkauf ${this.carName(car)}`);
    this.state.cars = this.state.cars.filter((c) => c.uid !== uid);
    if (this.state.activeCarUid === uid) this.state.activeCarUid = this.state.cars[0]?.uid ?? null;
    this.state.stats.carsSold++;
    this.state.stats.profit += profit;
    const rep = Math.round(Math.min(35, BALANCE.saleRepBase + Math.max(0, profit) / BALANCE.saleRepPerEuro + (perf.stats(car).avgCondition > 0.9 ? BALANCE.saleRepTopCondition : 0)));
    this.addRep(rep);
    this.emit('fx', { type: 'sell', amount: offer });
    return this.ok(`Verkauft für ${formatMoney(offer)} – ${profit >= 0 ? 'Gewinn' : 'Verlust'} ${formatMoney(Math.abs(profit))}, +${rep} Reputation.`);
  }

  acceptContract(id: string): ActionResult {
    const c = this.state.contracts.find((x) => x.id === id);
    if (!c || c.status !== 'offer') return this.fail('Auftrag nicht verfügbar.');
    if (this.activeContracts().length >= BALANCE.maxActiveContracts) return this.fail(`Maximal ${BALANCE.maxActiveContracts} aktive Aufträge.`);
    if (c.type === 'customer') {
      if (this.state.cars.length >= this.capacity) return this.fail('Kein Stellplatz für das Kundenfahrzeug frei.');
      const car = c.customerCar!;
      car.uid = this.uid('k');
      car.contractId = c.id;
      car.acquiredDay = this.state.day;
      this.state.cars.push(car);
      c.carUid = car.uid;
      c.customerCar = undefined;
      this.state.activeCarUid = car.uid;
    }
    c.status = 'active';
    c.deadlineDay = this.state.day + c.durationDays;
    this.emit('fx', { type: 'contract' });
    return this.ok(`Auftrag angenommen: ${c.title}. Frist: Tag ${c.deadlineDay}.`);
  }

  contractCheck(c: Contract, car: OwnedCar) {
    const service = c.type === 'customer' && c.req.minPowerPS === undefined && c.req.max0100S === undefined && c.req.maxLapS === undefined;
    return checkRequirements(car, c.req, service);
  }

  completeContract(id: string, carUid?: string): ActionResult {
    const c = this.state.contracts.find((x) => x.id === id);
    if (!c || c.status !== 'active') return this.fail('Auftrag nicht aktiv.');
    const uid = c.type === 'customer' ? c.carUid! : carUid;
    const car = uid ? this.car(uid) : undefined;
    if (!car) return this.fail('Wähle ein Fahrzeug für die Übergabe.');
    if (c.type === 'deliver' && car.owner !== 'player') return this.fail('Nur eigene Fahrzeuge können geliefert werden.');
    const checks = this.contractCheck(c, car);
    if (!checks.every((x) => x.ok)) return this.fail('Anforderungen noch nicht erfüllt.');
    this.earn(c.reward, `Auftrag: ${c.title} (${c.client})`);
    if (c.type === 'deliver') {
      this.state.stats.profit += c.reward - car.purchasePrice - car.invested;
      this.state.stats.carsSold++;
    }
    this.state.cars = this.state.cars.filter((x) => x.uid !== car.uid);
    if (this.state.activeCarUid === car.uid) this.state.activeCarUid = this.state.cars[0]?.uid ?? null;
    c.status = 'done';
    this.state.stats.contractsDone++;
    this.addRep(c.repReward);
    this.emit('fx', { type: 'sell', amount: c.reward });
    return this.ok(`Auftrag erfüllt! +${formatMoney(c.reward)}, +${c.repReward} Reputation.`);
  }

  abandonContract(id: string): ActionResult {
    const c = this.state.contracts.find((x) => x.id === id);
    if (!c || c.status !== 'active') return this.fail('Auftrag nicht aktiv.');
    this.failContract(c);
    return this.ok('Auftrag abgebrochen.', 'info');
  }

  private failContract(c: Contract) {
    c.status = 'failed';
    if (c.type === 'customer' && c.carUid) {
      this.state.cars = this.state.cars.filter((x) => x.uid !== c.carUid);
      if (this.state.activeCarUid === c.carUid) this.state.activeCarUid = this.state.cars[0]?.uid ?? null;
    }
    this.addRep(-BALANCE.contractFailRepPenalty);
    this.emit('toast', { text: `Auftrag „${c.title}“ gescheitert: −${BALANCE.contractFailRepPenalty} Reputation.`, kind: 'warn' });
  }

  buyUpgrade(id: UpgradeId): ActionResult {
    const def = UPGRADE_BY_ID[id];
    const lvl = this.state.upgrades[id];
    if (lvl >= def.levels.length) return this.fail('Bereits voll ausgebaut.');
    const next = def.levels[lvl];
    if (this.level < next.repLevel) return this.fail(`Benötigt Reputationslevel ${next.repLevel}.`);
    const err = this.needMoney(next.price);
    if (err) return err;
    this.spend(next.price, `Ausbau: ${def.name}`);
    this.state.upgrades[id] = lvl + 1;
    this.addRep(5);
    this.emit('fx', { type: 'upgrade', amount: -next.price, data: id });
    return this.ok(`${def.name} ${def.levels.length > 1 ? `Stufe ${lvl + 1} ` : ''}ausgebaut!`);
  }

  endDay(): ActionResult {
    const s = this.state;
    const upkeep = this.upkeep;
    this.spend(upkeep, 'Miete & Betriebskosten');
    if (s.money < 0) {
      const interest = Math.round(-s.money * 0.01);
      if (interest > 0) this.spend(interest, 'Dispozinsen');
    }
    s.day++;
    s.hoursUsed = 0;
    for (const c of s.contracts) {
      if (c.status === 'active' && s.day > c.deadlineDay) this.failContract(c);
    }
    s.contracts = s.contracts.filter((c) => (c.status === 'offer' && c.offerExpiresDay >= s.day) || c.status === 'active');
    this.refreshMarket();
    this.refreshContracts();
    s.history.push({ day: s.day, money: s.money });
    if (s.history.length > 120) s.history.shift();
    this.emit('fx', { type: 'day', amount: -upkeep });
    return this.ok(`Tag ${s.day} beginnt. Betriebskosten: ${formatMoney(upkeep)}.`, 'info');
  }

  refreshMarket() {
    const s = this.state;
    s.market = s.market.filter((l) => l.expiresDay >= s.day);
    const size = marketSize(this.level);
    while (s.market.length < size) s.market.push(generateListing(this.rng, this.uid('m'), s.day, this.level));
  }

  refreshContracts() {
    const s = this.state;
    const offers = s.contracts.filter((c) => c.status === 'offer').length;
    const target = BALANCE.contractOffersBase + Math.floor(this.level / 2);
    for (let i = offers; i < target; i++) s.contracts.push(generateContract(this.rng, this.uid('a'), s.day, this.level));
  }

  /** Alle Fahrzeuge, die für einen Liefer-Auftrag infrage kommen */
  playerCars(): OwnedCar[] {
    return this.state.cars.filter((c) => c.owner === 'player');
  }
}
