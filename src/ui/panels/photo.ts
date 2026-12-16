import type { App, PanelDef } from '../app';
import { h, icon, ICONS } from '../dom';

let bar: HTMLElement | null = null;

/** Fotomodus: UI ausblenden, Kamerawinkel, Tiefenunschärfe (BokehPass), Belichtung, Screenshot. */
export const photoPanel: PanelDef = {
  id: 'photo',
  title: 'Fotomodus',
  icon: ICONS.photo,
  render() {
    return h('div');
  },
  enter(app: App) {
    document.body.classList.add('photo');
    const st = app.stage;
    const view = app.view;
    const state = { dof: true, aperture: 3, blur: 1.2, exposure: 1, autoFocus: true, focus: 6 };
    const prevMin = st.controls.minDistance;
    st.controls.minDistance = 0.8;
    const applyDof = () => {
      const target = view.activePosition();
      if (state.autoFocus) state.focus = st.camera.position.distanceTo(target.setY(target.y + 0.6));
      st.setDof(state.dof, state.focus, state.aperture * 0.0015, state.blur * 0.01);
      st.renderer.toneMappingExposure = state.exposure;
    };
    applyDof();
    const onChange = () => state.autoFocus && applyDof();
    st.controls.addEventListener('change', onChange);
    view.focusActive();

    const slider = (label: string, min: number, max: number, step: number, val: number, on: (v: number) => void) =>
      h('label', null, label, h('input', { type: 'range', min, max, step, value: val, oninput: (e: Event) => { on(Number((e.target as HTMLInputElement).value)); applyDof(); } }));

    const angles = view.photoAngles();
    bar = h('div.photobar.glass', null,
      h('div.row', null,
        h('b', null, 'Fotomodus'),
        h('span.muted.small', null, 'Ziehen zum Drehen · Zwei Finger/Rechtsklick zum Verschieben'),
        h('span.spacer'),
        h('button.btn.small', { onclick: () => app.close() }, icon(ICONS.close, 15), 'Beenden')),
      h('div.row', null, h('div.seg', null, ...angles.map((a) => h('button', { onclick: () => { st.flyTo(a.pos, a.target, 1.0); setTimeout(applyDof, 1050); } }, a.name)))),
      h('div.row', null,
        h('label', null, h('button.switch.on', { 'aria-label': 'Tiefenunschärfe', onclick: (e: Event) => { state.dof = !state.dof; (e.currentTarget as HTMLElement).classList.toggle('on', state.dof); applyDof(); } }), 'Tiefenunschärfe'),
        slider('Blende', 0.5, 8, 0.1, state.aperture, (v) => (state.aperture = v)),
        slider('Max. Unschärfe', 0.3, 3, 0.1, state.blur, (v) => (state.blur = v)),
        slider('Fokus', 1, 20, 0.1, state.focus, (v) => { state.autoFocus = false; state.focus = v; }),
        h('button.btn.small', { onclick: () => { state.autoFocus = true; applyDof(); } }, 'Autofokus'),
        slider('Belichtung', 0.5, 1.8, 0.05, state.exposure, (v) => (state.exposure = v)),
        h('span.spacer'),
        h('button.btn.primary', {
          onclick: () => {
            const url = st.capture();
            const a = document.createElement('a');
            a.href = url;
            a.download = `tuning-garage-${Date.now()}.png`;
            a.click();
            app.toast('Foto gespeichert.', 'success');
          },
        }, icon(ICONS.camera, 17), 'Foto aufnehmen')),
    );
    app.root.append(bar);
    (photoPanel as PanelDef & { cleanup?: () => void }).cleanup = () => {
      st.controls.removeEventListener('change', onChange);
      st.controls.minDistance = prevMin;
    };
  },
  leave(app: App) {
    document.body.classList.remove('photo');
    bar?.remove();
    bar = null;
    app.stage.setDof(false);
    app.stage.renderer.toneMappingExposure = 1;
    (photoPanel as PanelDef & { cleanup?: () => void }).cleanup?.();
    app.view.focusActive();
  },
};
