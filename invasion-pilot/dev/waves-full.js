// one or more waves in full (aliens, then the clean-up) from a ship: node waves-full.js <seed0> <runs>; P, CORE
const m=require('./sim.js');const [,,s0,n]=process.argv,o=[];const K=(process.env.SC||'1:201,1:301,2:402,2:301,3:503').split(',');let T=[0,0,0,0];
for(const k of K){const [w,ship]=k.split(':').map(Number);let d=0,g=0,l=0,t=0,dn=0,al=0,rk=0,kl=0;for(let i=0;i<+n;i++){const x=m.run(+s0+i*977+w*31+ship,500,false,{wave:w,ship,clean:true});d+=x.deaths;g+=x.gems;l+=x.glost||0;t+=x.secs;dn+=x.done?1:0;rk+=x.rocks;kl+=x.kills}
T[0]+=d/n;T[1]+=(g-l)/t*60;T[2]+=t/n;T[3]+=dn/n;o.push(`w${w} ${ship}: ${(d/n).toFixed(1)}d ${t/n|0}s got ${g/n|0} lost ${l/n|0} kills ${kl/n|0} rocks ${rk/n|0} done ${dn}/${n}`)}
console.log((process.env.TAG||'').padEnd(10),'deaths',(T[0]/K.length).toFixed(2),'net gems/min',(T[1]/K.length).toFixed(1),'secs',T[2]/K.length|0,'done',(T[3]/K.length).toFixed(2),'|',o.join(' | '));
