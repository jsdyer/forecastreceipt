export function selectCells(rows, month, day, period) {
  return rows.filter(row => (!month || row.month === month) &&
    (!day || row.day === Number(day)) && (!period || row.period === period));
}
export function summarize(rows) {
  let absolute = 0, signed = 0, matched = 0, eligible = 0, revision = null;
  for (const row of rows) {
    matched += row.matched;
    eligible += row.eligible;
    signed += row.sum_error;
    absolute += row.sum_absolute;
    const next = row.largest_revision;
    if (next && (!revision || Math.abs(next.change) > Math.abs(revision.change))) revision = next;
  }
  return { matched, eligible, mae: matched ? absolute / matched : null,
    bias: matched ? signed / matched : null, revision };
}
export const utc = value => value.replace('T', ' ').replace(/:\d\dZ$/, ' UTC');
export const temp = value => Number.isFinite(value) ? value.toFixed(1) + ' °C' : '—';
export const signed = value => Number.isFinite(value) ? (value > 0 ? '+' : '') + temp(value) : '—';
export function statusFor(valid, observed, checked) {
  if (Date.parse(valid) > Date.parse(checked)) return 'Future';
  if (!observed || observed[0] === null) return 'Awaiting reading';
  return observed[1] ? 'Flagged · ' + observed[1] : 'Matched';
}

const dayMs = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0,10);
const periods = ['Overnight','Morning','Afternoon','Evening'];
export function groups(rows, mode) {
  const key = mode === 'lead' ? 'day' : mode;
  const bins = new Map();
  for (const row of rows) {
    const value = row[key];
    if (!bins.has(value)) bins.set(value, []);
    bins.get(value).push(row);
  }
  let keys = [...bins.keys()].sort();
  if (mode === 'date' && keys.length) {
    const first = Date.parse(keys[0]), last = Date.parse(keys.at(-1));
    keys = Array.from({length: 1 + (last - first)/dayMs}, (_,i) => iso(first + i*dayMs));
  } else if (mode === 'lead') keys = [1,2,3,4,5];
  else if (mode === 'period') keys = periods;
  return keys.map(key => ({
    label: mode === 'lead' ? ((key-1)*24)+'–'+(key*24)+' h' : key,
    ...summarize(bins.get(key) || [])
  }));
}

// Use the most recent matched local date. Pool all matches within each period.
export function weeks(rows) {
  const end = Math.max(...rows.filter(r => r.matched).map(r => Date.parse(r.date)));
  if (!Number.isFinite(end)) return [];
  return [7,0].map(offset => {
    const last = iso(end-offset*dayMs), first = iso(end-(offset+6)*dayMs);
    const part = rows.filter(r => r.date >= first && r.date <= last);
    return {first,last,days:new Set(part.filter(r => r.matched).map(r => r.date)).size,...summarize(part)};
  });
}
