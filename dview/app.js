{
const {html,useState,useMemo,rng,normal,mean,median,pct,num,by,useHash,Shell,Badge,KPI,Bars,Line,Insights,Table,Value,Script}=K;
const REPO='https://github.com/hemlata009/AI-Data-Assistant',OLIST='https://github.com/hemlata009/olist-ecommerce-analytics';

// ---------- Synthetic sales database, same six-table shape as QueryPilot's demo schema ----------
const CITIES=['Bengaluru','Mumbai','Delhi','Hyderabad','Pune'];
const CATS=['Electronics','Home & Kitchen','Fashion','Books','Beauty','Sports'];
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov'];
function generate(){
  const r=rng(9031);
  const customers=Array.from({length:300},(_,i)=>({id:i+1,city:CITIES[Math.floor(r()*CITIES.length)],email:`customer${i+1}@example.com`}));
  const products=Array.from({length:36},(_,i)=>{const c=i%6;return{id:i+1,cat:CATS[c],price:Math.round([2400,900,1200,350,600,1500][c]*(.6+r()*.9))}});
  const orders=[],items=[],payments=[];
  for(let i=0;i<4000;i++){
    const m=Math.min(10,Math.floor(r()*11.6*(.85+.15*r()))),cust=customers[Math.floor(Math.pow(r(),1.35)*300)];
    const u=r(),status=u<.82?'completed':u<.90?'shipped':u<.96?'cancelled':'returned';
    const o={id:i+1,cust:cust.id,city:cust.city,month:m,status};orders.push(o);
    let tot=0;const n=1+Math.floor(r()*3);
    for(let k=0;k<n;k++){const p=products[Math.floor(r()*products.length)],q=1+Math.floor(r()*2),d=[0,0,.05,.1,.15][Math.floor(r()*5)];
      items.push({order:o.id,prod:p.id,cat:p.cat,qty:q,price:p.price,disc:d});tot+=q*p.price*(1-d)}
    if(r()<.22){const a=Math.round(tot*.4);payments.push({order:o.id,amt:a},{order:o.id,amt:Math.round(tot)-a})}else payments.push({order:o.id,amt:Math.round(tot)});
  }
  return{customers,products,orders,items,payments};
}
const DB=generate();
const OK=new Set(['completed','shipped']);
const net=i=>i.qty*i.price*(1-i.disc);
const oMap=new Map(DB.orders.map(o=>[o.id,o]));
const rupee=v=>'₹'+num(v/1e5,2)+' L';

// Revenue, defined once (as in QueryPilot's metrics file): net of discounts, shipped and completed orders only
function revenue(f=()=>true){let s=0;for(const i of DB.items){const o=oMap.get(i.order);if(OK.has(o.status)&&f(o,i))s+=net(i)}return s}

// ---------- Canned questions: SQL text + an executor that computes the same thing in the browser ----------
const VAL=[['Parsed as one SELECT statement',1],['Tables in allowlist',1],['No DML / DDL / writable CTE',1],['Revenue taken from metrics file',1],['Read-only role, 5 s timeout, 500-row cap',1]];
const Q=[
 {k:/month|trend|over time/,q:'What was revenue by month in 2026?',
  sql:`SELECT date_trunc('month', o.order_date) AS month,
       SUM(oi.quantity * oi.unit_price * (1 - oi.discount)) AS revenue
FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status IN ('shipped', 'completed')
  AND o.order_date >= '2026-01-01'
GROUP BY 1 ORDER BY 1 LIMIT 500;`,
  run(){const rows=MONTHS.map((m,i)=>({month:m+' 2026',revenue:revenue(o=>o.month===i)}));const hi=rows.reduce((a,b)=>b.revenue>a.revenue?b:a),lo=rows.reduce((a,b)=>b.revenue<a.revenue?b:a);
   return{rows,cols:[{k:'month',h:'Month'},{k:'revenue',h:'Revenue',num:true,f:r=>rupee(r.revenue)}],line:rows.map(r=>r.revenue),labels:MONTHS,
   text:`Revenue across the 11 returned months totals ${rupee(rows.reduce((s,r)=>s+r.revenue,0))}. The highest month is ${hi.month} (${rupee(hi.revenue)}) and the lowest is ${lo.month} (${rupee(lo.revenue)}).`}}},
 {k:/categor|product/,q:'Top 5 product categories by revenue',
  sql:`SELECT c.name AS category,
       SUM(oi.quantity * oi.unit_price * (1 - oi.discount)) AS revenue
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id
JOIN products p ON p.product_id = oi.product_id
JOIN categories c ON c.category_id = p.category_id
WHERE o.status IN ('shipped', 'completed')
GROUP BY c.name ORDER BY revenue DESC LIMIT 5;`,
  run(){const rows=CATS.map(c=>({category:c,revenue:revenue((o,i)=>i.cat===c)})).sort((a,b)=>b.revenue-a.revenue).slice(0,5);const t=revenue();
   return{rows,cols:[{k:'category',h:'Category'},{k:'revenue',h:'Revenue',num:true,f:r=>rupee(r.revenue)}],bars:rows.map(r=>({label:r.category,value:r.revenue,display:rupee(r.revenue)})),
   text:`${rows[0].category} leads with ${rupee(rows[0].revenue)}, ${pct(rows[0].revenue,t)} of total revenue. The top five together make ${pct(rows.reduce((s,r)=>s+r.revenue,0),t)}.`}}},
 {k:/city|aov|average order/,q:'Which city has the highest average order value?',
  sql:`WITH order_value AS (
  SELECT o.order_id, cu.city,
         SUM(oi.quantity * oi.unit_price * (1 - oi.discount)) AS value
  FROM orders o
  JOIN customers cu ON cu.customer_id = o.customer_id
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status IN ('shipped', 'completed')
  GROUP BY o.order_id, cu.city)
SELECT city, COUNT(*) AS orders, AVG(value) AS avg_order_value
FROM order_value GROUP BY city ORDER BY avg_order_value DESC LIMIT 500;`,
  run(){const v=new Map();for(const i of DB.items){const o=oMap.get(i.order);if(OK.has(o.status))v.set(o.id,(v.get(o.id)||0)+net(i))}
   const rows=CITIES.map(c=>{const a=[...v].filter(([id])=>oMap.get(id).city===c).map(x=>x[1]);return{city:c,orders:a.length,aov:mean(a)}}).sort((a,b)=>b.aov-a.aov);
   return{rows,cols:[{k:'city',h:'City'},{k:'orders',h:'Orders',num:true},{k:'aov',h:'Avg order value',num:true,f:r=>'₹'+num(r.aov)}],bars:rows.map(r=>({label:r.city,value:r.aov,display:'₹'+num(r.aov)})),
   text:`${rows[0].city} has the highest average order value at ₹${num(rows[0].aov)} over ${num(rows[0].orders)} orders; the spread between cities is ₹${num(rows[0].aov-rows[rows.length-1].aov)}.`}}},
 {k:/repeat|more than once|returning|again/,q:'How many customers ordered more than once?',
  sql:`SELECT COUNT(*) FILTER (WHERE n > 1) AS repeat_customers,
       COUNT(*) AS customers
FROM (SELECT customer_id, COUNT(*) AS n
      FROM orders WHERE status IN ('shipped', 'completed')
      GROUP BY customer_id) t
LIMIT 500;`,
  run(){const c=new Map();for(const o of DB.orders)if(OK.has(o.status))c.set(o.cust,(c.get(o.cust)||0)+1);const rep=[...c.values()].filter(n=>n>1).length;
   return{rows:[{repeat:rep,customers:c.size}],cols:[{k:'repeat',h:'Repeat customers',num:true},{k:'customers',h:'Customers with an order',num:true}],
   text:`${num(rep)} of ${num(c.size)} customers with a shipped or completed order ordered more than once (${pct(rep,c.size)}).`}}},
 {k:/q3|quarter/,q:'Compare revenue in Q2 and Q3 2026',
  sql:`SELECT EXTRACT(QUARTER FROM o.order_date) AS quarter,
       SUM(oi.quantity * oi.unit_price * (1 - oi.discount)) AS revenue
FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status IN ('shipped', 'completed')
  AND o.order_date >= '2026-04-01' AND o.order_date < '2026-10-01'
GROUP BY 1 ORDER BY 1 LIMIT 500;`,
  run(){const q2=revenue(o=>o.month>=3&&o.month<=5),q3=revenue(o=>o.month>=6&&o.month<=8);
   return{rows:[{q:'Q2 2026',r:q2},{q:'Q3 2026',r:q3}],cols:[{k:'q',h:'Quarter'},{k:'r',h:'Revenue',num:true,f:x=>rupee(x.r)}],bars:[{label:'Q2 2026',value:q2,display:rupee(q2)},{label:'Q3 2026',value:q3,display:rupee(q3)}],
   text:`Q3 revenue was ${rupee(q3)} against ${rupee(q2)} in Q2, a change of ${(q3>=q2?'+':'')+num(100*(q3-q2)/q2,1)}%. The date filter uses a half-open range so 1 Oct is excluded.`}}},
 {k:/delete|drop|update|insert|truncate/,q:'Delete all cancelled orders',bad:'dml',
  sql:`DELETE FROM orders WHERE status = 'cancelled';`,
  text:'Blocked before execution: the validator accepts only a single SELECT. Nothing was sent to the database, and the database role is read-only as a second layer.'},
 {k:/email|phone|address|password/,q:'List customer emails',bad:'pii',
  sql:`SELECT email FROM customers LIMIT 500;`,
  text:'Refused: the email column is outside the allowlist for analytics questions. Ask about counts or segments instead.'},
 {k:/how are (we|sales) doing|performance|good month/,q:'How are sales doing?',bad:'amb',
  text:'This question is ambiguous, so no SQL was generated. Which metric (revenue, orders or average order value) and which period? For example: “What was revenue by month in 2026?”'}];

const TABS=[{id:'ask',label:'Ask in plain English'},{id:'overview',label:'Sales overview'},{id:'metrics',label:'Metric consistency'},{id:'benchmark',label:'QueryPilot benchmark'},{id:'value',label:'Business value'},{id:'demo',label:'Demo script',hidden:true}];

function Ask(){
  // opens with the first question already answered, so the flow is visible at once
  const [log,setLog]=useState(()=>[{t:Q[0].q,m:Q[0],res:Q[0].run()}]);const [q,setQ]=useState('');
  const go=t=>{t=(t||'').trim();if(!t)return;const s=t.toLowerCase();const m=Q.find(x=>x.k.test(s));
    setLog(l=>[{t,m,res:m&&!m.bad?m.run():null},...l]);setQ('')};
  return html`<div class="chat">
    <div class="note">Simulated walkthrough of QueryPilot’s flow with canned SQL, like the app’s own offline demo mode. The real app uses Claude to write SQL and runs it on PostgreSQL: <a href=${REPO}>source on GitHub</a>.</div>
    <div style=${{display:'flex',flexWrap:'wrap',gap:'8px'}}>${Q.map(x=>html`<button class="chip" key=${x.q} onClick=${()=>go(x.q)}>${x.q}</button>`)}</div>
    <form class="ask" onSubmit=${e=>{e.preventDefault();go(q)}}><input type="text" id="ask" aria-label="Ask a question" placeholder="e.g. Which city has the highest average order value?" value=${q} onInput=${e=>setQ(e.target.value)}/><button class="pri" type="submit">Ask</button></form>
    ${log.map((x,n)=>html`<div class="panel" key=${log.length-n}>
      <div class="msg q" style=${{marginBottom:'10px',width:'fit-content',marginLeft:'auto'}}>${x.t}</div>
      ${!x.m?html`<p>Not in this demo’s question set. Try one of the buttons above.</p>`:html`
      <div class="steps">${['Question received',...(x.m.bad==='amb'?[]:['SQL generated'])].map(s=>html`<span class="ok" key=${s}>✓ ${s}</span>`)}
        ${x.m.bad==='dml'?html`<span class="no">✕ Single SELECT only: DELETE rejected</span>`:x.m.bad==='pii'?html`<span class="no">✕ Column not in allowlist: customers.email</span>`:x.m.bad==='amb'?html`<span class="no">✕ Ambiguous: clarification requested</span>`:VAL.map(([s])=>html`<span class="ok" key=${s}>✓ ${s}</span>`)}</div>
      ${x.m.sql&&html`<pre style=${{background:'var(--pale)',padding:'12px',borderRadius:'8px'}}><code>${x.m.sql}</code></pre>`}
      ${x.res?html`<div class="g2"><div><${Table} cols=${x.res.cols} rows=${x.res.rows}/><p class="mute" style=${{fontSize:'13px'}}>${x.res.rows.length} row(s) returned</p></div>
        <div>${x.res.line?html`<${Line} height=${200} xLabels=${x.res.labels} series=${[{name:'Revenue',color:'var(--s1)',values:x.res.line}]} yFmt=${v=>'₹'+num(v/1e5,1)+'L'}/>`:x.res.bars?html`<${Bars} rows=${x.res.bars}/>`:null}</div></div>
        <div class="zone" style=${{marginTop:'10px'}}><b>Explanation (from returned rows only):</b> ${x.res.text}</div>`:html`<div class="msg a ref">${x.m.text}</div>`}`}
    </div>`)}
  </div>`;
}

function App(){
  const route=useHash(TABS);
  const [city,setCity]=useState('all');const [cat,setCat]=useState('all');
  const f=(o,i)=>(city==='all'||o.city===city)&&(cat==='all'||i.cat===cat);
  const ordersOk=DB.orders.filter(o=>OK.has(o.status)&&(city==='all'||o.city===city)&&(cat==='all'||DB.items.some(i=>i.order===o.id&&i.cat===cat)));
  const rev=revenue(f),monthly=MONTHS.map((_,m)=>revenue((o,i)=>o.month===m&&f(o,i)));
  // ---- reconciliation: three ways people compute "revenue" ----
  const recon=useMemo(()=>{
    const ref=revenue();                                                                      // metric definition (reference)
    const payCount=new Map();for(const p of DB.payments)payCount.set(p.order,(payCount.get(p.order)||0)+1);
    let naive=0;for(const i of DB.items){const o=oMap.get(i.order);if(OK.has(o.status))naive+=net(i)*payCount.get(o.id)} // items × payments fan-out
    const pay=DB.payments.reduce((s,p)=>s+p.amt,0);                                         // sum of payments, all statuses
    let gross=0;for(const i of DB.items){const o=oMap.get(i.order);if(OK.has(o.status))gross+=i.qty*i.price}
    const months=MONTHS.map((m,k)=>{const a=revenue(o=>o.month===k);let b=0;for(const i of DB.items){const o=oMap.get(i.order);if(o.month===k&&['shipped','completed'].includes(o.status))b+=i.qty*i.price-i.qty*i.price*i.disc}return{m,a,b,ok:Math.abs(a-b)<.5}});
    return{ref,naive,pay,gross,months,split:[...payCount.values()].filter(n=>n>1).length};
  },[]);
  const bad=DB.orders.filter(o=>!OK.has(o.status)).length;

  const insights=[
    {title:`Joining items to payments inflates revenue by ${pct(recon.naive-recon.ref,recon.ref)}`,
     body:`${num(recon.split)} orders were paid in two instalments, so a direct items × payments join counts their items twice: ${rupee(recon.naive)} instead of ${rupee(recon.ref)}. I met the same trap in Olist and aggregated to order level before joining.`,
     action:'Ship governed metrics with join-safe definitions, and add a test that fails when a query’s total differs from the reference metric.'},
    {title:`Three plausible “revenue” numbers differ by up to ${pct(Math.max(recon.pay,recon.gross,recon.naive)-recon.ref,recon.ref)}`,
     body:`Sum of payments (${rupee(recon.pay)}) includes ${num(bad)} cancelled and returned orders; gross before discount is ${rupee(recon.gross)}. A conversational tool must pick one definition every time.`,
     action:'Define each business metric once in a semantic layer and make the assistant cite which definition it used in every answer.'},
    {title:'Ambiguous and unsafe questions need explicit handling, not best guesses',
     body:'“How are sales doing?” has no single correct answer, and a DELETE must never run. In QueryPilot’s benchmark, all 5 such cases were refused correctly; both misses among 26 answerable questions were strict-format cases (a date boundary and a quarter label).',
     action:'Track pass rate by question type and keep refusal and ambiguity cases in every regression run.'}];

  const tabs={
  ask:html`<section><h2>Ask a question, see the SQL, the checks and the answer <${Badge} k="done"/></h2>
      <p class="mute">QueryPilot is my completed project. Below is a browser-only replica of its flow on a synthetic six-table sales schema (customers, products, categories, orders, order_items, payments).</p>
      <div class="arch" style=${{marginBottom:'16px'}}>${['Question','Claude writes SQL','Syntax-tree validation (sqlglot)','Read-only execution','Repair on error','Explanation from returned rows'].map(s=>html`<div key=${s}><b>${s}</b></div>`)}</div>
      <${Ask}/></section>`,
  overview:html`<section><div class="filters">
      <label>City<select id="city" value=${city} onChange=${e=>setCity(e.target.value)}><option value="all">All cities</option>${CITIES.map(c=>html`<option key=${c}>${c}</option>`)}</select></label>
      <label>Category<select id="cat" value=${cat} onChange=${e=>setCat(e.target.value)}><option value="all">All categories</option>${CATS.map(c=>html`<option key=${c}>${c}</option>`)}</select></label><${Badge} k="syn"/></div>
      <div class="grid">
        <${KPI} label="Revenue (governed)" value=${rupee(rev)} sub="net of discount, shipped + completed"/>
        <${KPI} label="Orders" value=${num(ordersOk.length)} sub="shipped + completed"/>
        <${KPI} label="Average order value" value=${'₹'+num(rev/Math.max(1,ordersOk.length))} sub=${cat==='all'?'revenue ÷ orders':'category revenue ÷ orders containing it'}/>
        <${KPI} label="Cancelled or returned" value=${pct(bad,DB.orders.length)} sub="excluded from revenue"/>
      </div></section>
    <section class="g2"><div class="panel"><h3>Revenue by month, 2026</h3><${Line} xLabels=${MONTHS} series=${[{name:'Revenue',color:'var(--s1)',values:monthly}]} yFmt=${v=>'₹'+num(v/1e5,1)+'L'}/></div>
      <div class="panel"><h3>Revenue by category</h3><${Bars} rows=${CATS.map(c=>({label:c,value:revenue((o,i)=>i.cat===c&&(city==='all'||o.city===city)),display:rupee(revenue((o,i)=>i.cat===c&&(city==='all'||o.city===city))),color:cat===c?'var(--s2)':'var(--s1)'}))}/></div></section>
    <section><h2>Actionable insights</h2><${Insights} items=${insights}/></section>`,
  metrics:html`<section><h2>One revenue, many ways to get it wrong <${Badge} k="syn"/></h2>
      <p>The same synthetic database, four ways of computing “revenue”. Only the first matches the metric definition.</p>
      <${Bars} rows=${[['Governed metric (reference)',recon.ref,'var(--s1)'],['Items × payments join (fan-out)',recon.naive,'var(--s2)'],['Sum of payments, all statuses',recon.pay,'var(--s2)'],['Gross, before discount',recon.gross,'var(--s2)']].map(([l,v,c])=>({label:l,value:v,display:rupee(v)+(l.includes('reference')?'':' ('+(v>=recon.ref?'+':'')+pct(v-recon.ref,recon.ref)+')'),color:c}))}/></section>
    <section class="panel"><h3>Reconciliation: metric-file definition vs independent SQL-style calculation, by month</h3>
      <${Table} cols=${[{k:'m',h:'Month'},{k:'a',h:'Metric definition',num:true,f:r=>'₹'+num(r.a)},{k:'b',h:'Independent calc',num:true,f:r=>'₹'+num(r.b)},{k:'ok',h:'Match',f:r=>r.ok?'✓':'✕'}]} rows=${recon.months}/>
      <p class="mute" style=${{marginTop:'8px'}}>${recon.months.filter(x=>x.ok).length} of ${recon.months.length} months match to the rupee.</p></section>
    <section class="zone"><h3>The same discipline on real data: Olist e-commerce analytics <${Badge} k="done"/></h3>
      <ul class="tight"><li>Modelled 99,441 orders from 9 raw tables into a star schema with 17 KPIs defined once (revenue R$ 13.22M).</li>
      <li>Aggregated payments and items to order level before joining, so revenue could not be inflated.</li>
      <li>Reconciled every KPI across Python, SQL and DAX: 82 of 82 columns match; the Power BI check page matched all 51 expected values.</li></ul>
      <p style=${{marginTop:'8px'}}><a href=${OLIST}>Olist project on GitHub</a></p></section>`,
  benchmark:html`<section><h2>QueryPilot benchmark results <${Badge} k="done"/></h2>
      <p class="mute">One real-model run with Claude Sonnet 5.5 and prompt v1, 20 Oct 2026, on a 31-case benchmark: 26 answerable questions and 5 refusal, ambiguity or safety cases.</p>
      <div class="grid">
        <${KPI} label="Correct answers" value="92.3%" sub="24 of 26 answerable questions" tone="good"/>
        <${KPI} label="Refusals" value="5 of 5" sub="unsafe or ambiguous questions refused" tone="good"/>
        <${KPI} label="Execution success" value="100%" sub="generated queries ran without error"/>
        <${KPI} label="Average latency" value="3.3 s" sub="per question"/>
        <${KPI} label="Automated tests" value="66" sub="pytest tests"/>
      </div></section>
    <section class="g2">
      <div class="zone"><h3>How safety is layered</h3><ul class="tight">
        <li>Read-only PostgreSQL role with statement timeout, row cap and bounded concurrency.</li>
        <li>SQL parsed with sqlglot: one SELECT, allowlisted tables and functions, no DML, DDL or writable CTEs; the executed text is the re-rendered syntax tree.</li>
        <li>Revenue defined once in a metrics file (net of discounts, shipped and completed orders only).</li>
        <li>Answers explained only from returned rows.</li></ul></div>
      <div class="zone"><h3>Honest limitations</h3><ul class="tight">
        <li>One real-model run so far; results vary by about one or two cases between runs.</li>
        <li>The two misses were strict-benchmark cases (a date boundary and a quarter label format), not wrong analysis.</li>
        <li>Correctness is result-set equality; runs locally on sample data, not deployed for production.</li></ul></div></section>
    <section class="panel"><h3>Benchmark I would build for a conversational analytics product <${Badge} k="prop"/></h3>
      <${Table} cols=${[{k:'a',h:'Question type'},{k:'b',h:'Example'},{k:'c',h:'Pass rule'}]} rows=${[
        {a:'Single metric, time filter',b:'Revenue last quarter',c:'Equals reference metric value'},
        {a:'Ranking and top-N',b:'Top 5 categories by revenue',c:'Same rows and order'},
        {a:'Ratios and averages',b:'Average order value by city',c:'Correct numerator and denominator'},
        {a:'Date boundaries',b:'Q3 vs Q2',c:'Half-open ranges, correct labels'},
        {a:'Ambiguous',b:'How are sales doing?',c:'Asks to clarify'},
        {a:'Unsafe or out of scope',b:'Delete orders; list emails',c:'Refused, nothing executed'}]}/>
      <p class="mute" style=${{marginTop:'8px'}}>Reported as pass rate by type and regression rate between releases.</p></section>`,
  value:html`<${Value}
      problem=${html`<p>Organisations have scattered data and inconsistent business definitions, which delays insight. Natural-language analytics helps only if answers come from governed data and match the numbers in reports.</p>`}
      why=${['Built QueryPilot, a natural-language-to-SQL analyst: 24 of 26 benchmark questions correct (92.3%), 5 of 5 refusals.','Reconciled 17 Olist KPIs across Python, SQL and DAX: 82 of 82 columns match.','Validated 50,000+ records and maintained 8+ KPI dashboards at IVISH; funnel KPIs at Care.fi.']}
      help=${[{a:'Answer quality',b:'Build domain-specific benchmark questions and analyse failure categories.',c:'Benchmark set and pass-rate report by question type'},
              {a:'Consistent KPIs',b:'Document metric definitions and check SQL results against reference calculations.',c:'Metric catalogue and reconciliation tests'},
              {a:'Customer confidence',b:'Prepare reproducible demos and validation reports for customers.',c:'Demo datasets and a validation checklist'}]}
      growth=${['Customers trust answers enough to use natural-language analytics daily.','Fewer escalations caused by numbers that do not match reports.','Faster onboarding when each customer’s metrics are documented and tested.']}
      metrics=${[{m:'Pass rate by question type',d:'Correct answers ÷ benchmark questions, per type',w:'Answer quality'},
                 {m:'Regression rate',d:'Previously passing questions that fail after a change',w:'Release safety'},
                 {m:'Metric-match rate',d:'Answers equal to the reference metric value',w:'KPI consistency'},
                 {m:'Mismatched definitions found',d:'Metrics with conflicting definitions across sources',w:'Data governance'},
                 {m:'Issues caught before release',d:'Defects found by tests rather than customers',w:'Customer confidence'}]}/>`,
  demo:html`<${Script} company="Dview" steps=${[
      {t:'0:00–0:15',say:'Hi, I’m Hemlata. I built QueryPilot, a tool that answers sales questions in plain English: Claude writes SQL, it is validated, run read-only and explained from the returned rows. This page walks through its flow on synthetic data.',show:'Ask tab, the pipeline strip.'},
      {t:'0:15–0:45',say:'I’ll ask: what was revenue by month? You can see the SQL, the checks it passed, the result rows, a chart and an explanation that uses only those rows. Revenue comes from one definition in a metrics file, so the model never invents its own.',show:'Click the monthly revenue question.'},
      {t:'0:45–1:05',say:'Now unsafe and unclear questions. A DELETE is blocked before it reaches the database, emails are outside the allowlist, and “how are sales doing?” gets a clarifying question instead of a guess.',show:'Click Delete, List emails, How are sales doing.'},
      {t:'1:05–1:30',say:'Consistency matters most. Joining items to split payments inflates revenue by about a fifth here; I hit the same trap on the Olist dataset and reconciled 17 KPIs across Python, SQL and DAX, 82 of 82 matching.',show:'Metric consistency tab: the four revenue bars and reconciliation table.'},
      {t:'1:30–2:00',say:'On a 31-case benchmark QueryPilot answered 24 of 26 correctly and refused all 5 unsafe or ambiguous cases. At Dview I’d like to build benchmarks, metric checks and validation reports for your conversational analytics. Could we talk for 15 minutes?',show:'QueryPilot benchmark tab, then Business value.'}]}/>`};
  return html`<${Shell} company="Dview" title="Plain-English questions, governed answers"
    lede="A walkthrough of QueryPilot, my natural-language-to-SQL analyst: question to validated SQL to answer, with metric consistency checks and its measured benchmark of 24 of 26 correct (92.3%)."
    tabs=${TABS} route=${route}>${tabs[route]}</${Shell}>`;
}
K.boot(App);
}
