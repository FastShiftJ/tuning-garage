import './ui/styles.css';
import { audio } from './audio/audio';
import { GarageView } from './scene/garageView';
import { detectQuality, Stage } from './scene/stage';
import { loadSettings, saveSlot } from './save/storage';
import { Game } from './sim/game';
import { App } from './ui/app';
import { carPanel } from './ui/panels/car';
import { contractsPanel } from './ui/panels/contracts';
import { dashboardPanel } from './ui/panels/dashboard';
import { dynoPanel } from './ui/panels/dyno';
import { marketPanel } from './ui/panels/market';
import { paintPanel } from './ui/panels/paint';
import { photoPanel } from './ui/panels/photo';
import { systemPanel } from './ui/panels/system';
import { trackPanel } from './ui/panels/track';
import { upgradesPanel } from './ui/panels/upgrades';
import { showStartScreen } from './ui/startScreen';
import { Tutorial } from './ui/tutorial';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

async function boot() {
  const boot = document.getElementById('boot')!;
  if (!hasWebGL()) {
    boot.innerHTML = '<div><b>Tuning <span>Garage</span></b>Dein Browser unterstützt kein WebGL.</div>';
    return;
  }
  const settings = loadSettings();
  document.body.classList.toggle('reduced', settings.reducedMotion);
  audio.volumes = { master: settings.master, sfx: settings.sfx, engine: settings.engine };
  const quality = settings.quality === 'auto' ? detectQuality() : settings.quality;
  const stage = new Stage(document.getElementById('scene')!, quality);

  // Hintergrund-Szene für den Startbildschirm (wird nicht gespeichert)
  const preview = new Game(Game.newState(7));
  const view = new GarageView(stage, preview);
  stage.start();
  stage.camera.position.set(7.5, 2.2, 6.5);
  let orbit = 0;
  const spin = () => {
    orbit += 0.0012;
    stage.controls.target.set(0, 0.8, -1.6);
    stage.camera.position.set(Math.sin(orbit + 0.8) * 8, 2.4, -1.6 + Math.cos(orbit + 0.8) * 8);
  };
  stage.onFrame(() => startOpen && spin());
  let startOpen = true;
  boot.style.opacity = '0';
  setTimeout(() => boot.remove(), 500);

  const { slot, state } = await showStartScreen(document.getElementById('ui')!);
  startOpen = false;
  const game = new Game(state);
  view.setGame(game);
  view.focusActive();
  saveSlot(slot, game.state);

  const app = new App(game, stage, view, settings, slot, [dashboardPanel, marketPanel, carPanel, dynoPanel, trackPanel, contractsPanel, upgradesPanel, paintPanel, photoPanel, systemPanel], () => location.reload());
  audio.setVolumes({ master: settings.master, sfx: settings.sfx, engine: settings.engine });
  app.open('dashboard');
  new Tutorial(app);
  (window as unknown as { tg: unknown }).tg = { game, app, stage, view };
}

void boot();
