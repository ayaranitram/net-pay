// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
// node tests/rules.test.js [json tuning overrides] [random|greedy]   LEVEL=easy|medium|hard
const R=require('../rules.js'),A=require('assert');const RATE=R.T.rate;R.T.rate=4; // scenarios below are written for 4 blocks per turn
const mk=rows=>{const g=rows.map(r=>[...r].map(c=>c==='.'?null:R.cell(c)));R.mark(g);return g};
const str=g=>g.map(r=>r.map(c=>c?c.t:'.').join(''));
const drop=(g,x,t='D',auto=true)=>{const c=t==='I'?R.cell('D',{inj:true}):R.cell(t);g[0][x]=c;const e=[...R.resolve(g,c.t==='D'?c:null)];for(let i=0;auto&&R.producing(g)&&i<50;i++)e.push(...R.flow(g));return e};
let g=mk(['.....','.....','.....','GGOWO','OOOGO','WWOGG']);
let e=drop(g,0).find(e=>e.k==='drill').plan;A.deepEqual([e.G,e.O,e.turns],[2,5,2]);A.deepEqual(str(g).slice(3),['...WO','...GO','WW.GG']);
g=mk(['.....','.....','.....','SS.SS','OGWOG','GWOGW']);let s=drop(g,2,'S').find(e=>e.k==='seal');A(s.wall);A.deepEqual(str(g).slice(4),['GGGGO','OOWWW']);
g=mk(['.....','.....','SSSSS','GGGGG','OOOOO','WWWWW']);A(drop(g,2).some(q=>q.k==='rig'));drop(g,2);A.deepEqual(str(g),['.....','.....','.....','.....','.....','WWWWW']);
g=mk(['.....','.....','SSSSS','GGGGG','SSSSS','OOOOO']);drop(g,2);drop(g,2);A.deepEqual(str(g).slice(3),['..D..','SSSSS','OOOOO']);drop(g,2);A.deepEqual(str(g).join('').replace(/\./g,''),'');
g=mk(['...','...','...','.D.','SSS','OOO']);A(drop(g,1,'O').some(e=>e.k==='buried'));
// segregation leaves a barren bottom row: it compacts in the same turn
g=mk(['.....','.....','.....','SSSS.','WWWWW','SWOWS']);{const k=drop(g,4,'S').map(e=>e.k);A(k.indexOf('basement')>k.indexOf('seal')&&k.includes('seal'),k.join())}
// a full shale bottom row disappears
g=mk(['.....','.....','.....','.....','.....','SSSS.']);A(drop(g,4,'S').some(e=>e.k==='basement'));A(!g.flat().some(Boolean));
// a well leaves what lies above its entry point
g=mk(['.....','.....','GG...','OO...','OOOOO','OOOOO']);{const p=drop(g,3).find(e=>e.k==='drill').plan;A.deepEqual([p.O,p.G,p.attic],[10,0,4]);A.deepEqual(str(g).slice(4),['GG...','OO...'])}
// a pool drains at the well's rate; a second well in it doubles the pace, and blocks pay once
g=mk(['.....','.....','.....','OOOOO','OOOOO','OOOOO']);{const left=()=>g.flat().filter(c=>c&&c.t==='O').length;const a=drop(g,1,'D',false).find(e=>e.k==='drill');[...R.flow(g)];A.equal(left(),11);const b=drop(g,3,'D',false).find(e=>e.k==='drill');A.equal(b.plan.npv,0);let paid=0,n=0;while(R.producing(g)){for(const e of R.flow(g))paid+=e.npv||0;n++;if(n===1)A.equal(left(),3)}A.equal(n,2);A.equal(paid,a.plan.npv-4*a.plan.npv/15)}
// what the preview promises is what is paid and lost in total
g=mk(['.....','.....','.....','GGOWO','OOOGO','WWOGG']);{const e=drop(g,0),p=e.find(q=>q.k==='drill').plan,sum=k=>e.reduce((n,q)=>n+(q[k]||0),0);A.equal(sum('npv'),p.npv-R.T.wellCost);A(Math.abs(sum('dp')-p.dp)<1e-6)}
// burying a producing well stops it
g=mk(['.....','.....','.....','.....','OOOOO','OOOOO']);drop(g,1,'D',false);[...R.flow(g)];A(drop(g,1,'W').some(e=>e.k==='buried'));A(!R.producing(g));
// a cased well keeps the seal closed while it produces
g=mk(['.....','.....','SSSSS','GGGGG','OOOOO','WWWWW']);drop(g,2,'D',false);drop(g,2,'D',false);[...R.flow(g)];A(g.flat().filter(R.fluid).every(c=>c.sealed));
// ---- injection ----
const tot=(e,k)=>e.reduce((n,q)=>n+(q[k]||0),0),near=(a,b)=>A(Math.abs(a-b)<1e-6,a+' vs '+b);
const FL=['.....','.....','.....','.OOOO','.OOOO','WWWWW'];
// into water under oil: twice as fast, half the pressure loss, same money, no side effects, and it leaves at the end
{let a=mk(FL);const e=drop(a,2),t0=e.filter(q=>q.k==='flow').length;g=mk(FL);A.equal(drop(g,0,'I').find(q=>q.k==='drill').plan.kind,'inject');A(g.flat().some(c=>c&&c.on));const f=drop(g,2);A.equal(t0,2);A.equal(f.filter(q=>q.k==='flow').length,1);A.equal(tot(f,'npv'),tot(e,'npv'));near(tot(f,'dp'),tot(e,'dp')/2);A.equal(tot(f,'wet')+tot(f,'trapped'),0);A(!g.flat().some(c=>c&&c.t==='D'));A.deepEqual(str(g)[5],'WWWWW')}
// water with no oil or gas connected (oil beside it is behind a barrier): nothing happens
g=mk(['.....','.....','.....','.....','.....','WWOOO']);{const e=drop(g,0,'I');A.equal(e.find(q=>q.k==='drill').plan.kind,'idle');A.equal(tot(e,'dp'),0);A.deepEqual(str(g)[5],'WWOOO')}
// into oil: fast, but 1 block in 4 leaves water, at the bottom
g=mk(['.....','.....','.....','.....','OOOOO','OOOOO']);drop(g,0,'I');{const e=drop(g,3);A.equal(tot(e,'wet'),2);A.equal(tot(e,'O'),10);A.equal(g.flat().filter(c=>c&&c.t==='W').length,2);A.equal(e.filter(q=>q.k==='flow').length,2)}
// into gas: no faster, half the pressure loss, a third of the gas is trapped and pays nothing
for(const rows of[['.....','.....','.....','.....','.GGG.','GGGGG'],['.....','.....','.....','.GGGG','.GGGG','WWWWW']]){const b=mk(rows),e0=drop(b,2),n=tot(e0,'G');g=mk(rows);drop(g,0,'I');const e=drop(g,2);A.equal(tot(e,'trapped'),Math.floor(n/3));A.equal(tot(e,'G')+tot(e,'trapped'),n);A.equal(e.filter(q=>q.k==='flow').length,e0.filter(q=>q.k==='flow').length);A(tot(e,'npv')<tot(e0,'npv'));A(tot(e,'dp')>tot(e0,'dp')/2)}
// the forecast equals what really happens, for producers and injectors
{g=mk(FL);drop(g,0,'I');g[0][2]=null;const f=R.forecast(g,2,2,false),e=drop(g,2);A.equal(f.npv,tot(e,'npv'));near(f.dp,tot(e,'dp'));A.equal(f.turns,1)}
{g=mk(FL);drop(g,2,'D',false);const f=R.forecast(g,0,4,true);A.deepEqual([f.before,f.turns,f.npv],[2,1,-R.T.wellCost]);A(f.dp>0)}
// stacking an injector on a producer converts it
g=mk(['.....','.....','.....','OOOOO','OOOOO','WWWWW']);drop(g,2,'D',false);A(R.producing(g));drop(g,2,'I',false);A(!R.producing(g)&&g.flat().some(c=>c&&c.on&&c.lvl===2));
// two stacked wells inject below a seal without breaking it
g=mk(['.....','.....','SSSSS','OOOOO','OOOOO','WWWWW']);A(drop(g,0,'I').some(q=>q.k==='rig'));drop(g,0,'I');A(g.flat().some(c=>c&&c.on));A(g.flat().filter(R.fluid).every(c=>c.sealed));
// only shale seals: a well standing in a gap does not, and earns nothing
for(const t of['D','I']){g=mk(['.....','.....','.....','SS.SS','OOOOO','WWWWW']);const e=drop(g,2,t,false);A(!e.some(q=>q.k==='seal'));A(!g.flat().some(c=>R.fluid(c)&&c.sealed))}
// ...nor does a drilled well once its shale is not on both sides of it
g=mk(['.....','.....','.....','..SSS','OOOOO','WWWWW']);drop(g,2,'D',false);drop(g,2,'D',false);A(!g.flat().some(c=>R.fluid(c)&&c.sealed));
// every well costs the same money on landing and no pressure: dry, useless or waiting
for(const t of['D','I']){g=mk(['.....','.....','.....','.....','.....','OO.OO']);const e=drop(g,2,t);A.equal(tot(e,'npv'),-R.T.wellCost);A.equal(tot(e,'dp'),0);A(e.some(q=>q.k==='drill'&&q.plan.kind==='dry'))}
g=mk(['.....','.....','.....','.....','.....','WWOOO']);{const e=drop(g,0,'I');A.equal(tot(e,'npv'),-R.T.wellCost);A.equal(tot(e,'dp'),0)}
g=mk(['.....','.....','.....','.....','SSSSS','OOOOO']);{const e=drop(g,0,'D',false).filter(q=>q.k!=='seal');A.equal(tot(e,'npv'),-R.T.wellCost);A.equal(tot(e,'dp'),0)}
g=mk(['.....','.....','.....','.....','.....','SSOSS']);A.equal(tot([...drop(g,0),...drop(g,0)],'npv'),-2*R.T.wellCost);
// turning keeps the pivot in place, goes clockwise (right, down, left, up) and closes after four turns
A.deepEqual(R.spin([[0,0],[1,0]],0),[[0,0],[0,1]].map(p=>p.map(v=>v+0)));
for(const [s,k] of[[[[0,0],[1,0]],0],[[[0,0],[1,0],[2,0]],1],[[[0,0],[1,0],[2,0],[3,0]],1],[[[0,0],[1,0],[0,1]],0]]){A.equal(R.pivot(s),k);let q=s;for(let i=0;i<4;i++){q=R.spin(q,k);A(q[k][0]===s[k][0]&&q[k][1]===s[k][1])}A(q.every((p,i)=>p[0]===s[i][0]&&p[1]===s[i][1]))}
// ---- faults ----
const slip=(g,x,side,drop)=>[...R.slip(g,{x,side,drop})],SL=g=>g.flat().filter(c=>R.fluid(c)&&c.sealed).length,sealedBoard=rows=>{const g=mk(rows);[...R.resolve(g,null)];return g};
const ONE=['.....','.....','SSSSS','GGGGG','OOOOO','WWWWW'],TWO=['.....','SSSSS','SSSSS','GGGGG','OOOOO','WWWWW'];
// throw 1 on a seal 1 thick: sand faces shale, it holds. Throw 2: sand faces open rock, it leaks. A seal 2 thick survives throw 2
g=sealedBoard(ONE);{const e=slip(g,3,'R',1).find(q=>q.k==='slipped');A.equal(e.broken,0);A.equal(e.had,13);A.equal(e.lostHC,0)}
g=sealedBoard(ONE);{const e=slip(g,3,'R',2),q=e.find(q=>q.k==='slipped');A.equal(q.broken,11);A.equal(q.lostHC,2);A.equal(SL(g),0);A.deepEqual(str(g),['.....','.....','SSS..','GGG..','OOOSS','WWWGG'])}
g=sealedBoard(TWO);A.equal(slip(g,3,'R',2).find(q=>q.k==='slipped').broken,0);A.equal(SL(g),11);
// left side drops the mirror image
g=sealedBoard(ONE);slip(g,2,'L',2);A.deepEqual(str(g),['.....','.....','..SSS','..GGG','SSOOO','GGWWW']);
// reverse fault: the side rises on new shale, same juxtaposition rule, and nothing is lost
const up=(g,x,side,drop)=>[...R.slip(g,{x,side,drop,up:true})];
g=sealedBoard(ONE);{const q=up(g,3,'R',1).find(q=>q.k==='slipped');A.deepEqual([q.broken,q.lostHC],[0,0]);A.deepEqual(str(g),['.....','...SS','SSSGG','GGGOO','OOOWW','WWWSS'])}
g=sealedBoard(ONE);A(up(g,3,'R',2).find(q=>q.k==='slipped').broken>0);
// near the surface it only rises as far as there is room
{const t=R.empty(9,16);for(let y=6;y<16;y++)t[y][8]=R.cell('O');[...R.slip(t,{x:5,side:'R',drop:2,up:true})];A(t[5][8]&&!t[4][8])}
// a slip never pays twice for a seal that holds
g=sealedBoard(ONE);A.equal(tot(slip(g,3,'R',1),'dp'),0);
// a producer keeps what it still touches and loses what now faces shale; nothing stays booked without a well
g=sealedBoard(['.....','.....','.....','SSSSS','OOOOO','OOOOO']);drop(g,0,'D',false);drop(g,0,'D',false);{const n=()=>g.flat().filter(c=>c&&c.by).length;A.equal(n(),10);const q=slip(g,3,'R',1).find(q=>q.k==='slipped');A.equal(q.cut,0);A.equal(n(),8)}
g=sealedBoard(['.....','.....','.....','SSSSS','OOOOO','OSSSO']);drop(g,0,'D',false);drop(g,0,'D',false);{const q=slip(g,3,'R',1).find(q=>q.k==='slipped');A.equal(q.cut,2);A.equal(g.flat().filter(c=>c&&c.by).length,4);for(let i=0;R.producing(g)&&i<9;i++)[...R.flow(g)];A(!R.producing(g))}
// wells ride down with their column and are never lost to a slip
g=mk(['.....','.....','.....','.....','.....','OOOOO']);drop(g,4,'D',false);slip(g,3,'R',2);A(g[5][4]&&g[5][4].t==='D');
// the real rate: the nearest blocks of the top level first, the block under the well last in its level
R.T.rate=RATE;g=mk(['.....','.....','.....','.....','OOOOO','OOOOO']);drop(g,2,'D',false);{const order=[];while(R.producing(g))for(const e of R.flow(g))if(e.k==='flow')order.push(e.wells[0].cells.map(q=>q.x).join(''));A.equal(RATE,3);A.equal(order.join('').length,10);A.equal(order[0],'130');A.equal(order[1].slice(0,2),'42')}
// review: a well whose last blocks leave with a fault is cleared away, not left standing
g=mk(['.....','.....','.....','.....','....O','OOOOW']);drop(g,4,'D',false);slip(g,3,'R',2);A(g.flat().some(c=>c&&c.t==='D'));A(R.active(g));[...R.flow(g)];A(!g.flat().some(c=>c&&c.t==='D'));A(!R.active(g));
// review: shale across a fault does not collapse when a well that lost that side finishes; the well's own side still does
g=sealedBoard(['.......','.......','.......','SSSSSSS','OOOOOOO','WWWWWWW']);drop(g,0,'D',false);drop(g,0,'D',false);A.equal(slip(g,3,'R',1).find(q=>q.k==='slipped').cut,4);{let d;for(let i=0;!d&&i<9;i++)d=[...R.flow(g)].find(q=>q.k==='done');A.deepEqual(d.caps.map(q=>q.x),[1,2])}
// review: a rig waiting on shale starts producing, at no extra cost, when its shale collapses onto oil
{g=mk(['.....','.....','SSS..','GGG..','SSS..','OOO..']);drop(g,0,'D',false);const e=[...drop(g,2,'D'),...drop(g,2,'D')];for(let i=0;R.active(g)&&i<20;i++)e.push(...R.flow(g));
 A(!g.some((r,y)=>r.some((c,x)=>c&&c.t==='D'&&!c.id&&!c.on&&y<5&&R.hc(g[y+1][x]))))}
{g=mk(['.....','.....','.....','.....','OOO..','OOO..']);const c=R.cell('D');g[3][1]=c;const e=[...R.slip(g,{x:4,side:'R',drop:1})];A(e.some(q=>q.k==='drill'&&q.woke));A(R.producing(g));A.equal(tot(e,'npv'),0)}
// a waiting injector switches on; on water alone or on shale a rig keeps waiting; on the bare floor it leaves
{g=mk(['.....','.....','.....','.....','.OOOO','WWWWW']);g[4][0]=R.cell('D',{inj:true});[...R.slip(g,{x:4,side:'R',drop:0})];A(g[4][0].on)}
{g=mk(['.....','.....','.....','.....','.....','WWS..']);g[4][0]=R.cell('D');g[4][2]=R.cell('D');g[5][4]=R.cell('D');[...R.slip(g,{x:4,side:'R',drop:0})];A(g[4][0]&&!g[4][0].id&&g[4][2]&&!g[4][2].id&&!g[5][4])}
// a rising fault is only announced with room to rise
{const t=R.empty(9,16);for(let y=6;y<16;y++)for(let x=0;x<9;x++)t[y][x]=R.cell('S');for(let i=0;i<200;i++)A(!R.newFault(t).up);const f=Array.from({length:200},()=>R.newFault(R.empty(9,16)));A(f.some(q=>q.up)&&f.some(q=>!q.up))}
// ---- scenarios ----
const load=(sc)=>{const g=R.board(sc.rows,16).map(r=>[...r].map(c=>c==='.'?null:R.cell(c)));R.mark(g);g.flat().forEach(c=>{if(!c)return;if(c.sealed)c.counted=true;if(R.hc(c))c.orig=true});return g};
for(const [k,sc] of Object.entries(R.SCENARIOS)){g=load(sc);A(sc.rows.every(r=>r.length===9));const n=[...R.resolve(g,null)].length;A.equal(n,0,k+' must open at rest')}
// thin rim: two wells on the flank take only oil; two wells on the crest take the gas too
g=load(R.SCENARIOS.rim);drop(g,0);drop(g,0,'D',false);{const e=[];while(tot(e,'O')<8)e.push(...R.flow(g));A.equal(tot(e,'G'),0)}
g=load(R.SCENARIOS.rim);drop(g,4);{const e=drop(g,4);A.deepEqual([tot(e,'O'),tot(e,'G')],[9,12])}
// strong aquifer: each step floods the outermost oil on the water, in place, and a well loses booked blocks that flood
g=load(R.SCENARIOS.aquifer);{const n=t=>g.flat().filter(c=>c&&c.t===t).length,o=n('O'),w=n('W');const e=[...R.encroach(g,1)];A.deepEqual(e[0].cells.map(q=>[q.x,q.y]),[[0,13]]);A.deepEqual([n('O'),n('W')],[o-1,w+1]);drop(g,4,'D',false);const j=()=>g.flat().filter(c=>c&&c.by).length,b=j();[...R.encroach(g,1)];A.equal(j(),b-1);for(let k=0;k<40;k++)[...R.encroach(g,1)];A.equal(n('O'),0);for(let k=0;R.active(g)&&k<5;k++)[...R.flow(g)];A(!g.flat().some(c=>c&&c.t==='D'))}
// faulted field: three separate compartments
g=load(R.SCENARIOS.faulted);drop(g,1);{const e=drop(g,1);A.equal(tot(e,'O')+tot(e,'G'),9)}
module.exports={load,R};if(require.main===module)console.log('rules ok');else return;
// bots
const W=9,H=16;if(process.env.LEVEL==='easy')R.T.loss=R.T.easyLoss;if(process.argv[2])Object.assign(R.T,JSON.parse(process.argv[2]));
function land(g,s,t,X,inj){const k=s.map((p,i)=>[X+p[0],p[1],t[i]]);let y=0;const ok=y=>k.every(([x,j])=>x>=0&&x<W&&j+y<H&&!g[j+y][x]);if(!ok(0))return null;while(ok(y+1))y++;const n=g.map(r=>r.map(c=>c&&{...c}));let well=null;k.forEach(([x,j,t])=>{const c=R.cell(t,t==='D'?{inj}:{});n[j+y][x]=c;if(t==='D')well=c});let npv=0,dp=0,ev=[];for(const e of (function*(){yield*R.resolve(n,well);yield*R.flow(n)})()){npv+=e.npv||0;dp+=e.dp||0;ev.push(e)}const l={g:n,npv,dp,ev,inj};if(t[0]==='D'){const c=n.map(r=>r.map(k=>k&&{...k}));l.fn=l.fd=l.ft=0;for(;R.producing(c)&&l.ft<60;l.ft++)for(const e of R.flow(c)){l.fn+=e.npv||0;l.fd+=e.dp||0}}return l}
function play(mode){let g=R.empty(W,H),P=100,npv=0,n=0,d={q:[],mix:{...R.LEVELS[process.env.LEVEL||'medium'],...JSON.parse(process.env.MIX||'{}')}},mixSeal=0,firstSeal=0,cnt={F:0,S:0,D:0},first=0,fr=0,early=0,comp=0,seals=0,walls=0,ij=0,lastD=false,fl=0,brk=0,next=R.T.faultEvery[process.env.NOFAULT?0:d.mix.F],dr={1:0,2:0,3:0},big=0;
 while(n<600){const p=R.take(g,d);n++;if(p.t[0]==='D'&&lastD)throw Error('two wells in a row');lastD=p.t[0]==='D';if(d.q.some((q,i)=>i&&q.t[0]==='D'&&d.q[i-1].t[0]==='D'))throw Error('two wells shown in a row');cnt[p.t[0]==='S'||p.t[0]==='D'?p.t[0]:'F']++;if(p.t[0]==='D'){if(!first){first=n;fr=R.rows(g)}if(!R.wellReady(g))early++}if(n%R.T.fieldEvery==0)P=Math.min(100,P+R.T.fieldGain);let o=[],s=p.s;for(let r=0;r<4;r++){for(let x=0;x<W;x++){for(const inj of p.t[0]==='D'&&!process.env.NOINJ&&r===0?[false,true]:[false]){const l=land(g,s,p.t,x,inj);if(l)o.push(l)}}s=R.turn(s)}
 if(!o.length)return{why:'top',cnt,mixSeal,firstSeal,fl,brk,ij,P,first,fr,early,comp,n,npv,seals,walls,dr,big};
 let b;if(mode==='random')b=o[Math.random()*o.length|0];else{const sc=l=>{let owed=0,due=0;for(const c of l.g.flat())if(c&&c.by){owed+=c.pay;due+=c.cost}if(l.ft!==undefined){owed=l.fn/.9-l.ft*12;due=-l.fd}let roof=0;if(process.env.SEALER){const tp=[...Array(W)].map((_,x)=>{let y=0;while(y<H&&!l.g[y][x])y++;return y<H&&l.g[y][x].t==='S'?y:-9});for(let x=0;x<W;x++)if(tp[x]>0){roof+=4;if(x&&Math.abs(tp[x]-tp[x-1])<2)roof+=10}}let hs=0,mx=0,rough=0,ph=null;for(let x=0;x<W;x++){let h=0;for(let y=0;y<H;y++)if(l.g[y][x]){h=H-y;break}hs+=h*h;mx=Math.max(mx,h);if(ph!==null)rough+=Math.abs(h-ph);ph=h}let comp=0;for(let y=0;y<H;y++)for(let x=0;x<W;x++)for(const[a,b]of[[0,1],[1,0]])if(R.linked(l.g,x,y,a,b))comp++;return roof+(l.npv+owed*.9)*.25+Math.min(l.dp-due,100-P)*(P<50?4:1.5)-hs*.35-rough*2-(mx>12?200:0)+comp*2+(P+l.dp-due<=0?-1e4:0)};b=o.reduce((a,c)=>sc(c)>sc(a)?c:a)}
 if(b.inj)ij++;g=b.g;npv+=b.npv;P=Math.min(100,P+b.dp);for(const e of b.ev){if(e.k==='basement')comp++;if(e.k==='seal'&&e.fresh>=6&&e.moves.length>=4){mixSeal++;firstSeal||=n}if(e.k==='seal'&&e.fresh){seals++;walls+=e.wall}if(e.k==='drill'){dr[e.plan.lvl]++;big=Math.max(big,e.plan.gone.length)}}
 if(next&&n>=next&&R.rows(g)>=2.5){next=n+R.T.faultEvery[d.mix.F];fl++;for(const e of R.slip(g,R.newFault(g))){npv+=e.npv||0;P=Math.min(100,P+(e.dp||0));if(e.k==='slipped'&&e.broken)brk++}}
 g.forEach((r,y)=>r.forEach((c,x)=>{if(c&&c.t==='D'&&!c.id&&!c.on&&y<H-1&&R.hc(g[y+1][x]))throw Error('idle rig on open oil or gas')}));if(P<=0)return{why:'pressure',cnt,mixSeal,firstSeal,fl,brk,ij,P,first,fr,early,comp,n,npv,seals,walls,dr,big}}
 return{why:'cap',cnt,mixSeal,firstSeal,fl,brk,ij,P,first,fr,early,comp,n,npv,seals,walls,dr,big}}
for(const m of process.argv[3]?[process.argv[3]]:['random','greedy']){const r=Array.from({length:12},()=>play(m));const av=f=>(r.reduce((a,x)=>a+f(x),0)/r.length).toFixed(1);console.log(m,'pieces',av(x=>x.n),'npv',av(x=>x.npv),'seals',av(x=>x.seals),'seals that rearrange 6+ blocks',av(x=>x.mixSeal),'games with one',r.filter(x=>x.mixSeal).length+'/'+r.length,'walls',av(x=>x.walls),'L1/2/3',av(x=>x.dr[1]),av(x=>x.dr[2]),av(x=>x.dr[3]),'big',av(x=>x.big),'firstWell#',av(x=>x.first),'rows then',av(x=>x.fr),'early',av(x=>x.early),'compactions',av(x=>x.comp),'shale%',av(x=>100*x.cnt.S/x.n),'well%',av(x=>100*x.cnt.D/x.n),'injectors% of wells',av(x=>100*x.ij/Math.max(1,x.cnt.D)),'faults',av(x=>x.fl),'broke a seal',av(x=>x.brk),'endP',av(x=>x.P),['top','pressure','cap'].map(w=>w+':'+r.filter(x=>x.why===w).length).join(' '))}
