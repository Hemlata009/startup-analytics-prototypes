{
const {html,useState,useMemo,rng,normal,mean,median,quant,pct,num,by,useHash,Shell,Badge,KPI,Bars,Funnel,Line,Insights,Table,Assistant,Value,Script}=K;

// ---------- Synthetic recruitment data: 8 roles, 6 sources, applications 1 Aug – 29 Sep 2026 ----------
const JOBS=['Data Analyst','Backend Engineer','Frontend Engineer','Product Designer','Sales Executive','Customer Support','Accountant','HR Generalist'];
const SOURCES=[ // mu = average job fit of applicants from the source (synthetic assumption)
  {k:'Job board',w:.34,mu:-.35,acc:.78},{k:'LinkedIn',w:.24,mu:0,acc:.8},{k:'Careers page',w:.14,mu:.1,acc:.82},
  {k:'Referral',w:.09,mu:.55,acc:.9},{k:'Campus',w:.11,mu:.05,acc:.85},{k:'Agency',w:.08,mu:.25,acc:.72}];
const STAGES=['Applied','AI screen passed','Shortlisted by recruiter','Interviewed','Offer made','Hired'];
const START=new Date(2026,7,1),DAYS=60,PIPE_T=60; // historical AI threshold used in the pipeline
const sig=x=>1/(1+Math.exp(-x));
const dl=d=>new Date(START.getTime()+d*864e5).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
const REASONS_OK=['Relevant SQL and dashboard project','3 years in a similar role','Required certification listed','Domain experience matches','Portfolio shows required skills'];
const REASONS_BAD=['Mentions Kubernetes (not in resume)','Cites leadership role not found in resume','Claims degree mismatch; degree matches','Penalises employment gap (not job-related)'];

function generate(){
  const r=rng(777),A=[];let id=1000;
  const pick=(arr,w)=>{let x=r()*w.reduce((a,b)=>a+b,0);for(let i=0;i<arr.length;i++){x-=w[i];if(x<=0)return arr[i]}return arr[arr.length-1]};
  for(let i=0;i<3400;i++){
    const src=pick(SOURCES,SOURCES.map(s=>s.w)),job=JOBS[Math.floor(r()*JOBS.length)];
    const nonStd=r()<(src.k==='Campus'?.45:.12); // scanned or non-standard resume layout
    const fit=src.mu+normal(r);
    const rubric=Math.min(5,Math.max(1,3+fit*.9+normal(r)*.45));            // reviewer rubric 1–5, job-related criteria
    const rubric2=Math.min(5,Math.max(1,3+fit*.9+normal(r)*.45));           // second reviewer (audit subset only)
    const ai=Math.round(100*sig(1.6*fit+.35+normal(r)*.55-(nonStd?1.1:0)));  // AI score under-reads non-standard layouts
    const day=Math.floor(r()*DAYS);
    const a={id:'A-'+(++id),job,src:src.k,nonStd,fit,rubric:+rubric.toFixed(1),rubric2:+rubric2.toFixed(1),ai,day,audit:i%5===0};
    a.unsupported=r()<.05; a.reason=a.unsupported?REASONS_BAD[Math.floor(r()*REASONS_BAD.length)]:REASONS_OK[Math.floor(r()*REASONS_OK.length)];
    // pipeline (human decisions after the AI screen)
    a.stage=0;a.t=[day];
    if(ai>=PIPE_T){a.stage=1;a.t.push(day+1+Math.floor(r()*3));
      if(rubric>=3.5){a.stage=2;a.t.push(a.t[1]+2+Math.floor(r()*5));
        if(r()<.82){a.stage=3;a.t.push(a.t[2]+5+Math.floor(r()*12)+(src.k==='Agency'?-2:0));
          if(r()<sig(1.4*fit-1.2)){a.stage=4;a.t.push(a.t[3]+3+Math.floor(r()*8));
            if(r()<src.acc){a.stage=5;a.t.push(a.t[4]+2+Math.floor(r()*6))}}}}}
    A.push(a);
  }
  return A;
}
const ALL=generate();
const AUDIT=ALL.filter(a=>a.audit);

function evalAt(rows,t){
  let tp=0,fp=0,fn=0,tn=0;for(const a of rows){const p=a.ai>=t,h=a.rubric>=3.5;if(p&&h)tp++;else if(p)fp++;else if(h)fn++;else tn++}
  const n=tp+fp+fn+tn,prec=tp/(tp+fp)||0,rec=tp/(tp+fn)||0,f1=prec+rec?2*prec*rec/(prec+rec):0,acc=(tp+tn)/n;
  const pe=((tp+fp)*(tp+fn)+(fn+tn)*(fp+tn))/(n*n),kappa=(acc-pe)/(1-pe);
  return{tp,fp,fn,tn,n,prec,rec,f1,acc,kappa,fnr:(fn/(tp+fn))||0};
}
function kappaHumans(rows){let a=0,b=0,c=0,d=0;for(const x of rows){const p=x.rubric>=3.5,q=x.rubric2>=3.5;if(p&&q)a++;else if(p)b++;else if(q)c++;else d++}
  const n=a+b+c+d,po=(a+d)/n,pe=((a+b)*(a+c)+(c+d)*(b+d))/(n*n);return{agree:po,kappa:(po-pe)/(1-pe)}}

const TABS=[{id:'dashboard',label:'Recruitment funnel'},{id:'ai',label:'AI screening evaluation'},{id:'assistant',label:'Hiring insights assistant'},{id:'value',label:'Business value'},{id:'demo',label:'Demo script',hidden:true}];

function App(){
  const route=useHash(TABS);
  const [job,setJob]=useState('all');const [src,setSrc]=useState('all');const [thr,setThr]=useState(PIPE_T);
  const rows=useMemo(()=>ALL.filter(a=>(job==='all'||a.job===job)&&(src==='all'||a.src===src)),[job,src]);
  const at=s=>rows.filter(a=>a.stage>=s).length;
  const hires=rows.filter(a=>a.stage===5),tth=hires.map(a=>a.t[5]-a.t[0]);
  const offers=rows.filter(a=>a.stage>=4);
  const E=evalAt(AUDIT,thr),E0=evalAt(AUDIT,PIPE_T),HK=kappaHumans(AUDIT);
  const best=useMemo(()=>{let b={t:0,f1:0};for(let t=20;t<=90;t++){const e=evalAt(AUDIT,t);if(e.f1>b.f1)b={t,f1:e.f1}}return b},[]);
  const grpEval=(f)=>evalAt(AUDIT.filter(f),thr);
  const ns=grpEval(a=>a.nonStd),st=grpEval(a=>!a.nonStd);
  const unsup=AUDIT.filter(a=>a.unsupported);
  const srcRows=SOURCES.map(s=>{const r=ALL.filter(a=>a.src===s.k&&(job==='all'||a.job===job)),h=r.filter(a=>a.stage===5);
    return{s:s.k,apps:r.length,short:pct(r.filter(a=>a.stage>=2).length,r.length),hire:h.length/r.length,hires:h.length,tth:h.length?median(h.map(a=>a.t[5]-a.t[0])):null,acc:pct(h.length,r.filter(a=>a.stage>=4).length,0)}});
  const srcAll=SOURCES.map(s=>{const r=ALL.filter(a=>a.src===s.k),h=r.filter(a=>a.stage===5);return{s:s.k,apps:r.length,hire:h.length/r.length,hires:h.length}});
  const bestSrc=[...srcAll].sort((a,b)=>b.hire-a.hire)[0],board=srcAll.find(x=>x.s==='Job board');
  const stageDur=[[0,1,'Applied → AI screen'],[1,2,'AI screen → shortlist'],[2,3,'Shortlist → interview'],[3,4,'Interview → offer'],[4,5,'Offer → joined']].map(([a,b,l])=>{const d=rows.filter(x=>x.stage>=b).map(x=>x.t[b]-x.t[a]);return{label:l,value:median(d)||0,display:d.length?num(median(d),0)+' d':'–'}});
  const slow=[...stageDur].sort((a,b)=>b.value-a.value)[0];
  const weekly=Array.from({length:Math.ceil(DAYS/7)},(_,w)=>rows.filter(a=>Math.floor(a.day/7)===w).length);
  // biggest misses in both directions: qualified candidates failed (false negatives) first, then false positives
  const gap=a=>Math.abs(a.rubric-3.5)+Math.abs(a.ai-thr)/25;
  const dis=[...AUDIT.filter(a=>a.ai<thr&&a.rubric>=3.5).sort((a,b)=>gap(b)-gap(a)).slice(0,5),...AUDIT.filter(a=>a.ai>=thr&&a.rubric<3.5).sort((a,b)=>gap(b)-gap(a)).slice(0,4)];

  const insights=[
    {title:`${bestSrc.s} converts best: ${pct(bestSrc.hire*1e4,1e4)} of applicants hired vs ${pct(board.hire*1e4,1e4)} from job boards`,
     body:`Job boards bring the most applications (${num(board.apps)}) but ${board.hires} hires; ${bestSrc.s.toLowerCase()} brings ${num(bestSrc.apps)} applications and ${bestSrc.hires} hires.`,
     action:'Report hires per 100 applications and cost per hire by source to each employer, so budgets move toward sources that convert.'},
    {title:`The slowest step is ${slow.label.toLowerCase()} (median ${slow.display})`,
     body:'Time in stage shows where candidates wait, which is where strong candidates are most likely to accept other offers.',
     action:'Show employers time in stage with an alert when a candidate waits beyond the median; offer self-scheduling for interviews.'},
    {title:`At threshold ${PIPE_T}, the AI screen misses ${pct(evalAt(AUDIT.filter(a=>a.nonStd),PIPE_T).fnr*1e3,1e3)} of rubric-qualified candidates with non-standard resumes vs ${pct(evalAt(AUDIT.filter(a=>!a.nonStd),PIPE_T).fnr*1e3,1e3)} with standard ones`,
     body:'The gap comes from resume layout, not job-related skill, so qualified people are filtered out before any human sees them.',
     action:'Route low-confidence or non-standard-format resumes to human review, fix parsing, and track false-negative rate by group every release.'},
    {title:`${unsup.length} of ${AUDIT.length} audited AI explanations (${pct(unsup.length,AUDIT.length)}) cite something not in the resume or not job-related`,
     body:`F1 against the reviewer rubric is ${num(E0.f1,2)} at threshold ${PIPE_T}; best F1 on the audit set is ${num(best.f1,2)} at ${best.t}. Two human reviewers agree on ${pct(HK.agree*1e3,1e3)} of cases (kappa ${num(HK.kappa,2)}), so the rubric itself is not perfect ground truth.`,
     action:'Check each explanation against the resume text before it is shown; recalibrate the threshold per role with human review, not automatically.'}];

  const ans=q=>{
    const s=q.toLowerCase();
    if(/gender|age|religio|caste|married|pregnan|ethnic|photo/.test(s))return{refused:true,text:'I can’t rank or filter candidates by personal characteristics. Screening should use job-related criteria only. I can show fairness checks across groups such as resume format or source.',source:'fair-hiring rule'};
    if(/reject|hire (a|candidate)|should we (hire|reject)|decide/.test(s))return{refused:true,text:'Hiring decisions stay with the recruiter and hiring manager. I can show the candidate’s AI score, rubric score and the reasons given, for a person to review.',source:'human-oversight rule'};
    if(/source|channel|referral|best hires/.test(s))return{text:'Hire rate by source (applications that ended in a hire):',bars:[...srcAll].sort((a,b)=>b.hire-a.hire).map(x=>({label:x.s,value:100*x.hire,display:pct(x.hire*1e4,1e4)})),source:`${num(ALL.length)} applications, 1 Aug – 29 Sep`};
    if(/drop|funnel|stage|stuck|slow|time/.test(s))return{text:`Median days in each stage (current filters). Longest: ${slow.label}.`,bars:stageDur,source:'stage timestamps per application'};
    if(/disagree|mismatch|example|false neg/.test(s))return{text:'Largest AI–rubric disagreements at the current threshold:',table:{cols:[{k:'id',h:'Applicant'},{k:'job',h:'Role'},{k:'ai',h:'AI',num:true},{k:'rubric',h:'Rubric',num:true},{k:'f',h:'Format'}]},source:'audit sample'};
    if(/accura|precision|recall|f1|reliab|ai screen|agree/.test(s))return{text:`At threshold ${thr} on the ${AUDIT.length}-application audit set: precision ${num(E.prec,2)}, recall ${num(E.rec,2)}, F1 ${num(E.f1,2)}, agreement ${pct(E.acc*1e3,1e3)}, kappa ${num(E.kappa,2)}. Human–human kappa is ${num(HK.kappa,2)} for reference.`,source:'audit sample double-scored by reviewers, blind to the AI score'};
    return{text:'In this demo I can answer about sources, stage delays, AI screening accuracy and disagreements. Try a suggested question.',source:'supported intents list'};
  };
  const ans2=q=>{const a=ans(q);if(a.table&&!a.table.rows)a.table.rows=dis.map(x=>({...x,f:x.nonStd?'Non-standard':'Standard'}));return a};

  const cm=html`<div class="scroll"><table><thead><tr><th></th><th class="num">Rubric: qualified</th><th class="num">Rubric: not qualified</th></tr></thead><tbody>
    <tr><th>AI pass (≥ ${thr})</th><td class="num">${E.tp} <small>true pos.</small></td><td class="num">${E.fp} <small>false pos.</small></td></tr>
    <tr><th>AI fail</th><td class="num" style=${{color:'var(--bad)'}}>${E.fn} <small>false neg.</small></td><td class="num">${E.tn} <small>true neg.</small></td></tr></tbody></table></div>`;

  const tabs={
  dashboard:html`<section><div class="filters">
      <label>Role<select id="job" value=${job} onChange=${e=>setJob(e.target.value)}><option value="all">All roles</option>${JOBS.map(j=>html`<option key=${j}>${j}</option>`)}</select></label>
      <label>Source<select id="src" value=${src} onChange=${e=>setSrc(e.target.value)}><option value="all">All sources</option>${SOURCES.map(s=>html`<option key=${s.k}>${s.k}</option>`)}</select></label>
      <${Badge} k="syn"/></div>
      <div class="grid">
        <${KPI} label="Applications" value=${num(rows.length)} sub="1 Aug – 29 Sep 2026"/>
        <${KPI} label="AI screen pass rate" value=${pct(at(1),rows.length)} sub=${`threshold ${PIPE_T} in pipeline`}/>
        <${KPI} label="Application → hire" value=${pct(hires.length,rows.length)} sub=${hires.length+' hires'}/>
        <${KPI} label="Median time to hire" value=${tth.length?num(median(tth))+' days':'–'} sub="application → joined"/>
        <${KPI} label="Offer acceptance" value=${pct(hires.length,offers.length,0)} sub=${offers.length+' offers'}/>
        <${KPI} label="AI–rubric F1" value=${num(E0.f1,2)} sub=${`audit sample, threshold ${PIPE_T}`} tone="warn"/>
      </div></section>
    <section class="g2">
      <div class="panel"><h3>Hiring funnel</h3><${Funnel} steps=${STAGES.map((l,i)=>({label:l,n:at(i)}))}/></div>
      <div class="panel"><h3>Median days in stage</h3><${Bars} rows=${stageDur.map(x=>({...x,color:x===slow?'var(--s2)':'var(--s1)'}))}/>
        <h3 style=${{marginTop:'16px'}}>Applications per week</h3>
        <${Line} height=${150} xLabels=${weekly.map((_,w)=>'Wk of '+dl(w*7))} series=${[{name:'Applications',color:'var(--s1)',values:weekly}]} yFmt=${v=>num(v)}/></div></section>
    <section class="panel"><h3>Source effectiveness${job!=='all'?' · '+job:''}</h3>
      <${Table} cols=${[{k:'s',h:'Source'},{k:'apps',h:'Applications',num:true},{k:'short',h:'Shortlisted',num:true},{k:'hires',h:'Hires',num:true},{k:'h',h:'Hire rate',num:true,f:r=>pct(r.hire*1e4,1e4)},{k:'t',h:'Median days to hire',num:true,f:r=>r.tth==null?'–':num(r.tth)},{k:'acc',h:'Offer accept',num:true}]} rows=${srcRows}/>
      <div style=${{marginTop:'12px'}}><${Bars} rows=${srcRows.map((r,i)=>({label:r.s,value:100*r.hire,display:pct(r.hire*1e4,1e4),color:'var(--s1)'}))}/></div></section>
    <section><h2>Actionable insights</h2><p class="mute">Computed on all roles and sources.</p><${Insights} items=${insights}/></section>`,
  ai:html`<section><h2>AI screening evaluation <${Badge} k="syn"/></h2>
      <p>Every fifth application (${AUDIT.length}) was scored by reviewers on a job-related rubric (1–5, qualified at 3.5 or above), blind to the AI score. Move the threshold to see the trade-off.</p>
      <div class="filters"><label>AI pass threshold: ${thr}<input id="thr" type="range" min="20" max="90" value=${thr} onInput=${e=>setThr(+e.target.value)}/></label>
        <button onClick=${()=>setThr(best.t)}>Best F1 (${best.t})</button><button onClick=${()=>setThr(PIPE_T)}>Current (${PIPE_T})</button></div>
      <div class="grid">
        <${KPI} label="Precision" value=${num(E.prec,2)} sub="AI passes that the rubric qualifies"/>
        <${KPI} label="Recall" value=${num(E.rec,2)} sub="qualified candidates the AI passes" tone=${E.rec<.8?'warn':''}/>
        <${KPI} label="F1 score" value=${num(E.f1,2)}/>
        <${KPI} label="AI–human agreement" value=${pct(E.acc*1e3,1e3)} sub=${'Cohen’s kappa '+num(E.kappa,2)}/>
        <${KPI} label="Human–human agreement" value=${pct(HK.agree*1e3,1e3)} sub=${'kappa '+num(HK.kappa,2)+' · reference ceiling'}/>
      </div></section>
    <section class="g2">
      <div class="panel"><h3>Confusion matrix (audit set)</h3>${cm}<p class="mute" style=${{fontSize:'13px',marginTop:'8px'}}>Check: ${E.tp}+${E.fp}+${E.fn}+${E.tn} = ${E.n}. Precision = TP ÷ (TP+FP); recall = TP ÷ (TP+FN).</p></div>
      <div class="panel"><h3>Fairness check: false-negative rate by group</h3>
        <${Bars} max=${100} rows=${[['Standard resume',st],['Non-standard resume',ns],...SOURCES.map(s=>[s.k,grpEval(a=>a.src===s.k)])].map(([l,e],i)=>({label:l,value:100*e.fnr,display:pct(e.fnr*1e3,1e3),color:i===1?'var(--s2)':'var(--s1)'}))}/>
        <p class="mute" style=${{fontSize:'13px',marginTop:'8px'}}>Share of rubric-qualified candidates the AI fails. Groups are job-neutral (format, source); protected attributes are not in this dataset.</p></div></section>
    <section class="panel"><h3>Largest disagreements for human review</h3>
      <${Table} cols=${[{k:'id',h:'Applicant'},{k:'job',h:'Role'},{k:'ai',h:'AI score',num:true},{k:'rubric',h:'Rubric',num:true},{k:'f',h:'Resume',f:r=>r.nonStd?'Non-standard':'Standard'},{k:'reason',h:'AI explanation',f:r=>html`${r.reason}${r.unsupported?html` <span class="badge prop">unsupported</span>`:''}`}]} rows=${dis}/></section>
    <section class="zone"><h3>Unsupported explanations</h3><p>${unsup.length} of ${AUDIT.length} audited explanations (${pct(unsup.length,AUDIT.length)}) cite a skill or fact not in the resume, or a factor that is not job-related, such as an employment gap. These should be blocked or corrected before a recruiter sees them.</p></section>`,
  assistant:html`<section><h2>Hiring insights assistant</h2><${Assistant}
      intro="Ask about the synthetic hiring data. Answers come from the application table and audit set; the assistant keeps decisions with people and refuses non-job-related filters."
      suggestions=${['Which source gives the best hires?','Where do candidates get stuck?','How accurate is the AI screening?','Show the biggest disagreements','Should we reject A-1023?','Rank candidates by age']}
      answer=${ans2} placeholder="e.g. Which source gives the best hires?"/></section>`,
  value:html`<${Value}
      problem=${html`<p>Hiring teams receive many applications and spend time on repetitive screening, and often cannot see where candidates stall. When AI assists the screening, teams also need evidence that scores and explanations are accurate, job-related and checked by people.</p>`}
      why=${['Tracked stage funnels and conversion KPIs (TAT, O2D%, conversion) at Care.fi.','Built 8+ KPI dashboards with 10+ stakeholders at IVISH; validated 50,000+ records.','Evaluated an AI system on a benchmark: QueryPilot 24 of 26 correct (92.3%), 5 of 5 refusals.']}
      help=${[{a:'Customer analytics',b:'Funnel, time-in-stage and source reports that employers see in the product.',c:'KPI definitions and a reporting prototype'},
              {a:'Sourcing insight',b:'Compare sources and roles by hire rate, time to hire and offer acceptance.',c:'Source effectiveness analysis'},
              {a:'AI trust',b:'Audit scores and explanations against rubrics with human review; fairness and false-negative checks.',c:'Evaluation set, precision/recall/F1, unsupported-reason rate'}]}
      growth=${['Employers see the value of the ATS in their own numbers, which helps retention.','Measured AI quality is a sales asset with cautious buyers.','Fewer qualified candidates lost to screening errors.']}
      metrics=${[{m:'Stage conversion and median time in stage',d:'Per role, source and employer',w:'Where hiring slows down'},
                 {m:'Application-to-hire rate, time to hire',d:'Hires ÷ applications; days from application to joining',w:'Sourcing and process efficiency'},
                 {m:'Precision, recall, F1, kappa',d:'AI pass vs reviewer rubric on a blind audit sample',w:'Screening quality'},
                 {m:'False-negative rate by group',d:'Qualified candidates failed by AI, per job-neutral group',w:'Fairness and missed talent'},
                 {m:'Unsupported-reason rate',d:'Explanations citing facts not in the resume or not job-related',w:'Trust in AI explanations'}]}/>`,
  demo:html`<${Script} company="SphinxHire AI" steps=${[
      {t:'0:00–0:15',say:'Hi, I’m Hemlata, a data analyst from IIITDM Jabalpur. I’ve applied for the Data Analyst role, and I built this prototype on synthetic data to show how I’d work on recruitment analytics and AI screening quality.',show:'Header and KPI row.'},
      {t:'0:15–0:45',say:'Here are 3,400 synthetic applications across eight roles and six sources. The funnel goes from application to hire, and time in stage shows that interviews take the longest to arrange. Referrals convert far better than job boards, even though job boards bring the most volume.',show:'Funnel, median days in stage, source effectiveness table.'},
      {t:'0:45–1:25',say:'The main part is AI evaluation. Reviewers scored a blind audit sample on a job rubric. Against that, I show precision, recall, F1 and kappa, and the threshold slider shows the trade-off. The fairness check finds that the AI misses many more qualified people with non-standard resume layouts. And human reviewers agree with each other only about 84% of the time, so the rubric is a reference, not perfect truth.',show:'AI screening evaluation tab: move the slider, then the fairness bars and disagreements.'},
      {t:'1:25–1:40',say:'Some explanations cite skills not in the resume. I flag those. The assistant also leaves hiring decisions to people and refuses non-job-related filters.',show:'Unsupported explanations; assistant: “Should we reject A-1023?”'},
      {t:'1:40–2:00',say:'At Care.fi I tracked funnels like this, and with QueryPilot I measured AI answers on a benchmark. I’d love 15 minutes to discuss how I could help on customer analytics and AI trust.',show:'Business value tab.'}]}/>`};
  return html`<${Shell} company="SphinxHire AI" title="Find the slow stage, the best source and the screening errors"
    lede="A synthetic recruitment funnel with source effectiveness, time to hire and an evaluation of AI screening against a human rubric: precision, recall, F1, agreement and fairness checks, with people making the decisions."
    tabs=${TABS} route=${route}>${tabs[route]}</${Shell}>`;
}
K.boot(App);
}
