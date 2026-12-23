
// node tune.js <seconds>: searches InvCore.TU against sim.js, a line a round into /tmp/inv-tune.log; copy the values you keep into TU
const cp=require('child_process'),fs=require('fs');
const {run,C}=require('./sim.js');
if(process.send){process.on('message',m=>{Object.assign(C.TU,m.p);let s=0,d=0,w=0,g=0;for(const k of m.seeds){const r=run(k,420,false);s+=r.score;d+=r.deaths;w+=r.wave;g+=r.gems}const n=m.seeds.length;process.send({s:s/n,d:d/n,w:w/n,g:g/n})});return}
const base={...C.TU};delete base.early;delete base.sure;const keys=Object.keys(base);let mean={...base},sig=.35;const W=[];for(let i=0;i<4;i++)W.push(cp.fork(__filename));
const ev=(w,p,seeds)=>new Promise(r=>{w.once('message',r);w.send({p,seeds})});const G=()=>Math.sqrt(-2*Math.log(Math.random()))*Math.cos(6.2832*Math.random());
(async()=>{const t0=Date.now(),L=+process.argv[2]*1000;let gen=0;while(Date.now()-t0<L){gen++;const seeds=[1,2,3].map(i=>gen*1000+i*77);const pop=[{...mean}];while(pop.length<14){const p={};for(const k of keys)p[k]=mean[k]*Math.exp(sig*G());p.back=Math.min(.95,p.back);p.esc=Math.min(p.back,p.esc);pop.push(p)}
const res=[];const q=pop.slice();await Promise.all(W.map(async w=>{while(q.length){const p=q.shift();const r=await ev(w,p,seeds);res.push({p,...r})}}));
const b0=res.find(r=>r.p.nose===mean.nose);res.sort((a,b)=>b.s-a.s);const el=res.slice(0,4);for(const k of keys)mean[k]=Math.exp(el.reduce((a,e)=>a+Math.log(e.p[k]),0)/4);sig=Math.max(.12,sig*.95);
fs.appendFileSync('/tmp/inv-tune.log',`gen ${gen} mean ${b0.s.toFixed(1)} (d ${b0.d} w ${b0.w} g ${b0.g|0}) best ${res[0].s.toFixed(1)} (d ${res[0].d} w ${res[0].w}) ${JSON.stringify(Object.fromEntries(keys.map(k=>[k,+mean[k].toPrecision(3)])))}\n`)}W.forEach(w=>w.kill());process.exit()})();
