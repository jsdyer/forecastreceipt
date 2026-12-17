export function localDay(valid, zone) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date(valid));
  const value = code => parts.find(p => p.type === code).value;
  return ['year','month','day'].map(value).join('-');
}

export function archiveLink(station, valid) {
  if (!/^[A-Z0-9]{7}$/.test(station.climate_id)) return null;
  const day = localDay(valid, station.zone);
  return 'https://coolcode.ca/weatherarchive/?'+new URLSearchParams({
    a:station.climate_id,from:day,through:day,metric:'MEAN_TEMPERATURE'
  })+'#results';
}

// A stale link must never silently open a different airport or forecast.
export function requestedDay(params,index,catalog,series) {
  const date=params.get('on'), id=params.get('climate'), station=catalog.stations[series.station];
  const s=index?.stations?.[id];
  if (['station','climate','on','provider'].some(k=>params.getAll(k).length!==1) ||
      params.get('provider')!=='noaa-gfs' || series.provider!=='noaa-gfs' ||
      params.get('station')!==series.station || id!==station.climate_id ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || index?.schema!==1 || index.checked!==catalog.checked ||
      s?.station!==series.station || s.zone!==station.zone) return null;
  const pair=s.days?.[date];
  if(!Array.isArray(pair) || pair.length!==2) return null;
  const [capture,valid]=pair, r=series.receipts.find(x=>x.capture===capture);
  const obs=series.observed[valid];
  if (!r || !Number.isFinite(obs?.[0]) || obs[1] || !(Date.parse(capture)<Date.parse(valid)) ||
      !(Date.parse(valid)<=Date.parse(index.checked)) || localDay(valid,s.zone)!==date) return null;
  return {date,id,valid,capture,path:r.path};
}

export function verifyHour(doc, selection) {
  return doc.station_id===selection.id && doc.provider==='noaa-gfs' &&
    doc.capture_utc===selection.capture &&
    doc.points.some(([valid,t])=>valid===selection.valid && Number.isFinite(t));
}
