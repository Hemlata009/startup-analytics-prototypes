// Shared React (htm, no build step) components for the four proof-of-work prototypes.
// htm is used instead of JSX so the pages need no compiler; everything runs in the browser.
(function(){
const {useState,useEffect,useRef,useMemo}=React;
const html=htm.bind(React.createElement);

// Seeded random numbers so the synthetic data is identical on every load.
function rng(seed){let a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function normal(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
const sum=a=>a.reduce((s,x)=>s+x,0);
const mean=a=>a.length?sum(a)/a.length:NaN;
function quant(a,q){if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y);const p=(s.length-1)*q,lo=Math.floor(p),hi=Math.ceil(p);return s[lo]+(s[hi]-s[lo])*(p-lo)}
const median=a=>quant(a,.5);
const pct=(n,d,dp=1)=>d?(100*n/d).toFixed(dp)+'%':'–';
const num=(x,dp=0)=>Number.isFinite(x)?x.toLocaleString('en-IN',{maximumFractionDigits:dp,minimumFractionDigits:dp}):'–';
const by=(a,f)=>{const m=new Map();for(const x of a){const k=f(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x)}return m};
const SER=['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)','var(--s6)','var(--s7)','var(--s8)'];

function useHash(tabs){
  const get=()=>{const h=location.hash.slice(1);return tabs.some(t=>t.id===h)?h:tabs[0].id};
  const [r,setR]=useState(get);
  useEffect(()=>{const f=()=>{setR(get());window.scrollTo(0,0)};addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f)},[]);
  return r;
}

function Shell({company,title,lede,tabs,route,children}){
  return html`
  <div class="strip"><div class="wrap">
    <span><b>Proof of work for ${company}</b> · prepared by Hemlata, Data Analyst / AI Data Analyst</span>
    <span>Independent prototype · synthetic data · not affiliated with ${company}</span>
  </div></div>
  <header class="wrap hero"><h1>${title}</h1><p>${lede}</p><p class="contact">Hemlata · hemlata09h@gmail.com · <a href="https://www.linkedin.com/in/hemlata009">LinkedIn</a>${' · '}<a href="https://github.com/hemlata009">GitHub</a>${' · '}<a href="https://hemlata-portfolio-snowy.vercel.app">Portfolio</a></p></header>
  <nav class="tabs" aria-label="Sections"><div class="wrap">
    ${tabs.filter(t=>!t.hidden||route===t.id).map(t=>html`<a key=${t.id} href=${'#'+t.id} aria-current=${route===t.id?'page':null}>${t.label}</a>`)}
  </div></nav>
  <main class="wrap">${children}</main>
  <footer><div class="wrap">
    Hemlata · B.Tech, IIITDM Jabalpur · <a href="https://www.linkedin.com/in/hemlata009">LinkedIn</a>${' · '}<a href="https://github.com/hemlata009">GitHub</a>${' · '}<a href="https://hemlata-portfolio-snowy.vercel.app">Portfolio</a>${' · hemlata09h@gmail.com'}<br/>
    Every number on the dashboard is computed live from a clearly labelled synthetic dataset. Nothing here describes ${company}'s
    internal data, problems or results. Badges mark <span class="badge done">Completed</span> work from my resume and
    <span class="badge prop">Proposed</span> work I would do with your team.
  </div></footer>`;
}

const Badge=({k})=>k==='done'?html`<span class="badge done">Completed</span>`:k==='syn'?html`<span class="badge syn">Synthetic data</span>`:html`<span class="badge prop">Proposed</span>`;

function KPI({label,value,sub,tone}){return html`<div class=${'panel kpi '+(tone||'')}><div class="l">${label}</div><div class="v">${value}</div>${sub&&html`<div class="s">${sub}</div>`}</div>`}

function Bars({rows,max,fmt}){
  const m=max??Math.max(...rows.map(r=>r.value),1);
  return html`<div class="bars">${rows.map((r,i)=>html`<div class="bar" key=${r.label} title=${r.label+': '+(r.display??(fmt?fmt(r.value):r.value))}>
    <span>${r.label}</span><div class="t"><div class="f" style=${{width:Math.max(0,100*r.value/m)+'%',background:r.color||'var(--s1)'}}></div></div>
    <span class="n">${r.display??(fmt?fmt(r.value):r.value)}</span></div>`)}</div>`;
}

function Funnel({steps}){
  const top=steps[0].n;
  return html`<div class="bars">${steps.map((s,i)=>html`<div class="bar" key=${s.label} title=${s.label+': '+num(s.n)}>
    <span>${s.label}</span><div class="t" style=${{height:'26px'}}><div class="f" style=${{width:100*s.n/top+'%',background:'var(--s1)'}}></div></div>
    <span class="n">${num(s.n)} <small>${i?pct(s.n,steps[i-1].n,0)+' of prev':'100%'}</small></span></div>`)}</div>`;
}

// Line chart drawn at its real width; crosshair + tooltip on hover.
function Line({series,xLabels,height=240,yFmt=v=>num(v,1),bands,marks}){
  const box=useRef(null);const [w,setW]=useState(600);const [hi,setHi]=useState(null);
  useEffect(()=>{const ro=new ResizeObserver(e=>setW(e[0].contentRect.width||600));ro.observe(box.current);return()=>ro.disconnect()},[]);
  const all=series.flatMap(s=>s.values.filter(v=>v!=null));
  let lo=Math.min(...all),hiV=Math.max(...all);if(bands)for(const b of bands){lo=Math.min(lo,b.y0);hiV=Math.max(hiV,b.y1)}
  const pad=(hiV-lo)*.08||1;const dmin=Math.min(...all);lo=Math.max(dmin>=0?0:-Infinity,lo-pad);hiV+=pad;
  const L=44,R=10,T=10,B=24,n=xLabels.length;
  const x=i=>L+(w-L-R)*(n>1?i/(n-1):.5),y=v=>T+(height-T-B)*(1-(v-lo)/(hiV-lo));
  const ticks=[0,1,2,3,4].map(k=>lo+(hiV-lo)*k/4);
  const step=Math.max(1,Math.ceil(n/Math.max(2,Math.floor(w/90))));
  const path=vals=>{let d='',pen=false;vals.forEach((v,i)=>{if(v==null){pen=false;return}d+=(pen?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1);pen=true});return d};
  const move=e=>{const r=e.currentTarget.getBoundingClientRect();const i=Math.round((e.clientX-r.left-L)/((w-L-R)/(n-1||1)));setHi(i>=0&&i<n?i:null)};
  return html`<div class="chart" ref=${box}>
    <svg height=${height} onMouseMove=${move} onMouseLeave=${()=>setHi(null)} role="img" aria-label=${series.map(s=>s.name).join(', ')}>
      ${ticks.map(t=>html`<g key=${t}><line x1=${L} x2=${w-R} y1=${y(t)} y2=${y(t)} stroke="var(--line)" stroke-width="1"/><text x=${L-6} y=${y(t)+4} text-anchor="end" font-size="12" fill="var(--mute)">${yFmt(t)}</text></g>`)}
      ${(bands||[]).map(b=>html`<rect key=${b.y0} x=${L} width=${w-L-R} y=${y(b.y1)} height=${y(b.y0)-y(b.y1)} fill=${b.fill||'var(--pale)'} opacity=".7"/>`)}
      ${xLabels.map((l,i)=>i%step===0&&html`<text key=${i} x=${x(i)} y=${height-6} text-anchor="middle" font-size="12" fill="var(--mute)">${l}</text>`)}
      ${series.map(s=>html`<path key=${s.name} d=${path(s.values)} fill="none" stroke=${s.color} stroke-width="2" stroke-linejoin="round"/>`)}
      ${(marks||[]).map((m,k)=>html`<circle key=${k} cx=${x(m.i)} cy=${y(m.v)} r="5" fill=${m.color||'var(--bad)'} stroke="var(--bg)" stroke-width="2"><title>${m.label}</title></circle>`)}
      ${hi!=null&&html`<line x1=${x(hi)} x2=${x(hi)} y1=${T} y2=${height-B} stroke="var(--mute)" stroke-dasharray="3 3"/>`}
    </svg>
    ${hi!=null&&html`<div class="tip" style=${{left:x(hi)+'px',top:'24px'}}>${xLabels[hi]}${series.map(s=>html`<div key=${s.name}>${s.name}: ${s.values[hi]==null?'missing':yFmt(s.values[hi])}</div>`)}</div>`}
    ${series.length>1&&html`<div class="legend">${series.map(s=>html`<span key=${s.name}><i style=${{background:s.color}}></i>${s.name}</span>`)}</div>`}
  </div>`;
}

function Insights({items}){
  return html`<div class="ins">${items.map((it,i)=>html`<div class="panel" key=${i}>
    <div class="k">${i+1}</div><h3 style=${{margin:0}}>${it.title}</h3><div>${it.body}</div><div class="a"><b>Action:</b> ${it.action}</div></div>`)}</div>`;
}

function Table({cols,rows,cls}){
  return html`<div class="scroll"><table class=${cls||'stack'}><thead><tr>${cols.map(c=>html`<th key=${c.k} class=${c.num?'num':''}>${c.h}</th>`)}</tr></thead>
  <tbody>${rows.map((r,i)=>html`<tr key=${i}>${cols.map(c=>html`<td key=${c.k} data-l=${c.h} class=${c.num?'num':''}>${c.f?c.f(r):r[c.k]}</td>`)}</tr>`)}</tbody></table></div>`;
}

// Simulated assistant: deterministic rules over the synthetic data, never a real LLM.
function Assistant({intro,suggestions,answer,placeholder}){
  // opens with the first suggested question already answered, so the tool is shown in use
  const [log,setLog]=useState(()=>[{q:suggestions[0],a:answer(suggestions[0])}]);const [q,setQ]=useState('');const end=useRef(null);
  const ask=t=>{t=(t||'').trim();if(!t)return;setLog(l=>[...l,{q:t,a:answer(t)}]);setQ('')};
  useEffect(()=>{end.current&&end.current.scrollIntoView({block:'nearest'})},[log]);
  return html`<div class="chat">
    <div class="note">Simulated assistant: rule-based answers computed from the synthetic data in this page. No language model or API is called.</div>
    <p>${intro}</p>
    <div style=${{display:'flex',flexWrap:'wrap',gap:'8px'}}>${suggestions.map(s=>html`<button class="chip" key=${s} onClick=${()=>ask(s)}>${s}</button>`)}</div>
    <div class="msgs">${log.map((m,i)=>html`<${React.Fragment} key=${i}><div class="msg q">${m.q}</div>
      <div class=${'msg a'+(m.a.refused?' ref':'')}>
        ${m.a.steps&&html`<div class="steps">${m.a.steps.map(s=>html`<span key=${s[0]} class=${s[1]?'ok':'no'}>${s[1]?'✓':'✕'} ${s[0]}</span>`)}</div>`}
        ${m.a.sql&&html`<pre style=${{background:'var(--bg)',padding:'10px',borderRadius:'8px',margin:'6px 0'}}><code>${m.a.sql}</code></pre>`}
        <div>${m.a.text}</div>
        ${m.a.table&&html`<div style=${{marginTop:'8px'}}><${Table} cols=${m.a.table.cols} rows=${m.a.table.rows}/></div>`}
        ${m.a.bars&&html`<div style=${{marginTop:'8px'}}><${Bars} rows=${m.a.bars} fmt=${m.a.fmt}/></div>`}
        ${m.a.source&&html`<div class="mute" style=${{fontSize:'13px',marginTop:'6px'}}>Grounded in: ${m.a.source}</div>`}
      </div></${React.Fragment}>`)}<div ref=${end}></div></div>
    <form class="ask" onSubmit=${e=>{e.preventDefault();ask(q)}}>
      <input type="text" id="ask" aria-label="Ask a question" placeholder=${placeholder||'Ask a question about this data'} value=${q} onInput=${e=>setQ(e.target.value)}/>
      <button class="pri" type="submit">Ask</button></form>
  </div>`;
}

function Value({problem,help,growth,metrics,why}){
  return html`<section><h2>Business value & my contribution</h2>
    <div class="g2">
      <div class="zone"><h3>The business problem</h3>${problem}</div>
      <div class="zone"><h3>Why me <${Badge} k="done"/></h3><ul class="tight">${why.map((w,i)=>html`<li key=${i}>${w}</li>`)}</ul></div>
    </div></section>
    <section><h3>How I can help <${Badge} k="prop"/></h3>
      <${Table} cols=${[{k:'a',h:'Area'},{k:'b',h:'What I would own'},{k:'c',h:'First 30–60 days'}]} rows=${help}/></section>
    <section><h3>Growth opportunities</h3><ul class="tight">${growth.map((g,i)=>html`<li key=${i}>${g}</li>`)}</ul></section>
    <section><h3>How success would be measured</h3>
      <${Table} cols=${[{k:'m',h:'Metric'},{k:'d',h:'Definition'},{k:'w',h:'Why it matters'}]} rows=${metrics}/>
      <p class="mute" style=${{marginTop:'8px'}}>Baselines and targets would be agreed with your team from real data; I have not assumed any current values.</p></section>`;
}

function Script({steps,company}){
  const [msg,setMsg]=useState('');
  const text=steps.map(s=>`${s.t}  ${s.say}`).join('\n\n');
  const copy=()=>{try{navigator.clipboard.writeText(text).then(()=>setMsg('Copied'),()=>setMsg('Copy blocked: select the text instead'))}catch(e){setMsg('Copy blocked: select the text instead')}};
  return html`<section><h2>Two-minute demo script for ${company} founders</h2>
    <p class="mute">Spoken words on the left of each step; what to show underneath. About 260–300 words, roughly 2 minutes at a calm pace.</p>
    <p><button onClick=${copy}>Copy script</button> <span class="mute">${msg}</span></p>
    <div class="script">${steps.map((s,i)=>html`<div class="panel row" key=${i}><div class="t">${s.t}</div><div><div>${s.say}</div><div class="show">Show: ${s.show}</div></div></div>`)}</div></section>`;
}

function boot(App){
  const root=ReactDOM.createRoot(document.getElementById('app'));
  root.render(html`<${App}/>`);
}

window.K={html,useState,useEffect,useRef,useMemo,rng,normal,sum,mean,quant,median,pct,num,by,SER,useHash,Shell,Badge,KPI,Bars,Funnel,Line,Insights,Table,Assistant,Value,Script,boot};
})();
