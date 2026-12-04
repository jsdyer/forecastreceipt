import {groups, weeks} from './model.mjs';
const el = id => document.getElementById(id);
const fmt = n => n == null ? '—' : Number(n.toFixed(2)).toFixed(2) + ' °C';
const bias = n => n == null ? '—' : (Number(n.toFixed(2))>0 ? '+' : '') + fmt(n);
const date = s => new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s));
const rowLabel = r => r.label + ' · ' + (r.matched ? 'average miss ' + fmt(r.mae) + ' · bias ' + bias(r.bias) + ' · ' + r.matched + ' matches' : 'no matches');
function comparison(rows) {
  const [a,b] = weeks(rows);
  if (!a?.matched) return 'A week comparison needs matches in both seven-day windows. The latest window ends on the most recent matched local date.';
  const diff = b.mae-a.mae;
  const verdict = Math.abs(diff)<.005 ? 'Average misses differed by less than 0.01 °C.' :
    'The average miss was '+fmt(Math.abs(diff))+(diff>0 ? ' larger' : ' smaller')+' in the later week.';
  const detail = r => date(r.first)+' – '+date(r.last)+' averaged '+fmt(r.mae)+' ('+r.matched+' matches across '+r.days+' of 7 days).';
  return [verdict,detail(a),detail(b),'Days may be incomplete. Weather, lead times and coverage can change between weeks.'].join(' ');
}
const svg = (name, attrs, value='') => {
  const n = document.createElementNS('http://www.w3.org/2000/svg',name);
  for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  n.textContent=value;
  return n;
};
let plotted = [];
function draw() {
  const chart=el('graph'), mode=el('group').value, metric=el('metric').value;
  chart.replaceChildren();
  if (!plotted.some(r=>r.matched)) return;
  const width=Math.max(220,chart.clientWidth), x0=43, span=width-x0-10;
  const limit=Math.max(1,Math.ceil(Math.max(...plotted.map(r=>Math.abs(r[metric])))));
  const signed=metric==='bias', base=signed?109:198, scale=(signed?89:178)/limit;
  chart.setAttribute('viewBox','0 0 '+width+' 243');
  chart.setAttribute('aria-label',(signed?'Mean signed error':'Mean absolute error')+' in degrees Celsius. Exact values follow the chart.');
  for(const value of signed ? [-limit,-limit/2,0,limit/2,limit] : [0,limit/2,limit]) {
    const y=base-scale*value;
    chart.append(svg('line',{x1:x0,x2:x0+span,y1:y,y2:y,stroke:value?'#cbd6cc':'#18372f'}),
      svg('text',{x:x0-6,y:y+4,'text-anchor':'end'},String(value)));
  }
  const step=span/plotted.length, labelEvery=Math.max(1,Math.ceil(83/step));
  plotted.forEach((r,i)=>{
    const x=x0+(i+.5)*step, value=r[metric], y=base-scale*(value||0);
    const size=Math.min(44,.73*step);
    const g=svg('g',{});
    g.append(svg('title',{},rowLabel(r)));
    if (value!=null) {
      g.append(svg('rect',{x:x-size/2,y:Math.min(y,base),width:size,height:Math.max(1,Math.abs(y-base)),fill:signed?(value<0?'#27679a':'#b64a21'):'#21684d'}));
      if(step>56)g.append(svg('text',{x,y:y+(value<0?15:-6),'text-anchor':'middle'},value.toFixed(2)));
    } else if(step>18) g.append(svg('text',{x,y:base-6,'text-anchor':'middle'},'—'));
    g.append(svg('rect',{x:x-step/2,y:0,width:step,height:200,fill:'transparent'}));
    const inspect=()=>{el('point').textContent=rowLabel(r);};
    g.addEventListener('pointerenter',inspect);
    g.addEventListener('click',inspect);
    chart.append(g);
    if(mode==='date'||mode==='month'){
      const last=i===plotted.length-1;
      if(last || (!i && plotted.length>1) || (i%labelEvery===0 && (plotted.length-1-i)*step>=90 && i*step>=90)){
        chart.append(svg('text',{x:last?x0+span:i?x:x0,y:228,'text-anchor':last?'end':i?'middle':'start'},
          mode==='date'?date(r.label):r.label));
      }
    }else{
      const short = mode==='period' ? ['Night','AM','PM','Eve'][i] : String(i+1);
      chart.append(svg('text',{x,y:233,'text-anchor':'middle'},step>83?r.label:short));
    }
  });
}
export function plot(rows) {
  const group=el('group').value, metric=el('metric').value;
  plotted=groups(rows,group);
  const latest=plotted.filter(r=>r.matched).at(-1);
  el('comparison').textContent=latest?comparison(rows):'No matching readings for this selection yet. Try another month, airport or lead time.';
  el('plot-area').hidden=!latest;
  el('point').textContent=latest?rowLabel(latest):'';
  el('measure-note').textContent=metric==='mae'?'Average miss (°C). Shorter bars mean closer forecasts.':'Average forecast minus reading (°C). Above zero means too warm, below means too cold. Opposite errors can cancel.';
  el('axis').textContent={date:'Local date of the reading',month:'Local month of the reading',lead:'Days ahead from capture · day 1 covers the first 24 hours',period:'Local time · midnight, 6 am, noon and 6 pm start each block'}[group];
  const body=el('chart-rows');
  body.replaceChildren();
  for(const r of plotted){
    const tr=body.insertRow();
    for(const v of [r.label,fmt(r.mae),bias(r.bias),r.matched+' / '+r.eligible])tr.insertCell().textContent=v;
  }
  draw();
}
new ResizeObserver(draw).observe(el('graph'));
