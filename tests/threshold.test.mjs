import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyHours} from '../web/threshold.mjs';

const archive = path => JSON.parse(readFileSync(new URL('../web/data/'+path, import.meta.url)));
test('Halifax GFS on Dec 6 includes a measured below-zero miss at noon UTC', () => {
  const receipt = archive('receipts/2026-12/20261206T06-halifax-noaa-gfs.json');
  const grouped = classifyHours(receipt,archive('observed/halifax.json'),'2026-12-10T00:00:00Z',1,0,'below');
  assert.deepEqual([grouped.hit.length,grouped.miss.length,grouped.falseAlarm.length,grouped.correct.length], [5,1,0,2]);
  assert.deepEqual(grouped.miss[0], {valid:'2026-12-06T12:00:00Z',forecast:0.6,actual:-0.4});
});
test('edge values, flags, missing and future hours and disjoint elapsed days', () => {
  const stamps = [0,3,6,9,12,15,18,24,27].map(h => new Date(h*3600000).toISOString());
  const receipt = {capture_utc:stamps[0], points:stamps.map(valid=>[valid,0])};
  const readings = Object.fromEntries(stamps.map(valid=>[valid,[0,null]]));
  delete readings[stamps[1]];
  readings[stamps[2]] = [-4,'E'];
  readings[stamps[3]] = [null,null];
  readings[stamps[4]] = [-2,null];
  const run = (day,rule,checked=8)=>classifyHours(receipt,readings,stamps[checked],day,0,rule);
  assert.equal(run(1,'below').correct.length,3);
  assert.equal(run(1,'above').falseAlarm[0].valid, stamps[4]);
  assert.equal(run(1,'above',6).excluded,4);
  assert.equal(run(2,'above').total,1);
  assert.throws(()=>classifyHours(receipt,readings,stamps[8],1,NaN,'below'));
});
