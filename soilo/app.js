{
const {html,useState,useMemo,rng,normal,mean,median,pct,num,by,SER,useHash,Shell,Badge,KPI,Bars,Line,Insights,Table,Assistant,Value,Script}=K;

// ---------- Synthetic telemetry: 6 plots, one ESP32-style node each, hourly for 14 days ----------
const DAYS=14,H=DAYS*24,START=new Date(2026,11,1); // 1–14 Dec 2026 (synthetic)
const PLOTS=[
  {id:'P1',dev:'N-101',name:'Plot 1 · north beds',wet:62,irr:72},
  {id:'P2',dev:'N-102',name:'Plot 2 · shade house',wet:58,irr:60},
  {id:'P3',dev:'N-103',name:'Plot 3 · herb terrace',wet:55,irr:72},
  {id:'P4',dev:'N-104',name:'Plot 4 · south beds',wet:60,irr:66},
  {id:'P5',dev:'N-105',name:'Plot 5 · nursery',wet:65,irr:48},
  {id:'P6',dev:'N-106',name:'Plot 6 · tank side',wet:57,irr:72}];
const METRICS=[
  {k:'temp',name:'Air temperature',unit:'°C',lo:-10,hi:60,dp:1},
  {k:'hum',name:'Relative humidity',unit:'%',lo:0,hi:100,dp:0},
  {k:'moist',name:'Soil moisture',unit:'% VWC',lo:0,hi:100,dp:1},
  {k:'water',name:'Tank water level',unit:'cm',lo:0,hi:150,dp:0},
  {k:'ph',name:'Soil pH',unit:'pH',lo:3,hi:10,dp:2}];
const label=t=>{const d=new Date(START.getTime()+t*3600e3);return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})+' '+String(d.getHours()).padStart(2,'0')+'h'};

function generate(){
  const r=rng(20261218),rec=[];
  PLOTS.forEach((p,pi)=>{
    let moist=p.wet,water=120-pi*6,ph=6.4+pi*.06;
    for(let t=0;t<H;t++){
      const h=t%24,day=Math.floor(t/24);
      const temp=24+6*Math.sin((h-9)/24*2*Math.PI)+normal(r)*.6+pi*.3+(p.id==='P6'&&day===7&&h>=13&&h<=15?7:0); // short heat event on Plot 6
      const hum=Math.min(98,Math.max(25,68-2.2*(temp-24)+normal(r)*2.5));
      // drying, faster in the afternoon; scheduled irrigation at 06h every irr hours
      moist-=.18+.12*Math.max(0,Math.sin((h-9)/24*2*Math.PI))+r()*.04;
      const skip=p.id==='P4'&&day>=9&&day<=12;
      if(skip)moist-=.22; // exposed beds dry faster while irrigation is missed // missed irrigation: a real environmental event, not a fault
      if(h===6&&t%p.irr<24&&!skip){moist=Math.min(p.wet+4,moist+22);water-=9}
      if(water<35)water=125; // refill
      ph+=normal(r)*.01;
      rec.push({dev:p.dev,plot:p.id,t,temp:+temp.toFixed(1),hum:+hum.toFixed(1),moist:+Math.max(3,moist+normal(r)*.4).toFixed(1),water:+(water+normal(r)*.5).toFixed(0),ph:+ph.toFixed(2)});
    }
  });
  // ---- injected sensor/data faults (documented so the quality checks can be verified) ----
  const out=[];
  for(const x of rec){
    if(x.dev==='N-103'&&((x.t>=50&&x.t<68)||(x.t>=170&&x.t<182)||(x.t>=260&&x.t<284)))continue; // Wi-Fi drop-outs
    if(x.dev==='N-105'&&x.t>=210&&x.t<240)x.hum=99.9;                                              // stuck humidity sensor
    if(x.dev==='N-102'&&[40,41,133,201,202,203,288].includes(x.t)){x.temp=85.0;x.hum=104.0}        // impossible spikes
    out.push(x);
    if(x.dev==='N-106'&&x.t%23===0)out.push({...x});                                               // duplicate transmissions
  }
  return out;
}

// ---------- Data-quality rules (documented, deterministic) ----------
function quality(rec){
  const devs={};
  for(const p of PLOTS)devs[p.dev]={dev:p.dev,plot:p.id,name:p.name,expected:H,received:0,dup:0,invalid:0,stuck:0,valid:0,rows:new Map()};
  for(const x of rec){const d=devs[x.dev];d.received++;if(d.rows.has(x.t)){d.dup++;continue}d.rows.set(x.t,{...x})}
  for(const d of Object.values(devs)){
    const rows=[...d.rows.values()].sort((a,b)=>a.t-b.t);
    for(const x of rows)x.bad=METRICS.some(m=>x[m.k]<m.lo||x[m.k]>m.hi);
    // flatline: 6+ consecutive identical humidity readings
    let run=1;for(let i=1;i<=rows.length;i++){if(i<rows.length&&rows[i].hum===rows[i-1].hum&&rows[i].t===rows[i-1].t+1)run++;else{if(run>=6)for(let k=i-run;k<i;k++)rows[k].stuck=true;run=1}}
    d.unique=rows.length;d.missing=H-rows.length;d.invalid=rows.filter(x=>x.bad).length;d.stuck=rows.filter(x=>x.stuck&&!x.bad).length;
    d.valid=rows.filter(x=>!x.bad&&!x.stuck).length;d.validRate=d.valid/H;d.series=rows;
    d.issue=[d.missing&&'missing',d.invalid&&'out of range',d.stuck&&'stuck sensor',d.dup&&'duplicates'].filter(Boolean).join(', ')||'none';
  }
  return devs;
}

// ---------- Anomalies on valid readings only ----------
// SD floor per metric stops tiny natural drift (e.g. pH ±0.01) from being flagged.
const FLOOR={temp:1,hum:3,ph:.1};
function anomalies(devs,thr){
  const list=[];
  for(const d of Object.values(devs)){
    const v=d.series.filter(x=>!x.bad&&!x.stuck);
    for(const m of METRICS){
      if(m.k==='moist'){let on=false;for(const x of v){const below=x.moist<thr;if(below&&!on)list.push({dev:d.dev,plot:d.plot,t:x.t,metric:m,v:x.moist,why:`below the ${thr}% alert threshold`});on=below}}
      else if(m.k==='ph')for(let i=24;i<v.length;i++){
        const w=v.slice(i-24,i).map(x=>x.ph),mu=mean(w),sd=Math.max(FLOOR.ph,Math.sqrt(mean(w.map(a=>(a-mu)**2))));
        if(Math.abs(v[i].ph-mu)/sd>3.5)list.push({dev:d.dev,plot:d.plot,t:v[i].t,metric:m,v:v[i].ph,why:`${((v[i].ph-mu)/sd).toFixed(1)} SD from the previous 24 h`});
      }
      else if(m.k!=='water'){
        // daily-cycle aware: compare with the same hour on the previous 3 days, robust spread (MAD)
        const at=new Map(v.map(x=>[x.t,x[m.k]])),res=[];
        for(const x of v){const b=[24,48,72].map(k=>at.get(x.t-k)).filter(y=>y!=null);if(b.length>=2)res.push({x,r:x[m.k]-mean(b)})}
        const med=median(res.map(o=>o.r)),sd=Math.max(FLOOR[m.k],1.4826*median(res.map(o=>Math.abs(o.r-med))));
        for(const o of res)if(Math.abs(o.r-med)/sd>4)list.push({dev:d.dev,plot:d.plot,t:o.x.t,metric:m,v:o.x[m.k],why:`${o.r>0?'+':''}${num(o.r,1)} ${m.unit} vs same hour on previous days`});
      }
    }
  }
  return list.sort((a,b)=>a.t-b.t);
}

const DATA=generate();
const TABS=[{id:'dashboard',label:'Monitoring dashboard'},{id:'quality',label:'Sensor data quality'},{id:'assistant',label:'AI insights assistant'},{id:'project',label:'My IoT garden project'},{id:'value',label:'Business value'},{id:'demo',label:'Demo script'}];

function App(){
  const route=useHash(TABS);
  const [plot,setPlot]=useState('P4');const [metric,setMetric]=useState('moist');const [range,setRange]=useState('14');const [thr,setThr]=useState(20);
  const devs=useMemo(()=>quality(DATA),[]);
  const anom=useMemo(()=>anomalies(devs,thr),[devs,thr]);
  const from=H-(+range)*24;
  const D=Object.values(devs);
  const sel=D.find(d=>d.plot===plot);const M=METRICS.find(m=>m.k===metric);
  const tot={exp:D.length*H,rec:D.reduce((s,d)=>s+d.received,0),uniq:D.reduce((s,d)=>s+d.unique,0),valid:D.reduce((s,d)=>s+d.valid,0)};
  const inRange=anom.filter(a=>a.t>=from);
  const last24=D.map(d=>({d,v:mean(d.series.filter(x=>x.t>=H-24&&!x.bad&&!x.stuck).map(x=>x.moist))}));
  const worst=[...D].sort((a,b)=>a.validRate-b.validRate);
  const lowM=[...last24].sort((a,b)=>a.v-b.v)[0];
  const p4=devs['N-104'].series.filter(x=>!x.bad&&!x.stuck&&x.moist<thr);

  const insights=[
    {title:`${worst[0].dev} (${worst[0].name}) has the lowest valid-record rate: ${pct(worst[0].valid,H)}`,
     body:`${num(worst[0].missing)} of ${H} hourly readings never arrived, in ${3} separate gaps. Missing data, not the plot, is the cause, so trends for this plot are least reliable.`,
     action:'Check Wi-Fi coverage and power at that node; add an offline buffer that re-sends readings after reconnecting. Track valid-record rate weekly.'},
    {title:`${devs['N-105'].stuck} humidity readings from N-105 were frozen at 99.9%`,
     body:'A value repeated for 30 hours looks plausible on a chart but is physically unlikely; a simple flatline rule catches it before it reaches reports or AI answers.',
     action:'Exclude flatlined readings from aggregates, alert the field team after 6 identical hours, and log the rule so reports are reproducible.'},
    p4.length?{title:`Plot 4 soil moisture fell below ${thr}% (low of ${num(Math.min(...p4.map(x=>x.moist)),1)}% on ${label(p4.reduce((a,b)=>b.moist<a.moist?b:a).t)})`,
     body:`N-104 data is ${pct(devs['N-104'].valid,H)} valid, so this is an environmental signal, not a sensor fault: no moisture rise appears from 10 to 13 Dec, when the plot’s scheduled irrigation would normally show.`,
     action:'Separate “data problem” alerts from “field condition” alerts so the team acts on the right one; confirm with the field record before any recommendation.'}:
    {title:`No plot crossed the ${thr}% moisture alert threshold`,body:'At this threshold every valid moisture reading stays above the alert line; raise the threshold to see which plots approach it first.',
     action:'Separate “data problem” alerts from “field condition” alerts so the team acts on the right one; confirm with the field record before any recommendation.'},
    {title:`${num(devs['N-102'].invalid)} impossible readings (85 °C, 104% RH) from N-102 and ${num(devs['N-106'].dup)} duplicate transmissions from N-106`,
     body:'Without range and de-duplication rules these would inflate averages and counts in dashboards and sustainability reports.',
     action:'Apply range checks and (device, timestamp) de-duplication at ingestion; report the exception count with every export.'}];

  const ans=q=>{
    const s=q.toLowerCase();
    if(/fertili|pesticid|spray|dose|which crop|yield|treat|disease|should i (add|apply|plant)/.test(s))return{refused:true,
      text:'I can’t give agronomic advice from sensor data alone. This data shows moisture, temperature, humidity, pH and tank level; it has no nutrient tests, crop stage or field observations. I can show the latest readings for that plot, and an agronomist or the field record should make the recommendation.',
      source:'refusal rule: no recommendation without supporting evidence in the data'};
    if(/worst|quality|reliab|bad data|faulty|which device/.test(s))return{text:`${worst[0].dev} has the lowest valid-record rate (${pct(worst[0].valid,H)}), mainly from missing readings. Ranking all devices:`,
      bars:worst.map(d=>({label:d.dev,value:100*d.validRate,display:pct(d.valid,H),color:d.validRate<.95?'var(--s2)':'var(--s1)'})),source:`${D.length} devices × ${H} expected hourly readings; rules: range, flatline, de-duplication`};
    if(/missing|gap|offline|drop/.test(s)){const g=D.filter(d=>d.missing);return{text:`${num(D.reduce((a,d)=>a+d.missing,0))} hourly readings are missing across the fleet (${pct(tot.exp-tot.uniq,tot.exp)} of expected).`,
      table:{cols:[{k:'dev',h:'Device'},{k:'missing',h:'Missing',num:true},{k:'rate',h:'Completeness',num:true}],rows:g.map(d=>({dev:d.dev,missing:d.missing,rate:pct(d.unique,H)}))},source:'expected = 24 readings per device per day'}}
    if(/moist|irrigat|dry|water stress/.test(s))return{text:`Average soil moisture over the last 24 hours (valid readings only). Lowest: ${lowM.d.name} at ${num(lowM.v,1)}% VWC.`,
      bars:last24.map(x=>({label:x.d.plot,value:x.v,display:num(x.v,1)+'%'})),fmt:v=>num(v,1),source:'last 24 h, out-of-range and flatlined readings excluded'};
    if(/plot ?4|why.*flag|anomal|alert/.test(s)){const a=[...inRange.filter(x=>x.plot==='P4'),...inRange.filter(x=>x.plot!=='P4')].slice(0,8);return{text:`${inRange.length} anomal${inRange.length===1?'y':'ies'} in the selected ${range}-day window. ${p4.length?`Plot 4 is flagged because ${p4.length} valid hourly moisture readings sit below ${thr}%; its data is complete, so it is a field condition, not a sensor fault.`:`Plot 4 has no readings below ${thr}% at this threshold.`}`,
      table:{cols:[{k:'w',h:'When'},{k:'d',h:'Device'},{k:'m',h:'Metric'},{k:'v',h:'Value',num:true},{k:'y',h:'Rule'}],rows:a.map(x=>({w:label(x.t),d:x.dev,m:x.metric.name,v:num(x.v,x.metric.dp),y:x.why}))},
      source:'same-hour baseline (temperature, humidity), trailing 24 h z-score (pH), moisture alert threshold'}}
    if(/temp|hot|heat/.test(s))return{text:'Mean air temperature by plot over 14 days (valid readings):',bars:D.map(d=>({label:d.plot,value:mean(d.series.filter(x=>!x.bad).map(x=>x.temp)),display:num(mean(d.series.filter(x=>!x.bad).map(x=>x.temp)),1)+' °C'})),source:'out-of-range spikes on N-102 excluded'};
    if(/tank|water level|refill/.test(s))return{text:'Latest tank level per node:',bars:D.map(d=>{const l=d.series[d.series.length-1];return{label:d.plot,value:l.water,display:l.water+' cm'}}),source:'last received reading per device'};
    return{text:'In this demo I can answer about data quality, missing readings, anomalies, soil moisture, temperature and tank level. Try one of the suggested questions.',source:'supported intents list'};
  };

  const tabs={
  dashboard:html`<section>
      <div class="filters">
        <label>Plot<select id="plot" value=${plot} onChange=${e=>setPlot(e.target.value)}>${PLOTS.map(p=>html`<option key=${p.id} value=${p.id}>${p.name}</option>`)}</select></label>
        <label>Parameter<select id="metric" value=${metric} onChange=${e=>setMetric(e.target.value)}>${METRICS.map(m=>html`<option key=${m.k} value=${m.k}>${m.name}</option>`)}</select></label>
        <label>Period<select id="range" value=${range} onChange=${e=>setRange(e.target.value)}><option value="14">Last 14 days</option><option value="7">Last 7 days</option><option value="3">Last 3 days</option></select></label>
        <label>Moisture alert threshold: ${thr}%<input id="thr" type="range" min="10" max="35" value=${thr} onInput=${e=>setThr(+e.target.value)}/></label>
        <${Badge} k="syn"/>
      </div>
      <div class="grid">
        <${KPI} label="Readings received" value=${num(tot.rec)} sub=${`of ${num(tot.exp)} expected (6 nodes × 336 h)`}/>
        <${KPI} label="Completeness" value=${pct(tot.uniq,tot.exp)} sub="unique hourly readings ÷ expected" tone=${tot.uniq/tot.exp<.98?'warn':''}/>
        <${KPI} label="Valid-record rate" value=${pct(tot.valid,tot.exp)} sub="valid unique readings ÷ expected"/>
        <${KPI} label="Nodes with data issues" value=${D.filter(d=>d.issue!=='none').length+' of '+D.length} tone="warn"/>
        <${KPI} label=${`Anomalies (${range} days)`} value=${inRange.length} sub="valid readings only"/>
        <${KPI} label="Lowest soil moisture, last 24 h" value=${num(lowM.v,1)+'%'} sub=${lowM.d.name} tone=${lowM.v<thr?'bad':''}/>
      </div></section>
    <section class="panel"><h3>${M.name} · ${sel.name} <small>(${M.unit})</small></h3>
      <p class="mute" style=${{fontSize:'14px'}}>Gaps are missing or rejected readings. Red dots are anomalies on valid data; hover for values.</p>
      <${Line} xLabels=${Array.from({length:H-from},(_,i)=>label(from+i))}
        series=${[{name:M.name,color:'var(--s1)',values:Array.from({length:H-from},(_,i)=>{const x=sel.rows.get(from+i);return x&&!x.bad&&!x.stuck?x[metric]:null})}]}
        marks=${inRange.filter(a=>a.plot===plot&&a.metric.k===metric).map(a=>({i:a.t-from,v:a.v,label:label(a.t)+': '+a.why}))}
        bands=${metric==='moist'?[{y0:0,y1:thr,fill:'light-dark(#fde2e2,#3b1414)'}]:null} yFmt=${v=>num(v,M.dp)}/></section>
    <section class="g2">
      <div class="panel"><h3>Average soil moisture, last 24 h</h3><${Bars} rows=${last24.map((x,i)=>({label:x.d.name,value:x.v,display:num(x.v,1)+'%',color:x.v<thr?'var(--s8)':'var(--s1)'}))}/></div>
      <div class="panel"><h3>Valid-record rate by node</h3><${Bars} max=${100} rows=${D.map(d=>({label:d.dev,value:100*d.validRate,display:pct(d.valid,H),color:d.validRate<.95?'var(--s2)':'var(--s1)'}))}/></div>
    </section>
    <section><h2>Actionable insights</h2><${Insights} items=${insights}/></section>`,
  quality:html`<section><h2>Sensor data quality <${Badge} k="syn"/></h2>
      <p>Four documented rules run before any chart, KPI or AI answer uses a reading. The same rules would be the first thing I would write down and test with your data team.</p>
      <${Table} cols=${[{k:'dev',h:'Node'},{k:'plot',h:'Plot'},{k:'expected',h:'Expected',num:true},{k:'received',h:'Received',num:true},{k:'dup',h:'Duplicates',num:true},{k:'missing',h:'Missing',num:true},{k:'invalid',h:'Out of range',num:true},{k:'stuck',h:'Flatlined',num:true},{k:'v',h:'Valid rate',num:true,f:d=>pct(d.valid,H)},{k:'issue',h:'Issue'}]} rows=${D}/>
      <p class="mute" style=${{marginTop:'8px'}}>Check: received − duplicates = unique; unique + missing = expected; valid = unique − out of range − flatlined. Totals: ${num(tot.rec)} received, ${num(tot.rec-tot.uniq)} duplicates, ${num(tot.exp-tot.uniq)} missing, ${num(tot.valid)} valid.</p></section>
    <section class="g2">
      <div class="zone"><h3>Rules</h3><ul class="tight">
        <li><b>De-duplication:</b> one reading per (node, hour); repeats are counted and dropped.</li>
        <li><b>Completeness:</b> 24 readings expected per node per day.</li>
        <li><b>Physical range:</b> temperature −10 to 60 °C, humidity and moisture 0–100%, pH 3–10.</li>
        <li><b>Flatline:</b> 6 or more identical consecutive humidity values mark a stuck sensor.</li></ul></div>
      <div class="zone"><h3>Anomaly rules (valid data only)</h3><ul class="tight">
        <li>Temperature and humidity: more than 4 robust standard deviations from the same hour on the previous three days, so the normal day–night cycle is not flagged.</li><li>pH: more than 3.5 standard deviations from the trailing 24-hour mean.</li>
        <li>Soil moisture: crossing below a configurable alert threshold (now ${thr}%). The threshold is an example setting, not agronomic guidance.</li>
        <li>Faults are kept apart from field conditions so alerts go to the right team.</li></ul></div></section>`,
  assistant:html`<section><h2>AI insights assistant</h2><${Assistant}
      intro="Ask about the synthetic field data. Every answer names the readings and rules it used, and the assistant declines questions the data cannot support."
      suggestions=${['Which device has the worst data quality?','Why is Plot 4 flagged?','Average soil moisture by plot','How many readings are missing?','Should I add fertiliser to Plot 2?']}
      answer=${ans} placeholder="e.g. Which plots are driest?"/></section>
    <section class="zone"><h3>How I would test a real AI assistant <${Badge} k="prop"/></h3>
      <ul class="tight"><li>Build a question set with known answers from field records and measured readings.</li>
      <li>Score answer accuracy and the unsupported-claim rate; check every number is traceable to source rows.</li>
      <li>Include questions that should be refused, as I did in QueryPilot (5 of 5 refused correctly).</li></ul></section>`,
  project:html`<section><h2>Medicinal garden plant-health monitoring, IIITDM Jabalpur <${Badge} k="done"/></h2>
      <p>My college project: an environmental monitoring system for the institute’s medicinal garden. I contributed to the ideation, wrote the device code, set up the connectivity and dashboards, analysed the readings, and took part in the short on-site installation.</p>
      <div class="arch">
        <div><b>Sensors</b>Temperature, humidity and water level</div>
        <div><b>ESP32</b>Reads sensors, sends data over Wi-Fi</div>
        <div><b>Blynk</b>Mobile monitoring</div>
        <div><b>ThingsBoard</b>Dashboards and history</div>
        <div><b>Analysis</b>Reviewing readings and trends</div></div></section>
    <section class="g2">
      <div class="zone"><h3>What carried over into this prototype <${Badge} k="prop"/></h3><ul class="tight">
        <li>From one garden to many plots and nodes, each with a device ID.</li>
        <li>Data-quality rules before dashboards: gaps, duplicates, impossible and frozen values.</li>
        <li>Anomalies split into sensor faults and field conditions.</li>
        <li>An assistant that answers only from the readings and declines unsupported advice.</li></ul></div>
      <div class="zone"><h3>Since then</h3><ul class="tight">
        <li>Data Analyst Intern, Care.fi: funnel KPIs, data validation, reporting to Product and Operations.</li>
        <li>BI & Revenue Operations Intern, IVISH: 50,000+ records validated, 8+ KPI dashboards.</li>
        <li>QueryPilot: AI text-to-SQL with a benchmark of 24 of 26 correct (92.3%).</li></ul></div></section>`,
  value:html`<${Value}
      problem=${html`<p>Environmental readings come from many devices, plots and sites. Gaps, faulty sensors and duplicates make it hard to trust dashboards, sustainability evidence and AI-generated insights built on them.</p>`}
      why=${['Built a working ESP32 + Blynk + ThingsBoard monitoring system for a real garden.','Validated 50,000+ records and maintained 8+ KPI dashboards (IVISH).','Measured AI answer quality on a benchmark (QueryPilot: 92.3%, 5 of 5 refusals).']}
      help=${[{a:'Telemetry data trust',b:'Write and test rules for missing, duplicate, invalid and frozen readings; publish an exceptions report.',c:'Rule catalogue, baseline valid-record rate per device'},
              {a:'Product adoption',b:'Track device activation, active devices and repeat readings by customer and site.',c:'Activation and 30-day usage dashboard'},
              {a:'AI insight reliability',b:'Create a test set of field questions with known answers; check every number against source readings.',c:'Benchmark, accuracy and unsupported-claim report'}]}
      growth=${['More trustworthy sustainability and evidence reports for customers.','Earlier detection of device faults, fewer field visits wasted on data problems.','Higher confidence in AI answers, which supports wider use of the assistant.']}
      metrics=${[{m:'Valid-record rate',d:'Valid unique readings ÷ expected readings, per device and site',w:'Trust in every downstream number'},
                 {m:'Exception resolution time',d:'Median hours from fault flag to fix',w:'Field operations efficiency'},
                 {m:'Device activation / 30-day repeat usage',d:'Devices sending data within X days of install; devices active 30 days later',w:'Adoption and retention'},
                 {m:'AI answer accuracy / unsupported-claim rate',d:'Correct answers ÷ test questions; answers with a claim not found in the data',w:'AI reliability'}]}/>`,
  demo:html`<${Script} company="Soilo" steps=${[
      {t:'0:00–0:15',say:'Hi, I’m Hemlata, an IIITDM Jabalpur graduate. In college I built an ESP32 monitoring system for our medicinal garden with Blynk and ThingsBoard. Since then I’ve worked as a data analyst. This is a small prototype I made for Soilo on synthetic data.',show:'My IoT garden project tab, architecture strip.'},
      {t:'0:15–0:45',say:'Here are six plots with one node each, hourly readings for two weeks. Before any chart, every reading goes through four rules: duplicates, completeness, physical range and frozen sensors. The fleet is about 97% complete, but one node loses Wi-Fi and is far below the others.',show:'Dashboard KPIs, then the Sensor data quality table.'},
      {t:'0:45–1:10',say:'This matters because a frozen humidity sensor at 99.9% looks normal on a chart. Plot 4 is different: its data is clean, and moisture really drops after a missed irrigation. I keep sensor faults and field conditions apart so the right team gets the alert.',show:'Trend chart for Plot 4, moisture, with the threshold band and red dots.'},
      {t:'1:10–1:35',say:'The assistant answers only from the readings and shows what it used. If I ask about fertiliser, it declines, because the data can’t support that advice. In my QueryPilot project, I measured this kind of behaviour on a benchmark.',show:'Assistant: ask “Why is Plot 4 flagged?” then the fertiliser question.'},
      {t:'1:35–2:00',say:'At Soilo I’d like to own telemetry data quality, device adoption metrics and testing of AI insights, measured by valid-record rate and answer accuracy. Could we have a 15-minute conversation about where this would help most?',show:'Business value tab, success metrics table.'}]}/>`};
  return html`<${Shell} company="Soilo" title="Field telemetry you can trust before you act on it"
    lede="A synthetic six-plot sensor network with data-quality checks, anomaly detection and a grounded insights assistant, built on my own ESP32 medicinal-garden monitoring project."
    tabs=${TABS} route=${route}>${tabs[route]}</${Shell}>`;
}
K.boot(App);
}
