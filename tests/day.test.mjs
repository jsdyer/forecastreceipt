import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveLink,requestedDay,verifyHour} from '../web/day.mjs';

const st={climate_id:'8202251',zone:'America/Halifax'};
const checked='2026-12-08T00:00:00Z';
const capture='2026-12-06T14:00:00Z',valid='2026-12-07T03:00:00Z';
const data={schema:1,checked,stations:{8202251:{station:'halifax',zone:st.zone,
  days:{'2026-12-06':[capture,valid]}}}};
const series={station:'halifax',provider:'noaa-gfs',receipts:[{capture,path:'test.json'}],observed:{[valid]:[0,'']}};
const catalog={checked,stations:{halifax:st}};
const params=new URLSearchParams('station=halifax&climate=8202251&provider=noaa-gfs&on=2026-12-06');
test('Check the saved forecast against the local day, climate id, receipt and observation',()=>{
  assert.match(archiveLink(st,valid),/a=8202251&from=2026-12-06&through=2026-12-06/);
  const target=requestedDay(params,data,catalog,series);
  assert.equal(target.valid,valid);
  const doc={station_id:st.climate_id,provider:series.provider,capture_utc:capture,points:[[valid,0]]};
  assert.equal(verifyHour(doc,target),true);
  assert.equal(verifyHour({...doc,station_id:'8103201'},target),false);
  assert.equal(requestedDay(params,{...data,checked:'stale'},catalog,series),null);
  assert.equal(requestedDay(params,data,catalog,{...series,observed:{[valid]:[1,'M']}}),null);
  assert.equal(requestedDay(new URLSearchParams(params+'&climate=8202251'),data,catalog,series),null);
});
