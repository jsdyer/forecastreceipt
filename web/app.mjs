import {archiveLink,localDay,requestedDay,verifyHour} from './day.mjs';
import {selectCells, summarize, utc, temp, signed, statusFor} from './model.mjs';
import {setupThreshold} from './threshold-panel.mjs';
import {plot} from './chart.mjs';
const params = new URLSearchParams(location.search);
let codes = {};
const el = id => document.getElementById(id);
const text = (id, value) => { el(id).textContent = value; };
const option = (label, value) => new Option(label, value);
async function json(path) {
  const response = await fetch('./data/' + path);
  if (!response.ok) throw Error('Unavailable file');
  return response.json();
}
let catalog, series, selection = 0, version = 0, hourRequest = 0;
const receiptCache = new Map();
function savedReceipt(path) {
  if (!receiptCache.has(path)) {
    // A chosen valid hour can occur only in the preceding five days of receipts.
    if (receiptCache.size >= 40) receiptCache.delete(receiptCache.keys().next().value);
    const request = json(path).catch(error => {receiptCache.delete(path); throw error;});
    receiptCache.set(path, request);
  }
  return receiptCache.get(path);
}

function clearDay() {
  el('day-explanation').hidden = el('day-missing').hidden = true;
  const url=new URL(location.href);
  if (!url.searchParams.has('on') && !url.searchParams.has('climate')) return;
  for (const k of ['on','climate']) url.searchParams.delete(k);
  history.replaceState(null,'',url);
}

async function showHour() {
  const request = ++hourRequest;
  const valid = el('valid-hour').value, rows = el('hour-rows');
  rows.replaceChildren();
  el('archive-context').hidden = true;
  el('archive-day').removeAttribute('href');
  if (!valid) return;
  const station = catalog.stations[series.station];
  if (statusFor(valid,series.observed[valid],catalog.checked)==='Matched') {
    const href=archiveLink(station,valid);
    if (href) {
      el('archive-day').href=href;
      text('archive-day','Open Weather Archive for '+station.name+' · '+localDay(valid,station.zone)+' →');
      el('archive-context').hidden=false;
    }
  }
  text('history-result', 'Reading the saved forecasts for this hour…');
  const at = Date.parse(valid);
  const candidates = series.receipts.filter(r => {
    const lead = at - Date.parse(r.capture);
    return lead > 0 && lead <= 5 * 86400000;
  }).slice().reverse();
  const replies = await Promise.allSettled(candidates.map(r => savedReceipt(r.path)));
  if (request !== hourRequest) return;
  const obs = series.observed[valid], status = statusFor(valid, obs, catalog.checked);
  const points = [];
  let missing = 0;
  for (const [i, reply] of replies.entries()) {
    if (reply.status === 'rejected') { missing++; continue; }
    const found = reply.value.points.find(([stamp]) => stamp === valid);
    if (!found) continue;
    const record = candidates[i];
    points.push(found[1]);
    const row = rows.insertRow(), link = document.createElement('a');
    link.href = './data/' + record.path; link.textContent = utc(record.capture);
    row.insertCell().append(link);
    row.insertCell().textContent = ((at - Date.parse(record.capture)) / 3600000).toFixed(1);
    row.insertCell().textContent = temp(found[1]);
    row.insertCell().textContent = status === 'Matched' ? signed(found[1] - obs[0]) : '—';
  }
  const summary = points.length > 1
    ? points.length + ' saved forecasts. The earliest predicted ' + temp(points[0]) + ' and the latest ' + temp(points.at(-1)) + '.'
    : points.length ? 'One saved forecast predicted ' + temp(points[0]) + '.' : 'No forecast points available for this hour.';
  const outcome = status === 'Matched' ? 'The airport measured ' + temp(obs[0]) + '. A positive error means a warm forecast.'
    : status === 'Future' ? 'This hour was still in the future when the archive was checked.'
    : status === 'Awaiting reading' ? 'The archive is waiting for the station reading.' : 'The station reading is flagged and excluded from scores.';
  text('history-result', summary + ' ' + outcome + (missing ? ' Some receipt files could not be loaded.' : ''));
}

function coverageLinks(station, provider) {
  const counts = new Map();
  for (const r of catalog.receipts) if(r.station===station) counts.set(r.provider,(counts.get(r.provider)||0)+1);
  for(const opt of el('provider').options) {
    const n=counts.get(opt.value)||0;
    opt.textContent=catalog.providers[opt.value]+' · '+(n===1?'1 receipt':n+' receipts');
  }
  const links=[];
  for(const [id,name] of Object.entries(catalog.providers)){
    if(id===provider || !counts.has(id))continue;
    const a=document.createElement('a');a.href='?'+new URLSearchParams({station,provider:id});
    a.textContent=name+' ('+counts.get(id)+')';
    a.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();el('provider').value=id;changeSeries();
    });
    if(links.length)links.push(' · ');links.push(a);
  }
  el('other-sources').replaceChildren(...(links.length?['Other saved sources at this airport: ',...links]:[]));
}

function chart() {
  if (!series) return;
  const settings = new URL(location.href);
  settings.search = '';
  for (const id of ['station','provider','group','metric','month','day','period']) settings.searchParams.set(id,el(id).value);
  settings.hash='accuracy';
  el('share-chart').href=settings.href;
  text('chart-name',catalog.stations[series.station].name + ' · ' + catalog.providers[series.provider]);
  if (series.daily) {
    const chosen=selectCells(series.daily,el('month').value,el('day').value,el('period').value);
    plot(chosen);
    if (!chosen.some(row=>row.matched)) {
      const hasMatches=series.cells.some(row=>row.matched);
      text('comparison',hasMatches?'This filter excludes all matched readings. Choose all months, lead times and times of day to see the available pairs.':series.pending || 'Waiting for the first matching station reading.');
    }
  }
  else {
    el('plot-area').hidden=true;
    text('comparison','The daily chart could not load. The archive scores below are still available.');
  }
}

function metrics() {
  chart();
  const rows = selectCells(series.cells, el('month').value, el('day').value, el('period').value);
  const {matched, eligible, mae, bias, revision} = summarize(rows);
  text('matched', String(matched));
  text('mae', mae == null ? '—' : mae.toFixed(2)+' °C');
  el('score-values').hidden = !matched;
  el('score-note').hidden = !matched;
  el('score-revisions').hidden = !revision;
  const rounded = Number(bias?.toFixed(2));
  text('bias', bias == null ? '—' : (rounded>0?'+':'')+rounded.toFixed(2)+' °C');
  text('score-note', matched ? `${matched} of ${eligible} past forecast points have an unflagged ECCC reading. Each saved prediction counts, including repeat estimates for the same hour. Positive bias means forecasts ran warm.` :
    eligible ? `Awaiting station observations for ${eligible} past forecast points in this selection.` :
    'No verified pairs yet for this selection. Scores begin after a saved forecast reaches its valid hour and ECCC publishes a reading.');
  const target = el('revision');
  target.replaceChildren();
  if (!revision) {
    target.textContent = 'A revision requires two saved forecasts for the same valid hour.';
    return;
  }
  const detail = document.createElement('span');
  detail.textContent = `${signed(revision.change)} for ${utc(revision.valid)}. `;
  target.append(detail);
  for (const [i, point] of [revision.before, revision.after].entries()) {
    const a = document.createElement('a');
    a.href = './data/' + point.path;
    a.textContent = `${temp(point.forecast)} captured ${utc(point.capture)}`;
    if (i) target.append(' → ');
    target.append(a);
  }
}

async function receipt(exampleHour = '', unavailable = false) {
  const mine = ++version;
  const chosen = el('receipt').value, info = el('receipt-info'), link = el('download'), body = el('rows');
  ++hourRequest;
  el('hour-panel').hidden = true;
  body.replaceChildren(); link.hidden = true; el('threshold-card').hidden = true;
  if (!chosen) { info.textContent = 'This provider has no saved receipt at this station.'; return; }
  info.textContent = 'Loading receipt…';
  try {
    const doc = await savedReceipt(chosen);
    if (mine !== version) return;
    const zone = catalog.stations[series.station].zone;
    const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:zone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
    const frag = document.createDocumentFragment();
    for (const [valid, forecast] of doc.points) {
      const obs = series.observed[valid], status = statusFor(valid, obs, catalog.checked);
      const row = document.createElement('tr');
      for (const value of [utc(valid), fmt.format(new Date(valid)), temp(forecast), temp(obs?.[0]),
        status === 'Matched' ? signed(forecast - obs[0]) : '—', status]) {
        const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
      }
      frag.append(row);
    }
    body.append(frag);
    const previous = el('valid-hour').value;
    el('valid-hour').replaceChildren(...doc.points.map(([valid]) => option(fmt.format(new Date(valid)), valid)));
    const firstMatched = doc.points.find(([valid]) => statusFor(valid, series.observed[valid], catalog.checked) === 'Matched');
    if (exampleHour && doc.points.some(([valid]) => valid === exampleHour)) el('valid-hour').value = exampleHour;
    else if (doc.points.some(([valid]) => valid === previous)) el('valid-hour').value = previous;
    else if (firstMatched) el('valid-hour').value = firstMatched[0];
    el('hour-panel').hidden = false;
    showHour();
    info.textContent = `${doc.points.length} forecast hours sampled at three-hour intervals. Captured ${utc(doc.capture_utc)}. ` +
      (doc.model_initialization_utc ? `Model initialized ${utc(doc.model_initialization_utc)}.` : 'OpenWeather does not publish an issue timestamp in this response.');
    el('threshold-card').hidden = false;
    setupThreshold({doc,series,catalog,code:codes[series.station],unavailable,inspect(valid){
      clearDay();
      el('valid-hour').value=valid;
      showHour();
      el('valid-hour').focus();
      el('hour-panel').scrollIntoView({block:'start'});
    }});
    link.href = './data/' + chosen; link.download = chosen.split('/').at(-1); link.hidden = false;
  } catch { if (mine === version) info.textContent = 'The receipt file could not be loaded. Reload to retry.'; }
}

async function changeSeries() {
  const mine = ++selection;
  if (mine > 1) clearDay();
  ++version; ++hourRequest;
  el('hour-panel').hidden = true;
  series=null;
  el('saved-receipts').hidden=false;
  el('jump-scores').hidden=false;
  text('other-sources','');
  el('accuracy').hidden=true;
  el('threshold-card').hidden=true;
  el('jump-threshold').hidden=true;
  el('receipt').disabled=true;
  el('rows').replaceChildren();
  el('download').hidden=true;
  text('receipt-info','');
  const station = el('station').value, provider = el('provider').value;
  el('airport-link').href='./airports/'+station+'/';
  const code=codes[station];
  el('flight-link').hidden=!code;
  if(code){
    el('flight-link').href='https://coolcode.ca/flightweather/?airport='+code+'#workspace';
    text('flight-link','Flight Weather at '+code+' ↗');
  }
  text('history-start', '');
  text('example', 'Reading the selected airport’s forecasts…');
  el('example-link').hidden = true;
  el('example-link').onclick = null;
  try {
    const [cells, observed, daily] = await Promise.all([json(`scores/${station}-${provider}.json`), json(`observed/${station}.json`),json(`daily/${station}-${provider}.json`).catch(()=>null)]);
    if (mine !== selection) return;
    const receipts = catalog.receipts.filter(x => x.station === station && x.provider === provider).sort((a,b) => b.capture.localeCompare(a.capture));
    series = {station, provider, cells, observed, receipts, daily};
    coverageLinks(station,provider);
    const url=new URL(location.href);
    if (mine > 1) for (const key of ['capture','lead','limit','rule','cell']) url.searchParams.delete(key);
    url.searchParams.set('station',station);url.searchParams.set('provider',provider);history.replaceState(null,'',url);
    el('accuracy').hidden=!receipts.length;
    el('jump-scores').hidden=!receipts.length;
    el('jump-threshold').hidden=!receipts.length;
    el('saved-receipts').hidden=!receipts.length;
    const firstDayOnly = provider === 'metoffice-global-spot';
    el('met-view').href = '?station=' + encodeURIComponent(station) + '&provider=metoffice-global-spot';
    el('all-forecasts').href = '?station=' + encodeURIComponent(station);
    el(firstDayOnly ? 'met-view' : 'all-forecasts').setAttribute('aria-current', 'page');
    el(firstDayOnly ? 'all-forecasts' : 'met-view').removeAttribute('aria-current');
    el('met-credit').hidden = !firstDayOnly;
    for (const option of el('day').options) {
      option.disabled = firstDayOnly && Number(option.value) > 1;
    }
    if (firstDayOnly && Number(el('day').value) > 1) el('day').value = '1';
    el('gfs-credit').hidden = provider !== 'noaa-gfs';
    el('ow-credit').hidden = provider !== 'openweather';
    const months = [...new Set(cells.map(c => c.month))].sort().reverse();
    const oldMonth = mine===1 ? params.get('month') : el('month').value;
    el('month').replaceChildren(option('All months',''), ...months.map(m => option(m,m)));
    el('month').value = months.includes(oldMonth) ? oldMonth : '';
    el('receipt').replaceChildren(...receipts.map(r => option(utc(r.capture),r.path)));
    el('receipt').disabled = !receipts.length;
    const state = catalog.status[station];
    const measured = Object.entries(observed).filter(([,o])=> Number.isFinite(o[0]) && !o[1]).sort(([a],[b])=>b.localeCompare(a));
    const last = measured[0];
    const st = catalog.stations[station];
    text('history-start', receipts.length
      ? `First saved forecast here from ${catalog.providers[provider]} · ${utc(receipts.at(-1).capture)}`
      : 'History starts with the first saved forecast for this airport and source.');
    text('availability', `${receipts.length} saved ${receipts.length === 1 ? 'receipt' : 'receipts'}. ${state[provider]}`);
    text('station-note', `ECCC climate ID ${st.climate_id} · ${st.zone.replace('Etc/GMT+', 'UTC−')}. ` +
      (last ? `Latest saved station reading: ${temp(last[1][0])} at ${utc(last[0])}. ` : 'No station readings available. ') +
      (state.observed === 'Retrieved' ? '' : state.observed));
    const example = cells.map(cell => cell.largest_revision)
      .filter(item => item && statusFor(item.valid, observed[item.valid], catalog.checked) === 'Matched')
      .sort((a, b) => b.valid.localeCompare(a.valid) || b.after.capture.localeCompare(a.after.capture))[0];
    if (example) {
      el('example-link').href='#hour-panel';el('example-link').textContent='See the forecasts for this hour ↓';
      const local = new Intl.DateTimeFormat('en-CA', {timeZone: st.zone, dateStyle: 'medium', timeStyle: 'short'});
      text('example', `For ${local.format(new Date(example.valid))} at ${st.name}, ${catalog.providers[provider]} forecast ${temp(example.after.forecast)}. The airport measured ${temp(observed[example.valid][0])}.`);
      el('receipt').value = example.after.path;
      el('example-link').hidden = false;
      el('example-link').onclick = async event => {
        event.preventDefault();
        el('receipt').value = example.after.path;
        clearDay();
        await receipt(example.valid);
        if (mine === selection && !el('hour-panel').hidden) el('valid-hour').focus();
      };
    } else {
      const score = summarize(cells);
      if(receipts.length && !score.matched){
        const oldest=await savedReceipt(receipts.at(-1).path);
        if(mine!==selection)return;
        const when=oldest.points[0]?.[0];
        const local=new Intl.DateTimeFormat('en-CA',{timeZone:st.zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
        const points=receipts.reduce((n,r)=>n+r.count,0);
        const source=catalog.providers[provider];
        series.firstForecast=source+' has '+points+' saved forecast points at '+st.name+'. '+
          (when?'The first is for '+local.format(new Date(when))+' ('+utc(when)+').':'');
        series.pending=(last?'Latest saved ECCC temperature: '+local.format(new Date(last[0]))+' ('+utc(last[0])+'). ':'')+
          'The first score appears when ECCC publishes an unflagged temperature for a saved forecast hour.';
        el('example-link').href='#saved-receipts';el('example-link').textContent='See the saved forecast hours ↓';el('example-link').hidden=false;
      }
      text('example', score.matched
        ? `At ${st.name}, ${catalog.providers[provider]} forecasts differed from the thermometer by ${temp(score.mae)} on average across ${score.matched} matched forecast points.`
        : receipts.length ? series.firstForecast
        : `There are no saved forecasts from ${catalog.providers[provider]} at ${st.name}. Choose one of the saved sources above.`);
    }
    if (mine===1 && (params.has('on') || params.has('climate'))) {
      let selectionDay;
      try {
        selectionDay=requestedDay(params,await json('station-days.json'),catalog,series);
        if (selectionDay && !verifyHour(await savedReceipt(selectionDay.path),selectionDay)) selectionDay=null;
      } catch { selectionDay=null; }
      if (mine!==selection || !(new URL(location.href).searchParams.has('on') ||
          new URL(location.href).searchParams.has('climate'))) return;
      if (selectionDay) {
        el('receipt').value=selectionDay.path;
        metrics();
        await receipt(selectionDay.valid);
        if (mine!==selection) return;
        if (!el('hour-panel').hidden && el('valid-hour').value===selectionDay.valid) {
          text('example',st.name+' · '+selectionDay.date+' · The saved NOAA forecast check below uses one hourly airport reading.');
          const go=el('example-link');
          go.textContent='View the temperature check ↓';
          go.href='#hour-panel';go.hidden=false;
          go.onclick=async event=>{
            event.preventDefault();
            el('receipt').value=selectionDay.path;
            await receipt(selectionDay.valid);
            if(mine===selection) el('hour-panel').scrollIntoView({block:'start'});
          };
          text('day-explanation',st.name+' · '+selectionDay.date+' · ECCC '+st.climate_id+
            '. This is the matched NOAA temperature sample nearest local noon. Choose another hour to explore the same forecast.');
          el('day-explanation').hidden=false;
          el('hour-panel').scrollIntoView({block:'start'});
          return;
        }
      }
      el('day-missing').hidden=false;
      el('day-missing').scrollIntoView({block:'center'});
    }
    const pinned=mine===1 && params.get('capture');
    const target=pinned && receipts.find(r=>r.capture===pinned);
    if (target) el('receipt').value=target.path;
    metrics(); await receipt(target?'':example?.valid, Boolean(pinned&&!target));
  } catch {
    if (mine === selection) {
      text('example', 'The selected airport’s data could not be loaded.');
      text('status', 'A data file could not be loaded. Reload to retry.');
    }
  }
}

async function start() {
  try {
    catalog = await json('index.json');
    el('station').replaceChildren(...Object.entries(catalog.stations).map(([k,s]) => option(s.name,k)));
    el('provider').replaceChildren(...Object.entries(catalog.providers).map(([k,name]) => option(name,k)));
    codes=await json('flight-codes.json').catch(()=>({}));
    for (const id of ['station','group','metric','day','period']) {
      if ([...el(id).options].some(o=>o.value===params.get(id))) el(id).value=params.get(id);
    }
    const firstStation = el('station').value;
    const available = catalog.receipts.filter(r => r.station === firstStation);
    const initial = available.find(r => r.provider === 'noaa-gfs') ?? available[0];
    if (initial) {
      el('station').value = initial.station;
      el('provider').value = initial.provider;
    }
    if(Object.hasOwn(catalog.providers,params.get('provider'))) el('provider').value=params.get('provider');
    el('group').addEventListener('change',()=>{
      const filter={lead:'day',period:'period',month:'month'}[el('group').value];
      if(filter)el(filter).value='';
      if(series)metrics();
    });
    el('metric').addEventListener('change',chart);
    text('status', `Archive checked ${utc(catalog.checked)} · Captures scheduled every six hours.`);
    el('station').addEventListener('change', () => {
      // A newly added airport can have receipts for only one provider so far.
      const available = catalog.receipts.filter(r => r.station === el('station').value);
      if (available.length && !available.some(r => r.provider === el('provider').value)) {
        el('provider').value = available[0].provider;
      }
      changeSeries();
    });
    el('provider').addEventListener('change', changeSeries);
    for (const id of ['month','day','period']) el(id).addEventListener('change', () => { if (series) metrics(); });
    el('receipt').addEventListener('change', () => {clearDay();receipt();});
    el('valid-hour').addEventListener('change', () => {clearDay();showHour();});
    await changeSeries();
    if(['#accuracy','#threshold'].includes(location.hash))el(location.hash.slice(1)).scrollIntoView();
  } catch { text('status','The archive could not be loaded. Reload to retry.'); }
}
start();
