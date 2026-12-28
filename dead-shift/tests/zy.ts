import { room, run } from './helpers.ts'; import { GIGS } from '../sim/mind/gather.ts';
const part=+process.argv[2], of=+process.argv[3], only=process.argv[4];
for (const [i,g] of GIGS.entries()) { if (only ? g.id!==only : i%of!==part) continue;
 const r:any=room({seed:11+i,solo:true,threat:'calm'} as any); Object.defineProperty(r,'connected',{get:()=>1}); const w=r.w; const L:string[]=[], wins:string[]=[]; let inv=0, went=new Set(), ends='';
 for(const m of r.crewMinds){ for(const q of GIGS) if(q.id!==g.id) m.mind.had.add(q.id); m.mind.cool.set('quiz',1e9); const o=m.mind.utter.bind(m.mind); m.mind.utter=(t:string,ch:string,act:string,...z:any[])=>{ if(act==='gig'){ L.push(`${Math.round(w.seconds)} ${m.name.split(' ')[0]}: ${t}`);} return o(t,ch,act,...z); }; }
 for(const m of r.crewMinds) if(!g.jobs||new RegExp(g.jobs).test(m.job)) m.mind.bored=95,m.mind.lonely=95,(m.mind.nature.trait as any).sociability=90,(m.mind.nature.trait as any)[g.mood]=Math.max(62,(m.mind.nature.trait as any)[g.mood]??50);
 if (g.id==='wake') for(const m of r.crewMinds) m.mind.mem.note('dead',{who:'x',area:'hallN',src:'saw'});
 const oa=w.log.bind(w); w.log=(id:number,t:string)=>{ if(/^(won|lost|sat down|scored|threw a bull)/.test(t)) wins.push(t); oa(id,t); };
 for(let s=0;s<(only?420:360);s+=2){ run(r,40); for(const m of r.crewMinds) if(m.mind.night) { if(m.mind.night.mine) inv++; else went.add(m.name);} }
 console.log(`## ${g.id}: host ${inv*2}s went ${went.size} lines ${L.length} log ${[...new Set(wins)].slice(0,5).join('; ')}`); if(only||!inv||!went.size) console.log(L.slice(0,only?80:8).join('\n')); }
setTimeout(()=>process.exit(0),200);
