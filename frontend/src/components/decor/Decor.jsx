/*
 * Hand-drawn style decorative SVGs (bows, botanical sprigs, book stacks).
 * They only use palette colours, and are aria-hidden.
 */
import { cn } from '../../lib/utils';

const C = {
  cocoa: '#684F48',
  cocoaLight: '#C3A69A',
  rose: '#ECDFD9',
  mist: '#D6E9ED',
  mistDeep: '#A9CAD2',
  silver: '#93A8AD',
  silverDeep: '#758C92',
  oat: '#F9E7C7',
  paper: '#FEFAF3',
};

export function Bow({ className, fill = C.rose, stroke = C.cocoa }) {
  return (
    <svg viewBox="0 0 72 52" className={className} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M36 20C29 9 13 3 8 9s5 18 28 11z" fill={fill} />
      <path d="M36 20C43 9 59 3 64 9s-5 18-28 11z" fill={fill} />
      <path d="M14 11c6 1 12 4 19 8M58 11c-6 1-12 4-19 8" opacity=".45" />
      <path d="M33.5 22C30 29 25 39 18 48l5-1 2 4c4-9 8-18 10-27" fill={fill} />
      <path d="M38.5 22C42 29 47 39 54 48l-5-1-2 4c-4-9-8-18-10-27" fill={fill} />
      <ellipse cx="36" cy="20.5" rx="4" ry="4.6" fill={fill} />
    </svg>
  );
}

export function Sparkle({ className, color = C.cocoaLight }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <path d="M10 0c.8 5.2 4.8 9.2 10 10-5.2.8-9.2 4.8-10 10-.8-5.2-4.8-9.2-10-10C5.2 9.2 9.2 5.2 10 0z" fill={color} />
    </svg>
  );
}

// Soft petal colours: blush, mist and oat, each with a slightly deeper edge.
const BLUSH = ['#E3C9C0', '#B8958A'];
const SKY = ['#CFE5EA', '#8BAAB2'];
const HONEY = ['#F9E1B4', '#C9A46C'];

/** A plump five-petal flower with a golden heart. */
function Blossom({ x, y, r = 8, rot = 0, tone = BLUSH }) {
  const [petal, edge] = tone;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          {/* a rounded petal with a tiny notch at its tip */}
          <path
            d={`M0 0C${-r * 0.85} ${-r * 0.25} ${-r * 0.8} ${-r * 1.2} ${-r * 0.2} ${-r * 1.08}Q0 ${-r * 0.92} ${r * 0.2} ${-r * 1.08}C${r * 0.8} ${-r * 1.2} ${r * 0.85} ${-r * 0.25} 0 0Z`}
            fill={petal}
            stroke={edge}
            strokeWidth=".55"
            strokeLinejoin="round"
          />
          <path d={`M0 ${-r * 0.36}V${-r * 0.7}`} stroke={C.paper} strokeWidth={r * 0.13} strokeLinecap="round" opacity=".9" />
        </g>
      ))}
      <circle r={r * 0.36} fill="#F3CF87" stroke={C.cocoaLight} strokeWidth=".5" />
      {[[-0.12, -0.08], [0.13, -0.05], [0, 0.14]].map(([dx, dy]) => <circle key={dx} cx={dx * r} cy={dy * r} r={r * 0.065} fill={C.cocoa} opacity=".7" />)}
    </g>
  );
}

function Bud({ x, y, rot = 0, tone = BLUSH }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d="M0 3C-4 1-3.4-5 0-6.5 3.4-5 4 1 0 3Z" fill={tone[0]} stroke={tone[1]} strokeWidth=".55" />
      <path d="M-2.6 1.2C-1 .2 1 .2 2.6 1.2 1.8 3.6-1.8 3.6-2.6 1.2Z" fill={C.silver} />
    </g>
  );
}

function Leaf({ x, y, rot, s = 1, color = C.silver }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M0 0C3-7 12-9 17-4 14 3 6 5 0 0Z" fill={color} stroke={C.silverDeep} strokeWidth=".5" strokeLinejoin="round" />
      <path d="M1 -.3C6-1.5 10-2.5 14.5-3.6" fill="none" stroke={C.paper} strokeWidth=".55" strokeLinecap="round" opacity=".75" />
    </g>
  );
}

/** A little hand-tied posy: plump blossoms, round leaves and a ribbon. */
export function Sprig({ className, flip }) {
  return (
    <svg viewBox="0 0 80 100" className={cn(className, flip && '-scale-x-100')} aria-hidden>
      <g fill="none" stroke={C.silverDeep} strokeWidth="1.15" strokeLinecap="round">
        <path d="M37 98C40 86 40 80 40 76C40 62 34 42 27 27" />
        <path d="M40 76C42 58 48 38 55 24" />
        <path d="M43 98C41 88 40 82 40 76C44 66 52 56 61 49" />
        <path d="M40 76C35 66 27 57 19 52" />
        <path d="M40 76C40 66 41 56 42 46" />
        <path d="M33 40C29 34 21 33 15 31M52 31C57 30 62 25 66 22" />
      </g>
      <Leaf x={40} y={72} rot={-152} s={1.15} />
      <Leaf x={40} y={72} rot={-24} s={1.2} color="#A9BDC1" />
      <Leaf x={35} y={55} rot={-170} s={0.9} color="#A9BDC1" />
      <Leaf x={45} y={58} rot={-42} s={0.85} />
      <Leaf x={31} y={37} rot={-100} s={0.7} />
      <Bud x={15} y={29} rot={-48} />
      <Bud x={67} y={21} rot={46} tone={SKY} />
      <Blossom x={42} y={40} r={7} rot={36} tone={HONEY} />
      <Blossom x={19} y={52} r={7.6} rot={-14} tone={SKY} />
      <Blossom x={61} y={47} r={8} rot={18} tone={BLUSH} />
      <Blossom x={55} y={20} r={8.6} rot={-8} tone={SKY} />
      <Blossom x={27} y={22} r={10.5} rot={8} tone={BLUSH} />
      <g transform="translate(29.2 71.5) scale(.3)">
        <path d="M36 20C29 9 13 3 8 9s5 18 28 11zM36 20C43 9 59 3 64 9s-5 18-28 11z" fill="#F9E7C7" stroke={C.cocoa} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M33.5 22C30 29 25 39 18 48l5-1 2 4c4-9 8-18 10-27M38.5 22C42 29 47 39 54 48l-5-1-2 4c-4-9-8-18-10-27" fill="#F9E7C7" stroke={C.cocoa} strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="36" cy="20.5" rx="4.4" ry="5" fill="#F9E7C7" stroke={C.cocoa} strokeWidth="2.2" />
      </g>
    </svg>
  );
}

function BookSpine({ x, y, w, h, color, band }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="2" fill={color} stroke={C.cocoa} strokeWidth="1" />
      <rect x={x + w - 6} y={y + 2} width="4" height={h - 4} fill={C.paper} stroke={C.cocoa} strokeWidth=".5" opacity=".9" />
      {band && <path d={`M${x + 4} ${y + 3}v${h - 6}`} stroke={C.cocoa} strokeWidth=".6" opacity=".5" />}
    </g>
  );
}

/** A stack of lying books, optionally tied with a ribbon bow. */
export function BookStack({ className, tones = ['mist', 'silver', 'rose'], ribbon = false, sprig = false }) {
  const col = (t) => ({ mist: C.mistDeep, silver: C.silver, rose: C.cocoaLight, cocoa: C.cocoa, oat: C.oat })[t] || t;
  return (
    <svg viewBox="0 0 140 110" className={className} aria-hidden>
      {sprig && (
        <g transform="translate(36 0) scale(.6)">
          <Sprig />
        </g>
      )}
      <BookSpine x={14} y={84} w={112} h={18} color={col(tones[0])} band />
      <BookSpine x={22} y={67} w={98} h={17} color={col(tones[1])} band />
      <BookSpine x={18} y={52} w={92} h={15} color={col(tones[2])} />
      {ribbon && (
        <g>
          <path d="M70 52v50" stroke={C.oat} strokeWidth="5" />
          <path d="M70 52v50" stroke={C.cocoa} strokeWidth=".6" strokeDasharray="0" opacity=".35" />
          <g transform="translate(52 38) scale(.5)"><Bow fill={C.oat} /></g>
        </g>
      )}
      <ellipse cx="70" cy="104" rx="60" ry="3" fill={C.cocoa} opacity=".08" />
    </svg>
  );
}

/** Upright books leaning together. */
export function UprightBooks({ className }) {
  return (
    <svg viewBox="0 0 140 110" className={className} aria-hidden>
      <g transform="translate(-6 20) scale(.55)"><Sprig /></g>
      {[
        [44, 30, 16, 72, C.paper],
        [61, 24, 14, 78, C.cocoaLight],
        [76, 34, 18, 68, C.silver],
        [95, 28, 13, 74, C.mistDeep],
      ].map(([x, y, w, h, color], i) => (
        <g key={i}>
          <rect x={x} y={y} width={w} height={h} rx="2" fill={color} stroke={C.cocoa} strokeWidth="1" />
          <path d={`M${x + 3} ${y + 10}h${w - 6}M${x + 3} ${y + h - 10}h${w - 6}`} stroke={C.cocoa} strokeWidth=".6" opacity=".5" />
        </g>
      ))}
      {/* leaning book: its foot stands on the shelf and its top rests against the last upright book */}
      <g transform="rotate(-14 125 102)">
        <rect x={125} y={32} width={14} height={70} rx="2" fill={C.cocoaLight} stroke={C.cocoa} strokeWidth="1" />
        <path d="M128 42h8M128 92h8" stroke={C.cocoa} strokeWidth=".6" opacity=".5" />
      </g>
      <ellipse cx="88" cy="104" rx="52" ry="3" fill={C.cocoa} opacity=".08" />
    </svg>
  );
}

/** Teacup with a little bow, used in the welcome banner. */
export function Teacup({ className }) {
  return (
    <svg viewBox="0 0 120 100" className={className} aria-hidden>
      <path d="M86 46c14-2 20 8 14 18s-18 10-24 8" fill="none" stroke={C.cocoa} strokeWidth="1.4" />
      <path d="M86 46c10-1 14 6 10 13s-12 8-18 7" fill="none" stroke={C.cocoa} strokeWidth="1" opacity=".5" />
      <path d="M20 34h68l-6 46c-1 8-8 12-16 12H42c-8 0-15-4-16-12z" fill={C.paper} stroke={C.cocoa} strokeWidth="1.4" />
      <ellipse cx="54" cy="34" rx="34" ry="6" fill={C.oat} stroke={C.cocoa} strokeWidth="1.4" />
      <ellipse cx="54" cy="35" rx="28" ry="3.6" fill={C.cocoaLight} opacity=".55" />
      <g transform="translate(40 50) scale(.4)"><Bow fill={C.rose} /></g>
      <ellipse cx="54" cy="94" rx="40" ry="4" fill={C.cocoa} opacity=".08" />
    </svg>
  );
}

export function Flourish({ className }) {
  return (
    <svg viewBox="0 0 200 20" className={className} fill="none" stroke={C.cocoaLight} strokeWidth="1" strokeLinecap="round" aria-hidden>
      <path d="M2 12c30-10 60 8 96-2 10-3 14-8 10-9-5-1-6 6 2 9 30 10 58-6 88 2" />
    </svg>
  );
}
