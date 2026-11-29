import { useEffect, useRef } from 'react';
import { coverUrl } from '../../lib/utils';

/*
 * The DNF send-off, drawn on a canvas:
 *  - an organic (noise-shaped) burn front eats the cover from the bottom, leaving
 *    scorched paper, a charred band and a white-hot glowing rim;
 *  - fire is hundreds of soft particles spawned along that rim, blended additively
 *    and swayed by turbulence, with smoke, sparks and a warm glow.
 * Purely visual.
 */
const W = 150; // book
const H = 225;
const CW = 420; // canvas (room for flames, smoke and glow)
const CH = 560;
const BX = (CW - W) / 2;
const BY = 235;
const GW = 100; // burn-mask resolution
const GH = 150;

const IGNITE = 0.35; // seconds
const BURNT = 2.85;
export const BURN_SECONDS = 3.6;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const rand = (a, b) => a + Math.random() * (b - a);

/** Smooth fractal value noise in [0, 1]. */
function makeNoise(w, h) {
  const layer = (cell) => {
    const cols = Math.ceil(w / cell) + 2;
    const rows = Math.ceil(h / cell) + 2;
    const g = Array.from({ length: cols * rows }, Math.random);
    return (x, y) => {
      const gx = x / cell; const gy = y / cell;
      const x0 = Math.floor(gx); const y0 = Math.floor(gy);
      const fx = gx - x0; const fy = gy - y0;
      const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
      const at = (i, j) => g[j * cols + i];
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return top + (bottom - top) * sy;
    };
  };
  const layers = [[layer(34), 0.55], [layer(14), 0.28], [layer(6), 0.12], [layer(3), 0.05]];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) out[y * w + x] = layers.reduce((s, [fn, amp]) => s + fn(x, y) * amp, 0);
  return out;
}

/** A soft round sprite, used for flames, glow and smoke. */
function sprite(inner, outer, size = 64) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.45, outer);
  grad.addColorStop(1, outer.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function drawFallbackCover(g, w, h, title) {
  g.fillStyle = '#684f48'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c3a69a'; g.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
  g.fillStyle = '#f9e7c7'; g.textAlign = 'center'; g.font = `600 ${Math.round(w * 0.11)}px "Cormorant Garamond", serif`;
  const words = String(title || '').split(' ');
  const lines = [''];
  for (const word of words) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (g.measureText(next).width > w * 0.72 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
  }
  lines.slice(0, 6).forEach((l, i) => g.fillText(l, w / 2, h * 0.38 + i * w * 0.13));
}

function startFire(canvas, book) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = CW * dpr; canvas.height = CH * dpr;
  const ctx = canvas.getContext('2d');

  const noise = makeNoise(GW, GH);
  const cover = makeCanvas(W * dpr, H * dpr);
  const coverCtx = cover.getContext('2d');
  coverCtx.scale(dpr, dpr);
  drawFallbackCover(coverCtx, W, H, book.title);
  if (book.coverId) {
    const img = new Image();
    img.onload = () => { if (img.naturalWidth > 10) coverCtx.drawImage(img, 0, 0, W, H); };
    img.src = coverUrl(book.coverId, 'M');
  }

  const bookLayer = makeCanvas(W * dpr, H * dpr);
  const bookCtx = bookLayer.getContext('2d');
  const maskC = makeCanvas(GW, GH); const charC = makeCanvas(GW, GH); const glowC = makeCanvas(GW, GH);
  const maskCtx = maskC.getContext('2d'); const charCtx = charC.getContext('2d'); const glowCtx = glowC.getContext('2d');
  const mask = maskCtx.createImageData(GW, GH); const char = charCtx.createImageData(GW, GH); const glow = glowCtx.createImageData(GW, GH);

  // flame colours from hottest to coolest
  const FIRE = [
    sprite('rgba(255,214,130,0.75)', 'rgba(255,150,40,0.30)'),
    sprite('rgba(255,140,28,0.72)', 'rgba(230,80,8,0.28)'),
    sprite('rgba(224,70,8,0.62)', 'rgba(160,30,4,0.24)'),
    sprite('rgba(140,28,6,0.42)', 'rgba(70,12,4,0.16)'),
  ];
  const SMOKE = sprite('rgba(70,58,54,0.55)', 'rgba(60,50,47,0.28)');
  const HALO = sprite('rgba(255,150,55,0.55)', 'rgba(255,110,25,0.16)', 256);

  const flames = []; const sparks = []; const smoke = [];
  let rim = [];
  let raf = 0;
  let start = null;
  let last = null;
  let carry = 0;

  const paintBurn = (front) => {
    rim = [];
    for (let y = 0; y < GH; y += 1) {
      const fromBottom = 1 - y / (GH - 1);
      for (let x = 0; x < GW; x += 1) {
        const k = y * GW + x;
        const i = k * 4;
        const d = fromBottom * 0.78 + noise[k] * 0.55 - front; // < 0 means already burnt away
        mask.data[i + 3] = d < 0 ? 255 : d < 0.012 ? Math.round(255 * (1 - d / 0.012)) : 0;
        // scorch (brown) → char (near black) as the front approaches
        if (d >= 0 && d < 0.24) {
          const t = d / 0.24;
          const dark = t < 0.4;
          char.data[i] = dark ? 18 + 60 * t : 70; char.data[i + 1] = dark ? 9 + 25 * t : 34; char.data[i + 2] = dark ? 6 + 12 * t : 14;
          char.data[i + 3] = Math.round(255 * clamp(1.25 - t * 1.25));
        } else char.data[i + 3] = 0;
        // white-hot rim fading through orange to deep red, speckled with hot spots
        if (d >= -0.004 && d < 0.07) {
          const t = clamp(d / 0.07);
          const speck = 0.65 + 0.7 * noise[(k * 7 + 13) % noise.length];
          glow.data[i] = 255; glow.data[i + 1] = Math.round(175 * (1 - t) ** 1.8 + 30); glow.data[i + 2] = Math.round(70 * (1 - t) ** 5);
          glow.data[i + 3] = Math.round(255 * clamp((1 - t) ** 1.5 * speck));
          if (d < 0.025) rim.push(k);
        } else glow.data[i + 3] = 0;
      }
    }
    maskCtx.putImageData(mask, 0, 0); charCtx.putImageData(char, 0, 0); glowCtx.putImageData(glow, 0, 0);
  };

  const frame = (now) => {
    if (start === null) { start = now; last = now; }
    const t = (now - start) / 1000;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    const progress = clamp((t - IGNITE) / (BURNT - IGNITE));
    const eased = progress * progress * (3 - 2 * progress) * 0.35 + progress * 0.65;
    const front = -0.04 + eased * 1.42;
    paintBurn(t < IGNITE ? -1 : front);
    const heat = clamp((t - IGNITE) / 0.5) * clamp((BURN_SECONDS - 0.25 - t) / 0.7);

    // spawn along the burning rim
    if (rim.length && t > IGNITE) {
      carry += dt * 520 * clamp(rim.length / 160, 0.35, 1.5);
      while (carry >= 1) {
        carry -= 1;
        const k = rim[(Math.random() * rim.length) | 0];
        const x = BX + ((k % GW) / GW) * W + rand(-3, 3);
        const y = BY + (((k / GW) | 0) / GH) * H + rand(-2, 3);
        // flare: slow waves along the rim make some places burn high and others low
        const flare = clamp(0.5 + 0.7 * Math.sin(x * 0.07 + t * 5.3) * Math.sin(x * 0.031 - t * 3.1));
        const tall = Math.random() < 0.1 + flare * 0.3;
        flames.push({ x, y, vx: rand(-7, 7), vy: -rand(tall ? 120 : 30, tall ? 150 + flare * 150 : 90), age: 0, life: rand(0.3, tall ? 0.95 : 0.55), r: rand(4, tall ? 10 : 13), seed: rand(0, 100) });
        if (Math.random() < 0.05) sparks.push({ x, y, px: x, py: y, vx: rand(-55, 55), vy: -rand(70, 230), age: 0, life: rand(0.6, 1.5), r: rand(0.6, 1.7), seed: rand(0, 100) });
        if (Math.random() < 0.035) smoke.push({ x, y: y - rand(30, 70), vx: rand(-12, 12), vy: -rand(30, 62), age: 0, life: rand(1, 1.9), r: rand(14, 26) });
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    const edgeY = BY + H * (1 - clamp(eased));

    // warm glow behind everything, flickering
    const flicker = 0.86 + 0.09 * Math.sin(t * 23) + 0.05 * Math.sin(t * 51 + 1.7);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = heat * flicker;
    ctx.drawImage(HALO, CW / 2 - 210, edgeY - 210, 420, 380);

    // smoke
    for (let i = smoke.length - 1; i >= 0; i -= 1) {
      const p = smoke[i];
      p.age += dt;
      if (p.age > p.life) { smoke.splice(i, 1); continue; }
      const a = p.age / p.life;
      p.x += (p.vx + Math.sin(p.age * 2.4 + p.r) * 12) * dt; p.y += p.vy * dt;
      const r = p.r * (1 + a * 1.9);
      ctx.globalAlpha = Math.sin(a * Math.PI) * 0.38;
      ctx.drawImage(SMOKE, p.x - r, p.y - r, r * 2, r * 2);
    }

    // the book: cover → scorch and char → burnt-away holes
    bookCtx.globalCompositeOperation = 'source-over';
    bookCtx.clearRect(0, 0, bookLayer.width, bookLayer.height);
    bookCtx.drawImage(cover, 0, 0);
    bookCtx.fillStyle = `rgba(40,16,6,${0.34 * clamp(progress * 1.5)})`; // the whole cover darkens with heat
    bookCtx.fillRect(0, 0, bookLayer.width, bookLayer.height);
    bookCtx.drawImage(charC, 0, 0, bookLayer.width, bookLayer.height);
    bookCtx.globalCompositeOperation = 'destination-out';
    bookCtx.drawImage(maskC, 0, 0, bookLayer.width, bookLayer.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    ctx.drawImage(bookLayer, BX, BY, W, H);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

    // glowing rim: once crisp, once blurred for bloom
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(heat * 1.2);
    ctx.drawImage(glowC, BX, BY, W, H);
    ctx.globalAlpha = clamp(heat * 0.55);
    ctx.filter = 'blur(9px)';
    ctx.drawImage(glowC, BX, BY, W, H);
    ctx.filter = 'none';

    // flames
    for (let i = flames.length - 1; i >= 0; i -= 1) {
      const p = flames[i];
      p.age += dt;
      if (p.age > p.life) { flames.splice(i, 1); continue; }
      const a = p.age / p.life;
      const sway = Math.sin(p.y * 0.045 + t * 7 + p.seed * 0.15) * 34 + Math.sin(p.y * 0.11 - t * 11) * 16;
      p.x += (p.vx + sway) * dt; p.y += p.vy * dt; p.vy -= 55 * dt;
      const r = p.r * (1 - a * 0.72);
      const img = FIRE[Math.min(3, (a * 4.2) | 0)];
      const alpha = Math.min(1, p.age / 0.07) * (1 - a) ** 0.8 * clamp(heat * 1.35);
      // painted once (so flames stay orange over pale covers), then added for the glow
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.3;
      ctx.drawImage(img, p.x - r * 0.85, p.y - r * 3, r * 1.7, r * 4.4); // stretched into tongues of flame
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.3;
      ctx.drawImage(img, p.x - r * 0.85, p.y - r * 3, r * 1.7, r * 4.4);
    }

    // sparks, drawn as short streaks
    ctx.lineCap = 'round';
    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const p = sparks[i];
      p.age += dt;
      if (p.age > p.life) { sparks.splice(i, 1); continue; }
      p.px = p.x; p.py = p.y;
      p.vx += Math.sin(p.age * 9 + p.seed) * 160 * dt; p.vy += 38 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = (1 - p.age / p.life) * (0.6 + 0.4 * Math.sin(p.age * 40 + p.seed));
      ctx.strokeStyle = '#ffc267'; ctx.lineWidth = p.r;
      ctx.beginPath(); ctx.moveTo(p.px - p.vx * 0.012, p.py - p.vy * 0.012); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (t < BURN_SECONDS) raf = requestAnimationFrame(frame);
  };

  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

export default function BurningBook({ book }) {
  const ref = useRef(null);
  useEffect(() => startFire(ref.current, book), [book]);
  return (
    <div className="relative" style={{ width: W, height: H }}>
      <canvas ref={ref} aria-hidden className="absolute max-w-none" style={{ width: CW, height: CH, left: -BX, top: -BY }} />
    </div>
  );
}
