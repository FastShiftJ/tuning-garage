import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Polierter Beton mit Flecken und Fugen */
export function concreteTextures(size = 1024): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, g] = canvas(size, size);
  g.fillStyle = '#5b5d61';
  g.fillRect(0, 0, size, size);
  // weiche Flecken
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 20 + Math.random() * 120;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const l = Math.random() < 0.5 ? 255 : 0;
    grad.addColorStop(0, `rgba(${l},${l},${l},${0.03 + Math.random() * 0.04})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Körnung
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  // Ölflecken
  for (let i = 0; i < 6; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 15 + Math.random() * 45;
    g.fillStyle = 'rgba(20,18,15,0.25)';
    g.beginPath();
    g.ellipse(x, y, r, r * (0.5 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Dehnungsfugen
  g.strokeStyle = 'rgba(25,25,28,0.7)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 1.5); g.lineTo(size, 1.5);
  g.moveTo(1.5, 0); g.lineTo(1.5, size);
  g.stroke();

  const [rc, rg] = canvas(256, 256);
  rg.fillStyle = '#808080';
  rg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    const v = 90 + Math.random() * 90;
    rg.fillStyle = `rgba(${v},${v},${v},0.25)`;
    const s = 4 + Math.random() * 30;
    rg.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  return { map: tex(c, 4), rough: tex(rc, 6, false) };
}

/** Lochwand für die Werkzeugwand */
export function pegboardTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#2a2c30';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#111214';
  for (let y = 8; y < 256; y += 16) for (let x = 8; x < 256; x += 16) {
    g.beginPath();
    g.arc(x, y, 2.6, 0, Math.PI * 2);
    g.fill();
  }
  const t = tex(c, 1);
  return t;
}

export function carbonTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
    const odd = ((x + y) / 8) % 2 === 0;
    const grad = g.createLinearGradient(x, y, odd ? x + 8 : x, odd ? y : y + 8);
    grad.addColorStop(0, '#1a1a1c');
    grad.addColorStop(0.5, '#3a3b3f');
    grad.addColorStop(1, '#141416');
    g.fillStyle = grad;
    g.fillRect(x, y, 8, 8);
  }
  return tex(c, 6);
}

/** Wandschild mit Neon-Schriftzug */
export function signTexture(text: string, sub: string): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 256);
  g.clearRect(0, 0, 1024, 256);
  g.font = '700 120px "SF Pro Display", "Inter", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#ff7a1a';
  g.shadowBlur = 30;
  g.fillStyle = '#ffb27a';
  g.fillText(text, 512, 110);
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff';
  g.fillText(text, 512, 110);
  g.font = '500 40px "SF Pro Display", "Inter", system-ui, sans-serif';
  g.fillStyle = '#ff9a50';
  g.fillText(sub, 512, 205);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Weicher Kontaktschatten unter Fahrzeugen */
export function shadowBlobTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  const grad = g.createRadialGradient(64, 128, 10, 64, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.scale(1, 1);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  g.restore();
  return new THREE.CanvasTexture(c);
}

export function shutterTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 256);
  for (let y = 0; y < 256; y += 16) {
    const grad = g.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0, '#5a5d63');
    grad.addColorStop(0.5, '#7b7f86');
    grad.addColorStop(1, '#3e4146');
    g.fillStyle = grad;
    g.fillRect(0, y, 64, 16);
  }
  return tex(c, 1);
}

export function tireSidewallTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#151516';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#242426';
  g.lineWidth = 3;
  for (let r = 70; r < 128; r += 9) {
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.font = 'bold 18px sans-serif';
  g.fillStyle = '#4a4a4d';
  g.textAlign = 'center';
  for (let i = 0; i < 2; i++) {
    g.save();
    g.translate(128, 128);
    g.rotate(i * Math.PI);
    g.fillText('PERFORMANCE', 0, -104);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
