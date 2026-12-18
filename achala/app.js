{
const {html,useState,useMemo,rng,normal,mean,median,quant,pct,num,by,useHash,Shell,Badge,KPI,Bars,Funnel,Line,Insights,Table,Assistant,Value,Script}=K;

// ---------- Synthetic hospital encounters: 28 days (2–29 Nov 2026), plus 12 warm-up days for bed census ----------
const DAYS=28,WARM=12,BEDS=50,START=new Date(2026,10,2);
const DEPTS=[
  {k:'GM',name:'General Medicine',share:.34,adm:.14,docs:3},
  {k:'OR',name:'Orthopaedics',share:.18,adm:.18,docs:2},
  {k:'CA',name:'Cardiology',share:.15,adm:.22,docs:1.1},
  {k:'PA',name:'Paediatrics',share:.18,adm:.08,docs:2},
  {k:'OG',name:'Obstetrics & Gynaecology',share:.15,adm:.20,docs:1.8}];
const PAYERS=['Self-pay','Insurance / TPA','Government scheme'];
const dayDate=d=>new Date(START.getTime()+d*864e5);
const dlabel=d=>dayDate(d).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
const wk=d=>dayDate(d).getDay(); // 0 Sunday
const hh=m=>`${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(Math.round(m%60)).padStart(2,'0')}`;
// arrival profile by hour (8:00–19:00), peaks late morning
const ARR=[0,0,0,0,0,0,0,0,6,11,14,13,10,8,7,7,6,5,4,0,0,0,0,0];

function generate(){
  const r=rng(4242),E=[];let id=0;
  const pick=(arr,w)=>{let x=r()*w.reduce((a,b)=>a+b,0);for(let i=0;i<arr.length;i++){x-=w[i];if(x<=0)return arr[i]}return arr[arr.length-1]};
  for(let d=-WARM;d<DAYS;d++){
    const dow=((wk(0)+d)%7+7)%7;if(dow===0)continue; // OPD closed Sundays
    const n=Math.round((dow===1?108:dow===6?70:90)+normal(r)*7);
    const load={};
    for(let i=0;i<n;i++){
      const hour=pick([...Array(24).keys()],ARR),reg=hour*60+Math.floor(r()*60);
      const dep=pick(DEPTS,DEPTS.map(x=>x.share));
      load[dep.k+hour]=(load[dep.k+hour]||0)+1;
      E.push({id:'E'+String(++id).padStart(5,'0'),day:d,dow,hour,reg,dep,payer:pick(PAYERS,[.5,.35,.15])});
    }
    // consult wait: queue pressure = arrivals in that dept-hour ÷ doctors on duty
    for(const e of E.filter(x=>x.day===d)){
      const press=load[e.dep.k+e.hour]/e.dep.docs;
      e.wait=Math.max(4,Math.round(10+press*7+(e.dow===1?(e.dep.k==='CA'?22:6):0)+Math.abs(normal(r))*12));
      e.lwbs=r()<.01+Math.max(0,e.wait-30)/900;
      if(e.lwbs)continue;
      e.consult=e.reg+e.wait;
      e.dxOrdered=r()<.55;
      if(e.dxOrdered){e.dxTat=Math.round(35+Math.abs(normal(r))*45+(e.hour>=12&&e.hour<=14?25:0));e.dxDone=r()>.06}
      const advise=r()<e.dep.adm;e.advised=advise;
      const inBed=advise?E.filter(x=>x.admitted&&x.day<=d&&x.dischDay>d).length:0;
      if(advise&&inBed>=BEDS)e.noBed=true;                                      // advised but no bed free
      else if(advise&&r()<.94){
        e.admitted=true;
        const los=Math.max(1,Math.round(Math.exp(1.05+normal(r)*.45)));      // days
        e.dischDay=d+los;
        e.decision=9*60+Math.round(r()*7*60);                                 // discharge decision 09:00–16:00
        let tat=110+Math.abs(normal(r))*60;                                    // minutes: summary, pharmacy, billing
        if(e.payer==='Insurance / TPA')tat+=100+Math.abs(normal(r))*70;        // insurer approval step
        if(e.decision>=14*60)tat+=45;                                          // afternoon handover
        if(((e.dow+los)%7)===0)tat+=90;                                        // Sunday staffing
        e.dTat=Math.round(tat);e.dischTime=e.decision+e.dTat;
      }
    }
  }
  // ---- injected data-quality issues (documented) ----
  const vis=E.filter(e=>e.day>=0);
  vis.forEach((e,i)=>{
    if(i%131===7&&e.consult!=null){e.consultMissing=true}
    if(i%251===11&&e.consult!=null){e.outOfOrder=true;e.consult=e.reg-15}
  });
  return E;
}

const ALL=generate();
const TABS=[{id:'dashboard',label:'Patient journey dashboard'},{id:'discharge',label:'Beds & discharge'},{id:'assistant',label:'Operations assistant'},{id:'carefi',label:'My Care.fi case study'},{id:'value',label:'Business value'},{id:'demo',label:'Demo script',hidden:true}];

function analyse(E){
  const flagged=E.filter(e=>e.consultMissing||e.outOfOrder);
  const clean=E.filter(e=>!e.consultMissing&&!e.outOfOrder);
  const seen=clean.filter(e=>!e.lwbs),lw=clean.filter(e=>e.lwbs);
  const waits=seen.map(e=>e.wait);
  const dxO=seen.filter(e=>e.dxOrdered),dxD=dxO.filter(e=>e.dxDone);
  const adv=seen.filter(e=>e.advised),adm=seen.filter(e=>e.admitted);
  const dis=adm.filter(e=>e.dischDay<DAYS),inpt=adm.length-dis.length;
  return {E,flagged,clean,seen,lw,waits,dxO,dxD,adv,adm,dis,inpt};
}

function App(){
  const route=useHash(TABS);
  const [dep,setDep]=useState('all');const [weeks,setWeeks]=useState('all');const [payer,setPayer]=useState('all');
  const base=useMemo(()=>ALL.filter(e=>e.day>=0&&(dep==='all'||e.dep.k===dep)&&(payer==='all'||e.payer===payer)&&(weeks==='all'||(weeks==='last2'?e.day>=14:e.day<14))),[dep,weeks,payer]);
  const A=useMemo(()=>analyse(base),[base]);
  const W=useMemo(()=>analyse(ALL.filter(e=>e.day>=0)),[]);
  // bed census at 23:59 each day, all departments (uses warm-up admissions)
  const census=useMemo(()=>Array.from({length:DAYS},(_,d)=>ALL.filter(e=>e.admitted&&e.day<=d&&e.dischDay>d).length),[]);
  const occ=census.map(c=>100*c/BEDS);
  const hours=[8,9,10,11,12,13,14,15,16,17,18];
  const byHour=hours.map(h=>A.seen.filter(e=>e.hour===h).map(e=>e.wait));
  const deptRows=DEPTS.map(d=>{const a=analyse(base.filter(e=>e.dep.k===d.k));return{name:d.name,reg:a.clean.length,lw:pct(a.lw.length,a.clean.length),med:num(median(a.waits)),p90:num(quant(a.waits,.9)),adm:pct(a.adm.length,a.seen.length),dt:a.dis.length?num(median(a.dis.map(e=>e.dTat))/60,1)+' h':'–'}}).filter(r=>r.reg);
  const grp=f=>{const c=W.clean.filter(f);return c.length?c.filter(e=>e.lwbs).length/c.length:0};
  const lwHi=grp(e=>e.wait>45),lwLo=grp(e=>e.wait<=30);
  const disW=W.dis;const ins=disW.filter(e=>e.payer==='Insurance / TPA'),oth=disW.filter(e=>e.payer!=='Insurance / TPA');
  const late=disW.filter(e=>e.dischTime>=18*60);
  const peakH=hours[byHour.map(a=>quant(a,.9)||0).indexOf(Math.max(...byHour.map(a=>quant(a,.9)||0)))];
  const daysHigh=occ.filter(o=>o>=90).length;
  const cardio=analyse(ALL.filter(e=>e.day>=0&&e.dep.k==='CA'));const cardMon=cardio.seen.filter(e=>e.dow===1).map(e=>e.wait),cardOth=cardio.seen.filter(e=>e.dow!==1).map(e=>e.wait);

  const insights=[
    {title:`Waits peak for patients arriving at ${peakH}:00, and long waits drive walk-outs`,
     body:`Patients who waited over 45 minutes left without being seen ${pct(lwHi*1e3,1e3)} of the time, against ${pct(lwLo*1e3,1e3)} for waits of 30 minutes or less. Cardiology P90 wait is ${num(quant(cardMon,.9))} min on Mondays vs ${num(quant(cardOth,.9))} min on other days.`,
     action:'Add a doctor or token slot for Cardiology on Monday mornings and send SMS wait-time updates; track LWBS rate and P90 wait weekly by department.'},
    {title:`Insurance / TPA discharges take ${num(median(ins.map(e=>e.dTat))/60,1)} h from decision to exit vs ${num(median(oth.map(e=>e.dTat))/60,1)} h for others`,
     body:`${pct(late.length,disW.length)} of discharges leave after 18:00, which keeps beds blocked into the evening. The extra time sits in the insurer approval step in this synthetic model.`,
     action:'Start insurer pre-authorisation when the discharge is planned (the day before), and measure decision-to-discharge TAT by payer and step.'},
    {title:`Bed occupancy reached 90% or more on ${daysHigh} of ${DAYS} days (peak ${num(Math.max(...occ),0)}%)`,
     body:`Average occupancy is ${num(mean(occ),0)}% of ${BEDS} beds. ${W.adv.filter(e=>e.noBed).length} patients advised admission could not get a bed on full days. Late discharges keep beds blocked when the next day’s admissions arrive.`,
     action:'Use a next-day discharge list and morning discharge target; compare admissions forecast vs expected discharges each afternoon.'},
    {title:`${W.flagged.length} journeys (${pct(W.flagged.length,W.E.length)}) have missing or out-of-order timestamps`,
     body:'They are excluded from wait and TAT calculations and listed for correction, so the KPIs above are computed only on valid journeys.',
     action:'Make consultation start a required event in the queue tool and alert on timestamps that go backwards.'}];

  const ans=q=>{
    const s=q.toLowerCase();
    if(/name|phone|address|aadhaar|contact|identify/.test(s))return{refused:true,text:'I can’t show personal details. This dataset has only anonymised encounter IDs, and patient-identifying information should never be needed for flow analytics.',source:'privacy rule'};
    if(/should .*discharg|ready for discharge|diagnos|treat|medic|clinical/.test(s))return{refused:true,text:'That is a clinical decision for the treating doctor. I can report flow data, such as which admitted patients have a discharge decision pending and how long it has been waiting.',source:'scope rule: operations data only, no clinical advice'};
    if(/longest wait|wait|queue|department/.test(s))return{text:'Median and P90 wait from registration to consultation by department (current filters):',table:{cols:[{k:'name',h:'Department'},{k:'med',h:'Median min',num:true},{k:'p90',h:'P90 min',num:true},{k:'lw',h:'LWBS',num:true}],rows:deptRows},source:`${num(A.seen.length)} consulted encounters; ${A.flagged.length} with bad timestamps excluded`};
    if(/lwbs|left|walk|drop/.test(s))return{text:`${pct(A.lw.length,A.clean.length)} of registered patients left before consultation (${A.lw.length} of ${num(A.clean.length)}). The rate rises with wait time:`,bars:[['≤ 30 min',lwLo],['> 45 min',lwHi]].map(([l,v])=>({label:'Waited '+l,value:100*v,display:pct(v*1e3,1e3)})),source:'LWBS = registered, no consultation recorded'};
    if(/discharg|tat|delay/.test(s))return{text:'Median decision-to-discharge time by payer (all departments):',bars:PAYERS.map(p=>{const a=disW.filter(e=>e.payer===p).map(e=>e.dTat/60);return{label:p,value:median(a),display:num(median(a),1)+' h'}}),source:`${num(disW.length)} completed discharges`};
    if(/bed|occupan|census/.test(s))return{text:`Average occupancy ${num(mean(occ),0)}%, peak ${num(Math.max(...occ),0)}% on ${dlabel(occ.indexOf(Math.max(...occ)))}. Days at 90% or more: ${daysHigh}.`,source:`midnight census ÷ ${BEDS} beds`};
    return{text:'In this demo I can answer about waits, walk-outs (LWBS), discharge delays and bed occupancy. Try a suggested question.',source:'supported intents list'};
  };

  const funnel=[{label:'Registered',n:A.clean.length},{label:'Consulted',n:A.seen.length},{label:'Admitted',n:A.adm.length},{label:'Discharged',n:A.dis.length}];
  const stages=[
    {s:'Registration → consultation',e:A.clean.length,c:A.seen.length,drop:'Left without being seen',m:median(A.waits),p:quant(A.waits,.9),u:'min'},
    {s:'Diagnostics ordered → completed',e:A.dxO.length,c:A.dxD.length,drop:'Tests not completed',m:median(A.dxD.map(e=>e.dxTat)),p:quant(A.dxD.map(e=>e.dxTat),.9),u:'min'},
    {s:'Admission advised → admitted',e:A.adv.length,c:A.adm.length,drop:`Declined or transferred; ${A.adv.filter(e=>e.noBed).length} for no free bed`,m:null,p:null,u:''},
    {s:'Admitted → discharged',e:A.adm.length,c:A.dis.length,drop:`Still in-patient at period end (${A.inpt})`,m:median(A.dis.map(e=>e.dTat/60)),p:quant(A.dis.map(e=>e.dTat/60),.9),u:'h, decision→exit'}];

  const tabs={
  dashboard:html`<section><div class="filters">
      <label>Department<select id="dep" value=${dep} onChange=${e=>setDep(e.target.value)}><option value="all">All departments</option>${DEPTS.map(d=>html`<option key=${d.k} value=${d.k}>${d.name}</option>`)}</select></label>
      <label>Period<select id="weeks" value=${weeks} onChange=${e=>setWeeks(e.target.value)}><option value="all">2–29 Nov (4 weeks)</option><option value="first2">First 2 weeks</option><option value="last2">Last 2 weeks</option></select></label>
      <label>Payer<select id="payer" value=${payer} onChange=${e=>setPayer(e.target.value)}><option value="all">All payers</option>${PAYERS.map(p=>html`<option key=${p}>${p}</option>`)}</select></label>
      <${Badge} k="syn"/></div>
      <div class="grid">
        <${KPI} label="Registrations" value=${num(A.clean.length)} sub=${`valid journeys; ${A.flagged.length} flagged`}/>
        <${KPI} label="Median wait to consult" value=${num(median(A.waits))+' min'} sub=${'P90 '+num(quant(A.waits,.9))+' min'}/>
        <${KPI} label="Left without being seen" value=${pct(A.lw.length,A.clean.length)} sub=${A.lw.length+' patients'} tone="warn"/>
        <${KPI} label="Diagnostics TAT (median)" value=${num(median(A.dxD.map(e=>e.dxTat)))+' min'} sub=${'completion '+pct(A.dxD.length,A.dxO.length)}/>
        <${KPI} label="Admission rate" value=${pct(A.adm.length,A.seen.length)} sub="of consulted"/>
        <${KPI} label="Discharge TAT (median)" value=${A.dis.length?num(median(A.dis.map(e=>e.dTat))/60,1)+' h':'–'} sub="decision → patient exit" tone="warn"/>
      </div></section>
    <section class="g2">
      <div class="panel"><h3>Journey funnel</h3><${Funnel} steps=${funnel}/>
        <p class="mute" style=${{fontSize:'14px',marginTop:'8px'}}>Not being admitted after consultation is a completed outpatient visit, not a drop-off. Real drop-offs are in the stage table.</p></div>
      <div class="panel"><h3>Wait to consultation by arrival hour</h3>
        <${Line} height=${220} xLabels=${hours.map(h=>h+':00')} yFmt=${v=>num(v)+'m'}
          series=${[{name:'Median',color:'var(--s1)',values:byHour.map(a=>a.length?median(a):null)},{name:'P90',color:'var(--s2)',values:byHour.map(a=>a.length?quant(a,.9):null)}]}/></div></section>
    <section class="panel"><h3>Stage-level completion and drop-off</h3>
      <${Table} cols=${[{k:'s',h:'Stage'},{k:'e',h:'Entered',num:true},{k:'c',h:'Completed',num:true},{k:'r',h:'Completion',num:true,f:r=>pct(r.c,r.e)},{k:'drop',h:'Drop-off reason'},{k:'m',h:'Median',num:true,f:r=>r.m==null?'–':num(r.m,r.u==='min'?0:1)+' '+r.u},{k:'p',h:'P90',num:true,f:r=>r.p==null?'–':num(r.p,r.u==='min'?0:1)+(r.u==='min'?' min':' h')}]} rows=${stages}/></section>
    <section class="panel"><h3>By department</h3>
      <${Table} cols=${[{k:'name',h:'Department'},{k:'reg',h:'Registered',num:true},{k:'med',h:'Median wait',num:true},{k:'p90',h:'P90 wait',num:true},{k:'lw',h:'LWBS',num:true},{k:'adm',h:'Admitted',num:true},{k:'dt',h:'Discharge TAT',num:true}]} rows=${deptRows}/></section>
    <section><h2>Actionable insights</h2><p class="mute">Computed on all departments and payers for the four weeks.</p><${Insights} items=${insights}/></section>`,
  discharge:html`<section class="panel"><h3>Bed occupancy at midnight, ${BEDS} beds <${Badge} k="syn"/></h3>
      <${Line} xLabels=${Array.from({length:DAYS},(_,d)=>dlabel(d))} yFmt=${v=>num(v)+'%'} bands=${[{y0:90,y1:Math.max(100,...occ),fill:'light-dark(#fde2e2,#3b1414)'}]}
        series=${[{name:'Occupancy',color:'var(--s1)',values:occ}]}/>
      <p class="mute" style=${{fontSize:'14px'}}>Shaded: 90% and above. Census counts admitted patients not yet discharged at the end of each day.</p></section>
    <section class="g2">
      <div class="panel"><h3>Decision-to-discharge time by payer</h3><${Bars} rows=${PAYERS.map((p,i)=>{const a=disW.filter(e=>e.payer===p).map(e=>e.dTat/60);return{label:p,value:median(a),display:num(median(a),1)+' h',color:i===1?'var(--s2)':'var(--s1)'}})}/></div>
      <div class="panel"><h3>Discharges by exit time</h3><${Bars} rows=${[['Before 14:00',0,14],['14:00–18:00',14,18],['After 18:00',18,30]].map(([l,a,b])=>{const n=disW.filter(e=>e.dischTime>=a*60&&e.dischTime<b*60).length;return{label:l,value:n,display:pct(n,disW.length,0),color:a>=18?'var(--s2)':'var(--s1)'}})}/></div></section>
    <section class="zone"><h3>Data checks behind these numbers</h3><ul class="tight">
      <li>${W.E.length} journeys loaded; ${W.flagged.filter(e=>e.consultMissing).length} missing a consultation timestamp, ${W.flagged.filter(e=>e.outOfOrder).length} with consultation before registration. These are excluded from wait and TAT.</li>
      <li>Funnel check: registered = consulted + LWBS (${num(W.seen.length)} + ${num(W.lw.length)} = ${num(W.clean.length)}).</li>
      <li>Patients still admitted at period end (${W.inpt}) are not counted as drop-offs.</li></ul></section>`,
  assistant:html`<section><h2>Operations assistant</h2><${Assistant}
      intro="Ask about patient flow in the synthetic hospital. Answers use only the encounter table, show their basis and decline clinical or personal-data questions."
      suggestions=${['Which department has the longest wait?','Why are discharges delayed?','What is the LWBS rate?','How full are the beds?','Is patient E00412 ready for discharge?']}
      answer=${ans} placeholder="e.g. Which department has the longest wait?"/></section>`,
  carefi:html`<section><h2>Care.fi: healthcare customer-journey analytics <${Badge} k="done"/></h2>
      <p>Data Analyst Intern, Care.fi Technological Solutions (healthcare-focused NBFC), Jun–Sep 2026. Non-confidential summary: no employer or patient data is shown.</p>
      <div class="arch"><div><b>Interaction</b>First contact with the patient</div><div><b>Onboarding</b>Application and checks</div><div><b>Disbursement</b>Funds released for treatment</div><div><b>Repayment</b>Ongoing collections</div></div></section>
    <section class="g2">
      <div class="zone"><h3>What I did</h3><ul class="tight">
        <li>Analysed patient journeys and lending funnels across interaction, onboarding, disbursement and repayment.</li>
        <li>Tracked TAT, interaction-to-onboarding, onboarding-to-disbursement (O2D%), penetration, conversion and growth KPIs to find drop-offs and operational opportunities.</li>
        <li>Cleaned and validated multi-source datasets and reported KPI movements to Product and Operations.</li>
        <li>Worked with the co-founder on a proposed One-Time Mandate (OTM) workflow: an eligibility scorecard from transaction and repayment signals with business-rule thresholds, supporting selective conversion of about 8–10% of selected patients.</li></ul></div>
      <div class="zone"><h3>Honest scope</h3><p>My experience is in healthcare lending journeys, not clinical hospital operations. The method carries over; the domain knowledge of wards, queues and discharge I would learn from your team.</p></div></section>
    <section class="panel"><h3>How the method maps to a hospital journey</h3>
      <${Table} cols=${[{k:'a',h:'At Care.fi'},{k:'b',h:'In patient flow'}]} rows=${[
        {a:'Stage funnel: interaction → onboarding → disbursement → repayment',b:'Registration → consultation → admission → discharge'},
        {a:'TAT between stages',b:'Wait to consult, diagnostics TAT, decision-to-discharge TAT'},
        {a:'Drop-offs by stage',b:'Left without being seen, incomplete tests, delayed discharges'},
        {a:'Validating multi-source data before reporting',b:'Checking event timestamps from queue, bed and billing systems'},
        {a:'Reporting to Product and Operations',b:'Daily flow and bottleneck reports for operations and product teams'}]}/></section>`,
  value:html`<${Value}
      problem=${html`<p>Hospitals coordinate registration, queues, beds, treatment and discharge across several teams. When events are recorded in different tools and handoffs are manual, delays are hard to see and harder to attribute to a stage.</p>`}
      why=${['Analysed healthcare customer journeys and stage KPIs (TAT, O2D%, conversion) at Care.fi.','Validated 50,000+ records and maintained 8+ KPI dashboards for 10+ stakeholders (IVISH).','SQL, Python and Power BI with a habit of reconciling each KPI across tools (Olist: 82 of 82 match).']}
      help=${[{a:'Patient flow',b:'Measure waits, drop-offs and delays by stage, site and department.',c:'Stage KPI definitions and a flow dashboard'},
              {a:'Operational visibility',b:'Validate event timestamps, flag incomplete journeys, document KPI definitions.',c:'Data-quality report and valid-record baseline'},
              {a:'Product adoption',b:'Track use and workflow completion of queue, bed and discharge tools by site.',c:'Adoption dashboard for customer success'}]}
      growth=${['Customer-facing flow reports that show hospitals the value of the product.','Evidence for which features reduce delays, to guide the roadmap.','Reliable data feeding AI features such as discharge documentation.']}
      metrics=${[{m:'Median / P90 wait',d:'Registration to consultation, by department and hour',w:'Patient experience'},
                 {m:'Stage completion rate',d:'Completed ÷ entered, per stage',w:'Shows where journeys break'},
                 {m:'Decision-to-discharge TAT',d:'Minutes from discharge decision to patient exit',w:'Bed availability'},
                 {m:'Valid-record rate',d:'Journeys with complete, ordered timestamps ÷ all journeys',w:'Trust in every KPI'},
                 {m:'Workflow completion / active sites',d:'Product events per site and workflow',w:'Adoption and retention'}]}/>`,
  demo:html`<${Script} company="Achala Health" steps=${[
      {t:'0:00–0:20',say:'Hi, I’m Hemlata. At Care.fi, a healthcare NBFC, I analysed patient journeys from first interaction to repayment, found stage drop-offs and reported to Product and Operations. I built this small prototype for Achala on synthetic hospital data.',show:'My Care.fi case study tab, journey strip.'},
      {t:'0:20–0:50',say:'This is four weeks of synthetic encounters from registration to discharge. The KPIs show waits, walk-outs, diagnostics turnaround and discharge time. Not being admitted is a completed visit, so I only count real drop-offs, like patients who leave before being seen.',show:'Dashboard KPIs, funnel and stage table.'},
      {t:'0:50–1:20',say:'Two bottlenecks stand out in this data. Waits peak late morning, and patients who wait over 45 minutes leave far more often. And insurance discharges take much longer from decision to exit, so many beds free up only in the evening.',show:'Wait-by-hour chart, then Beds & discharge tab.'},
      {t:'1:20–1:40',say:'Before any of this, I check the data: journeys with missing or backwards timestamps are flagged and excluded. The assistant answers only flow questions and declines clinical or personal ones.',show:'Data checks panel; assistant: discharge delay question, then the patient E00412 question.'},
      {t:'1:40–2:00',say:'At Achala I’d like to help with patient-flow analytics, data quality and adoption reporting for your hospital tools. Could we have a 15-minute call to see where that would be most useful?',show:'Business value tab, success metrics.'}]}/>`};
  return html`<${Shell} company="Achala Health" title="Where patients wait, leave and stay too long"
    lede="A synthetic hospital patient-journey dashboard, registration to discharge: waits, stage drop-offs, bed occupancy and discharge bottlenecks, built on my healthcare customer-journey work at Care.fi."
    tabs=${TABS} route=${route}>${tabs[route]}</${Shell}>`;
}
K.boot(App);
}
