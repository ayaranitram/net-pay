// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
// How often does a simple goal-seeking player reach each scenario's goal?  node tests/scenarios.test.js <rim|aquifer|faulted> [json overrides]
const {load,R}=require('./rules.test.js');const W=9,H=16,name=process.argv[2],sc={...R.SCENARIOS[name],...JSON.parse(process.argv[3]||'{}')};R.T.rate=3;
const clone=g=>g.map(r=>r.map(c=>c&&{...c}));
const tally=(st,e)=>{if(e.k==='flow')for(const w of e.wells)for(const q of w.cells)if(q.c.orig&&!q.trapped){if(sc.of.includes(q.c.t))st.got++;if(q.c.t==='G')st.gas++}st.dp+=e.dp||0};
function place(g,s,t,X,inj){const k=s.map((p,i)=>[X+p[0],p[1],t[i]]);let y=0;const ok=y=>k.every(([x,j])=>x>=0&&x<W&&j+y<H&&!g[j+y][x]);if(!ok(0))return null;while(ok(y+1))y++;const n=clone(g);let well=null;k.forEach(([x,j,t])=>{const c=R.cell(t,t==='D'?{inj}:{});n[j+y][x]=c;if(t==='D')well=c});const st={got:0,gas:0,dp:0};for(const e of R.resolve(n,well))tally(st,e);return{g:n,st}}
function value(l,P){const c=clone(l.g),st={...l.st};for(let i=0;R.producing(c)&&i<40;i++){for(const e of R.flow(c))tally(st,e);if(sc.encroach)for(const e of R.encroach(c,sc.encroach));}let wait=0;
 l.g.forEach((r,y)=>r.forEach((c,x)=>{if(c&&c.t==='D'&&!c.id&&!c.on&&!c.inj){const p=R.plan(l.g,x,y,Math.min(3,c.lvl+1)),o=p.gone.filter(q=>l.g[q.y][q.x].orig&&sc.of.includes(l.g[q.y][q.x].t)&&!l.g[q.y][q.x].by).length,bad=sc.gasMax?p.G:0;wait+=o*.6-bad}}));
 let hs=0;for(let x=0;x<W;x++){let h=0;for(let y=0;y<H;y++)if(l.g[y][x]){h=H-y;break}hs+=h*h}
 return st.got*12+wait*8-(sc.gasMax?st.gas*9:0)-hs*.12+(P+st.dp<=0?-500:0)}
function play(){const g0=load(sc);let g=g0,P=100,got=0,gas=0,n=0;const tot=g.flat().filter(c=>R.counts(sc,c)).length,gt=g.flat().filter(c=>c&&c.orig&&c.t==='G').length,d={q:[],mix:sc.mix};let next=R.T.faultEvery[sc.mix.F];
 const run=gen=>{const st={got:0,gas:0,dp:0};for(const e of gen)tally(st,e);got+=st.got;gas+=st.gas;P=Math.min(100,P+st.dp)};
 const done=()=>got/tot*100>=sc.goal?'win':sc.gasMax&&gas/gt*100>sc.gasMax?'gas':P<=0?'pressure':null;
 while(n<sc.limit){const p=R.take(g,d);n++;let o=[],s=p.s;for(let r=0;r<4;r++){for(let x=0;x<W;x++)for(const inj of p.t[0]==='D'&&!r?[false,true]:[false]){const l=place(g,s,p.t,x,inj);if(l)o.push(l)}s=R.turn(s);if(p.t[0]==='D')break}
  if(!o.length)return{why:'top',n,got:got/tot};let b,bv=-1e9;for(const l of o){const v=value(l,P)+Math.random();if(v>bv){bv=v;b=l}}
  g=b.g;got+=b.st.got;gas+=b.st.gas;P=Math.min(100,P+b.st.dp);if(next&&n>=next){next=n+R.T.faultEvery[sc.mix.F];run(R.slip(g,R.newFault(g)))}run(R.flow(g));if(sc.encroach)run(R.encroach(g,sc.encroach));const w=done();if(w)return{why:w,n,got:got/tot}}
 for(let i=0;R.producing(g)&&i<40;i++){run(R.flow(g));const w=done();if(w)return{why:w,n,got:got/tot}}return{why:'time',n,got:got/tot}}
const r=Array.from({length:30},play),av=f=>(r.reduce((a,x)=>a+f(x),0)/r.length).toFixed(2);console.log(name,process.argv[3]||'','pieces',av(x=>x.n),'recovery',av(x=>x.got),JSON.stringify(r.reduce((a,x)=>(a[x.why]=(a[x.why]||0)+1,a),{})));
