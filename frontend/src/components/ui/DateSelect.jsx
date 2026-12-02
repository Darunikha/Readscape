import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleString('en', { month: 'long' }));
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (year, month) => new Date(year, month, 0).getDate(); // month is 1–12
const parse = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : { y: 0, m: 0, d: 0 };
};

/**
 * A date picked with Day, Month and Year lists, so a date from years ago is two
 * taps away instead of dozens of clicks through a calendar.
 *
 * `value` and `onChange` use YYYY-MM-DD ('' while unset or incomplete).
 * `monthOptional` adds a "Not sure" month: picking only a year then means the
 * middle of that year. Dates in the future can't be chosen.
 */
export default function DateSelect({ value, onChange, allowEmpty = false, monthOptional = false, minYear = 1950, label = 'Date', className }) {
  const today = new Date();
  const ty = today.getFullYear(); const tm = today.getMonth() + 1; const td = today.getDate();
  const [parts, setParts] = useState(() => parse(value));
  const lastEmitted = useRef(value || '');

  // follow outside changes (e.g. the form being reset)
  useEffect(() => {
    if ((value || '') === lastEmitted.current) return; // our own change coming back
    lastEmitted.current = value || '';
    const v = parse(value);
    setParts((p) => (value && (p.y !== v.y || p.m !== v.m || p.d !== v.d) ? v : p));
    if (!value && !allowEmpty && !monthOptional) setParts((p) => (p.y ? p : { y: ty, m: tm, d: td }));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = (p) => {
    let { y, m, d } = p;
    let iso = '';
    if (y && monthOptional && !m) {
      // only a year: the middle of it (but never later than today)
      iso = y === ty && (tm < 7 || (tm === 7 && td < 1)) ? `${y}-${pad(tm)}-${pad(td)}` : `${y}-07-01`;
    } else if (y && m) {
      const last = daysIn(y, m);
      if (d > last) d = last;
      if (!d && !allowEmpty) d = 1;
      if (d) iso = `${y}-${pad(m)}-${pad(d)}`;
    }
    if (iso && iso > `${ty}-${pad(tm)}-${pad(td)}`) iso = `${ty}-${pad(tm)}-${pad(td)}`; // nothing in the future
    const next = iso ? parse(iso) : { y, m, d };
    setParts(monthOptional && y && !p.m ? { ...next, m: 0, d: 0 } : next);
    lastEmitted.current = iso;
    onChange(iso);
  };
  const set = (key) => (e) => {
    const n = Number(e.target.value) || 0;
    const p = { ...parts, [key]: n };
    if (key === 'y' && !n) { p.m = 0; p.d = 0; }
    if (key === 'm' && !n) p.d = 0;
    if (key === 'm' && n && !p.d && !allowEmpty) p.d = 1;
    emit(p);
  };

  const years = Array.from({ length: ty - minYear + 1 }, (_, i) => ty - i);
  const lastMonth = parts.y === ty ? tm : 12;
  const dayCount = parts.y && parts.m ? daysIn(parts.y, parts.m) : 31;
  const lastDay = parts.y === ty && parts.m === tm ? Math.min(td, dayCount) : dayCount;
  const sel = 'input w-full py-2.5 pr-6 pl-3 text-[15px]';
  const noMonth = monthOptional && !parts.m;

  return (
    <div className={cn('grid grid-cols-[0.85fr_1.25fr_1.2fr] gap-2', className)} role="group" aria-label={label}>
      <select value={parts.d || ''} onChange={set('d')} className={sel} aria-label="Day" disabled={!parts.m || noMonth}>
        {(allowEmpty || !parts.m) && <option value="">{noMonth ? '–' : 'Day'}</option>}
        {Array.from({ length: lastDay }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
      <select value={parts.m || ''} onChange={set('m')} className={sel} aria-label="Month" disabled={!parts.y}>
        {(allowEmpty || monthOptional || !parts.y) && <option value="">{monthOptional ? 'Not sure' : 'Month'}</option>}
        {MONTHS.slice(0, lastMonth).map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
      </select>
      <select value={parts.y || ''} onChange={set('y')} className={sel} aria-label="Year">
        {(allowEmpty || !parts.y) && <option value="">Year</option>}
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}
