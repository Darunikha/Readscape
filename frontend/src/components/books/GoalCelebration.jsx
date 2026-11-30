import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bow, Sparkle } from '../decor/Decor';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { pluralize } from '../../lib/utils';

// Palette colours and their tints, so the party still looks like Readscape.
const COLORS = ['#684f48', '#c3a69a', '#d6e9ed', '#93a8ad', '#f9e7c7', '#e3c38c', '#fefaf3', '#b98a5c', '#e8a9a0'];
const RAIN_SECONDS = 3.2;
const SHOW_MS = 8000;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[(Math.random() * list.length) | 0];

function piece(x, y, vx, vy) {
  const shape = Math.random() < 0.62 ? 'paper' : Math.random() < 0.55 ? 'ribbon' : Math.random() < 0.6 ? 'dot' : 'star';
  return { x, y, vx, vy, shape, color: pick(COLORS), w: rand(7, 13), h: rand(10, 17), angle: rand(0, 6.28), spin: rand(-7, 7), flip: rand(0, 6.28), flipSpeed: rand(5, 13), sway: rand(0, 6.28) };
}

/** Confetti: two cannons from the bottom corners, then a gentle shower from above. */
function startConfetti(canvas) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = 0; let h = 0;
  const resize = () => { w = window.innerWidth; h = window.innerHeight; canvas.width = w * dpr; canvas.height = h * dpr; };
  resize();
  window.addEventListener('resize', resize);

  const pieces = [];
  const cannon = (fromLeft, count) => {
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0.95, 1.38); // radians above the horizon
      const speed = rand(0.55, 1.25) * Math.sqrt(2 * 900 * h) ;
      pieces.push(piece(fromLeft ? -10 : w + 10, h + 10, Math.cos(angle) * speed * (fromLeft ? 1 : -1), -Math.sin(angle) * speed));
    }
  };
  cannon(true, 110);
  cannon(false, 110);
  const second = setTimeout(() => { cannon(true, 60); cannon(false, 60); }, 900);

  let raf = 0; let start = null; let last = null; let carry = 0;
  const frame = (now) => {
    if (start === null) { start = now; last = now; }
    const t = (now - start) / 1000;
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (t < RAIN_SECONDS) {
      carry += dt * 90;
      while (carry >= 1) { carry -= 1; pieces.push(piece(rand(0, w), -20, rand(-40, 40), rand(40, 160))); }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (let i = pieces.length - 1; i >= 0; i -= 1) {
      const p = pieces[i];
      p.vy += 900 * dt;
      p.vx *= 1 - 1.4 * dt; // air drag
      p.vy = Math.min(p.vy, p.vy > 0 ? 190 + p.h * 6 : p.vy); // paper floats down slowly
      if (p.vy < 0) p.vy *= 1 - 1.1 * dt;
      p.sway += dt * 3;
      p.x += (p.vx + Math.sin(p.sway) * 38) * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      p.flip += p.flipSpeed * dt;
      if (p.y > h + 40 && p.vy > 0) { pieces.splice(i, 1); continue; }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1, Math.cos(p.flip) || 0.05); // tumbling
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      ctx.shadowColor = 'rgba(70,40,20,0.25)';
      ctx.shadowBlur = 3;
      if (p.shape === 'paper') ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      else if (p.shape === 'dot') { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.29); ctx.fill(); }
      else if (p.shape === 'ribbon') {
        ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-p.h, 0);
        ctx.bezierCurveTo(-p.h / 2, -p.w, p.h / 2, p.w, p.h, 0); ctx.stroke();
      } else {
        const r = p.w * 0.8; ctx.beginPath(); ctx.moveTo(0, -r);
        [[r * 0.25, -r * 0.25], [r, 0], [r * 0.25, r * 0.25], [0, r], [-r * 0.25, r * 0.25], [-r, 0], [-r * 0.25, -r * 0.25]].forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    if (t < RAIN_SECONDS || pieces.length) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); clearTimeout(second); window.removeEventListener('resize', resize); };
}

function Party({ goal, onClose }) {
  const canvas = useRef(null);

  useEffect(() => {
    let reduced = false;
    try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
    const stop = reduced ? undefined : startConfetti(canvas.current);
    const timer = setTimeout(onClose, SHOW_MS);
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => { stop?.(); clearTimeout(timer); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-6">
      <div className="absolute inset-0 animate-fade bg-cocoa-900/35" onClick={onClose} aria-hidden />
      <div role="alertdialog" aria-label="Reading goal reached" className="relative z-10 w-full max-w-sm animate-pop rounded-3xl border border-cocoa/10 bg-oat-50 px-8 py-9 text-center shadow-lift">
        <Bow className="mx-auto h-16 w-24 animate-sway" fill="#F9E7C7" />
        <Sparkle className="absolute top-8 left-9 size-4 animate-pulse" />
        <Sparkle className="absolute top-16 right-9 size-3 animate-pulse [animation-delay:350ms]" color="#93A8AD" />
        <p className="eyebrow mt-4">Goal reached</p>
        <h2 className="mt-1 text-[40px] leading-none">You did it!</h2>
        <p className="mt-3 text-[16px] text-cocoa-600">
          You’ve read <strong className="font-semibold text-cocoa">{pluralize(goal.completed, 'book')}</strong> in {goal.year} and reached your goal of {goal.target}. What a lovely year of reading.
        </p>
        <button type="button" autoFocus onClick={onClose} className="btn-primary mt-6">Hooray!</button>
      </div>
      <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-20 size-full" />
    </div>,
    document.body,
  );
}

/**
 * Watches this year's reading challenge and throws a party the moment it goes
 * from "not yet" to "reached". `version` changes whenever shelves or the goal do.
 */
export default function GoalCelebration({ version }) {
  const { user } = useAuth();
  const [party, setParty] = useState(null);
  const seen = useRef(null); // { userId, year, reached }

  useEffect(() => {
    if (!user) { seen.current = null; setParty(null); return undefined; }
    let current = true;
    api.get('/challenge').then(({ challenge }) => {
      if (!current) return;
      const reached = Boolean(challenge.target) && challenge.completed >= challenge.target;
      const before = seen.current;
      // The first look only sets the baseline, so a goal met earlier doesn't replay on every visit.
      if (reached && before && before.userId === user._id && before.year === challenge.year && !before.reached) setParty(challenge);
      seen.current = { userId: user._id, year: challenge.year, reached };
    }).catch(() => {});
    return () => { current = false; };
  }, [user, version]);

  const close = useRef(() => setParty(null)).current;
  return party ? <Party goal={party} onClose={close} /> : null;
}
