// Score one capture, one station and one elapsed 24-hour window.
// An event describes a temperature at the sampled hour, not a crossing between hours.
export function classifyHours(receipt, readings, checked, day, limit, rule) {
  if (!Number.isFinite(limit) || !['below','above'].includes(rule) ||
      !Number.isInteger(day) || day < 1 || day > 5) throw new RangeError('Invalid temperature comparison');
  const start = Date.parse(receipt.capture_utc) + (day - 1) * 86400000;
  const end = start + 86400000;
  const result = {hit:[], miss:[], falseAlarm:[], correct:[], total:0, excluded:0};
  const event = value => rule === 'below' ? value < limit : value >= limit;
  for (const [valid, forecast] of receipt.points) {
    const at = Date.parse(valid);
    if (!(at > start && at <= end)) continue;
    const [actual, flag] = readings[valid] ?? [];
    if (!(at <= Date.parse(checked)) || !Number.isFinite(forecast) || !Number.isFinite(actual) || flag) {
      result.excluded++;
      continue;
    }
    const key = event(actual) ? (event(forecast) ? 'hit' : 'miss') : (event(forecast) ? 'falseAlarm' : 'correct');
    result[key].push({valid, forecast, actual});
    result.total++;
  }
  return result;
}
