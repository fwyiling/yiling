// One small ship through waves 2-5: node early.js <ship code> <seed0> <runs>   (402 = Mercury; CORE=<invcore.js>, P=<settings>, RCS=0)
const m=require("./sim.js"),W=require("./waves.js").W,D=require("./ships.json");
const HP=W.map(w=>w.at.reduce((p,g)=>p+g[2].reduce((q,[c,l,n])=>q+n*[].concat(D.aliens[c].shield)[Math.min(l,[].concat(D.aliens[c].shield).length-1)],0),0));
const [,,ship,s0,n]=process.argv,o=[];let D0=0,K=0;for(const w of [2,3,4,5]){let d=0,k=0,t=0;for(let i=0;i<+n;i++){const x=m.run(+s0+i*977+w*31,150,false,{wave:w,ship:+ship});d+=x.deaths;k+=Math.min(1,(x.hpk||0)/HP[w-1]);t+=x.secs}D0+=d/n;K+=k/n;o.push(`w${w} ${(d/n).toFixed(1)}d ${(100*k/n).toFixed(0)}% ${t/n|0}s`)}
console.log((process.env.TAG||'').padEnd(8),'deaths/wave',(D0/4).toFixed(2),'shield shot',(25*K).toFixed(0)+'%','|',o.join(', '));
