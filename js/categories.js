// Expense categories: the fixed list, their icons/colours, aggregation, and a
// dependency-free SVG donut chart for the dashboard.

export const CATEGORIES = [
  { name: 'Poultry Feed', icon: '🌾', color: '#C9A227' },
  { name: 'Chicks', icon: '🐥', color: '#EBC94D' },
  { name: 'Medicines', icon: '💊', color: '#CB5C4E' },
  { name: 'Equipment & Machinery', icon: '⚙️', color: '#5E8C9E' },
  { name: 'Labour', icon: '👷', color: '#E0943A' },
  { name: 'Repairs & Maintenance', icon: '🛠️', color: '#9A8478' },
  { name: 'Shed Construction', icon: '🏗️', color: '#A5673A' },
  { name: 'Farming & Plantation', icon: '🌱', color: '#6FA64C' },
  { name: 'Miscellaneous', icon: '📦', color: '#B8AD97' },
  { name: 'Poultry Equipment & Accessories', icon: '🪣', color: '#9079B8' },
  { name: 'Farm Administration', icon: '📋', color: '#B3788F' },
];

// Shown in the dashboard pie by default (users can change it).
export const DEFAULT_PIE = [
  'Poultry Feed',
  'Chicks',
  'Medicines',
  'Equipment & Machinery',
  'Labour',
  'Repairs & Maintenance',
  'Poultry Equipment & Accessories',
];

const UNCATEGORIZED = { name: 'Uncategorized', icon: '❓', color: '#6B655B' };
const OTHER_COLOR = '#45413A';
const byName = new Map(CATEGORIES.map((c) => [c.name, c]));

export function categoryMeta(name) {
  return byName.get(name) || UNCATEGORIZED;
}

// { 'Poultry Feed': 12345, ... , 'Uncategorized': 500 } over ALL expenses.
export function spendByCategory(expenses) {
  const totals = {};
  for (const e of expenses || []) {
    const key = e.category && byName.has(e.category) ? e.category : UNCATEGORIZED.name;
    totals[key] = (totals[key] || 0) + Number(e.amount);
  }
  return totals;
}

// Full breakdown (every category with spend, desc), for the click-through detail.
export function categoryBreakdown(expenses) {
  const totals = spendByCategory(expenses);
  const grand = Object.values(totals).reduce((s, v) => s + v, 0) || 1;
  return Object.entries(totals)
    .map(([name, amount]) => ({ ...categoryMeta(name), amount, pct: (amount / grand) * 100 }))
    .sort((a, b) => b.amount - a.amount);
}

// Segments for the pie: the chosen categories, plus an "Other" slice for the rest.
export function pieSegments(expenses, selectedNames) {
  const totals = spendByCategory(expenses);
  const grand = Object.values(totals).reduce((s, v) => s + v, 0);
  const sel = new Set(selectedNames);
  const segs = [];
  let shown = 0;
  for (const c of CATEGORIES) {
    const v = totals[c.name] || 0;
    if (sel.has(c.name) && v > 0) {
      segs.push({ label: c.name, icon: c.icon, value: v, color: c.color });
      shown += v;
    }
  }
  segs.sort((a, b) => b.value - a.value);
  const other = grand - shown;
  if (other > 0.5) segs.push({ label: 'Other', icon: '▪️', value: other, color: OTHER_COLOR });
  return { segs, grand };
}

// Dependency-free SVG donut. segments: [{ value, color }]. Returns an <svg> string.
export function donutSVG(segments, size = 180, thickness = 30) {
  const live = segments.filter((s) => s.value > 0);
  const total = live.reduce((s, x) => s + x.value, 0);
  const r = size / 2;
  const mid = r - thickness / 2;
  if (total <= 0) return '';

  // Single full slice → a plain ring (arc math degenerates at 360°).
  if (live.length === 1) {
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="rv-donut">
      <circle class="rv-donut-seg" data-i="0" cx="${r}" cy="${r}" r="${mid}" fill="none" stroke="${live[0].color}" stroke-width="${thickness}" />
    </svg>`;
  }

  const inner = r - thickness;
  let a0 = -Math.PI / 2;
  const paths = live
    .map((s, i) => {
      const frac = s.value / total;
      const a1 = a0 + frac * 2 * Math.PI;
      const large = frac > 0.5 ? 1 : 0;
      const p = (rad, ang) => `${(r + rad * Math.cos(ang)).toFixed(2)} ${(r + rad * Math.sin(ang)).toFixed(2)}`;
      const d = `M ${p(r, a0)} A ${r} ${r} 0 ${large} 1 ${p(r, a1)} L ${p(inner, a1)} A ${inner} ${inner} 0 ${large} 0 ${p(inner, a0)} Z`;
      a0 = a1;
      return `<path class="rv-donut-seg" data-i="${i}" d="${d}" fill="${s.color}" />`;
    })
    .join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="rv-donut">${paths}</svg>`;
}
