import * as THREE from 'three';

export interface LiverySpec {
  primary: string;
  secondary: string;
  accent: string;
  number: string;
  code: string;
  teamName: string;
}

export const DEFAULT_LIVERY: LiverySpec = {
  primary: '#20110f',
  secondary: '#0b0b0d',
  accent: '#ff2d1c',
  number: '01',
  code: 'PIT',
  teamName: 'PITLANE CONCEPT',
};

/**
 * Livery decal painted in a 2D canvas, then uploaded as a texture.
 * Keeping this out of geometry means a team switch is a texture swap, not a
 * rebuild of the entire car.
 */
export function createLiveryTexture(spec: LiverySpec, side: 'top' | 'side' = 'top'): THREE.CanvasTexture {
  const width = side === 'top' ? 1024 : 512;
  const height = side === 'top' ? 512 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  // Transparent base: only the graphics are painted, so the decal reads as
  // livery applied to the bodywork instead of a pasted panel.
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = spec.primary;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, height * 0.1, width, height * 0.8);
  ctx.globalAlpha = 1;

  // Carbon weave: fine diagonal hatching reads as texture at grazing angles.
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let x = -height; x < width; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + height, height);
    ctx.stroke();
  }

  // Accent flash
  ctx.fillStyle = spec.accent;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.62);
  ctx.lineTo(width * 0.72, 0);
  ctx.lineTo(width * 0.86, 0);
  ctx.lineTo(width * 0.14, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = spec.secondary;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, height * 0.9, width, height * 0.1);
  ctx.globalAlpha = 1;

  // Race number
  ctx.fillStyle = '#f7f7f4';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${Math.round(height * 0.52)}px "Archivo Variable", Arial, sans-serif`;
  ctx.fillText(spec.number, width * 0.96, height * 0.6);

  // Team / code lettering
  ctx.fillStyle = 'rgba(247,247,244,0.82)';
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.round(height * 0.11)}px "JetBrains Mono Variable", monospace`;
  ctx.fillText(spec.code.toUpperCase(), width * 0.05, height * 0.94);
  ctx.font = `500 ${Math.round(height * 0.06)}px "JetBrains Mono Variable", monospace`;
  ctx.fillStyle = 'rgba(247,247,244,0.55)';
  ctx.fillText(spec.teamName.toUpperCase(), width * 0.05, height * 0.11);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Soft elliptical light pool drawn under the car for a showroom floor. */
export function createPoolTexture(tint = 'rgba(255,236,214,0.85)'): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.5);
  gradient.addColorStop(0, tint);
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
