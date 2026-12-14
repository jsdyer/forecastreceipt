import {classifyHours} from './threshold.mjs';
import {signed, utc} from './model.mjs';

const $ = id => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
const keys = ['hit','miss','falseAlarm','correct'];
const labels = ['Hits','Misses','False alarms','Correct negatives'];
const meaning = ['Forecast and observed','Observed only','Forecast only','Neither'];
const start = new URLSearchParams(location.search);
let first = true;

export function setupThreshold({doc,series,catalog,code,inspect,unavailable}) {
  const station = catalog.stations[series.station];
  const day = $('threshold-day'), input = $('limit'), rule = $('threshold-rule');
  const selected = first ? start.get('cell') : null;
  if (first) {
    input.value = start.get('limit') || '0';
    rule.value = start.get('rule') === 'above' ? 'above' : 'below';
    day.value = ['1','2','3','4','5'].includes(start.get('lead')) ? start.get('lead') : '1';
  }
  first = false;
  const single = series.provider === 'metoffice-global-spot';
  day.disabled = single;
  if (single) day.value = '1';
  $('threshold').hidden = false;
  $('threshold-caption').textContent = station.name+' · '+catalog.providers[series.provider]+' · Saved '+utc(doc.capture_utc);
  const flight = $('threshold-flight');
  flight.hidden = !code;
  if (code) {
    flight.href = 'https://coolcode.ca/flightweather/?airport='+code+'#workspace';
    flight.textContent = 'Flight Weather at '+code;
  }
  const local = new Intl.DateTimeFormat('en-CA',{timeZone:station.zone,month:'short',day:'numeric',
    hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  function draw(pick) {
    const buttons = $('outcomes'), hours = $('paired-hours'), share = $('share-threshold');
    buttons.replaceChildren();
    hours.replaceChildren();
    share.hidden = true;
    const caption = $('threshold-result');
    if (unavailable) {
      caption.textContent = 'The linked capture is unavailable. Choose a saved forecast above to check another time.';
      return;
    }
    const threshold = input.valueAsNumber;
    if (!Number.isFinite(threshold) || !input.validity.valid) {
      caption.textContent = 'Enter a temperature between −100 and 100 °C in tenths of a degree.';
      return;
    }
    const counts = classifyHours(doc,series.observed,catalog.checked,Number(day.value),threshold,rule.value);
    const condition = (rule.value === 'below' ? 'below ' : 'at or above ') + threshold + ' °C';
    const n = counts.hit.length + counts.miss.length;
    caption.replaceChildren(counts.total ? make('strong', 'The temperature was '+condition+' in '+n+' of '+counts.total+
      ' matched hours. '+(n ? 'The forecast caught '+counts.hit.length+' of those '+n+'.' : '')) :
      make('strong','No matched hours in this window.'));
    if (counts.excluded) caption.append(' Excluded '+counts.excluded+' hours with pending, missing or flagged readings.');
    if (counts.total) caption.append(' Choose a result to inspect its hours.');
    const url = new URL(location.href);
    const query = new URLSearchParams({station:series.station,provider:series.provider,capture:doc.capture_utc,
      lead:day.value,limit:String(threshold),rule:rule.value});
    url.hash = 'threshold';
    share.hidden = false;
    function select(key) {
      if (key) query.set('cell',key);
      url.search = query;
      share.href = url.href;
      if (location.hash === '#threshold') history.replaceState(null,'',url);
      if (!key) return;
      for (const button of buttons.children) button.setAttribute('aria-pressed',String(button.dataset.result===key));
      const rows = counts[key];
      hours.replaceChildren(make('h4',labels[keys.indexOf(key)]+' · '+condition));
      if (!rows.length) hours.append(make('p','No matched hours in this category.'));
      for (const {valid,forecast,actual} of rows) {
        const line = document.createElement('div');
        const date = make('button',local.format(new Date(valid)));
        date.type = 'button';
        date.onclick = () => inspect(valid);
        date.title = 'Compare other forecasts for this hour';
        const at = make('span','');
        at.append(date,make('small',utc(valid)));
        line.append(at,make('span','Forecast '+signed(forecast)),make('strong','Measured '+signed(actual)));
        hours.append(line);
      }
      if (rows.length) hours.append(make('small','Select a local time to compare other forecasts for that hour.'));
    }
    if (!counts.total) { select(null); return; }
    for (const [i,key] of keys.entries()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.result = key;
      b.append(make('b',String(counts[key].length)),make('span',labels[i]),make('small',meaning[i]));
      b.onclick = () => select(key);
      buttons.append(b);
    }
    select(keys.includes(pick) ? pick : ['miss','falseAlarm','hit','correct'].find(k=>counts[k].length));
  }
  for (const field of [day,input,rule]) field.oninput = () => draw();
  draw(selected);
}
