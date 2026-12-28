import { room, run } from './helpers.ts';
import { NOTICES, notice } from '../sim/hq.ts'; import { viewOf } from '../sim/board.ts';
const seed=+process.argv[2]||5, min=+process.argv[3]||8; const r:any=room({seed,solo:true} as any); Object.defineProperty(r,'connected',{get:()=>1}); const w=r.w;
const L:string[]=[]; const said:string[]=[]; let i=0; const hap=w.happenings;
const oa=w.log.bind(w); w.log=(id:number,t:string)=>{ if(/made|built|brought|asked|thanked|complained/.test(t)) L.push(`${Math.round(w.seconds)} ${w.get(id)?.body?.name}(${w.get(id)?.body?.job}): ${t}`); oa(id,t); };
if (process.argv[4]==='hq') { run(r,200); for(const n of NOTICES) { try { if(w.round.desk.rush){w.round.desk.rush=null;w.board.rush=null} const ok=notice(w,w.round,n.id); run(r,60); if(!ok) console.log('no',n.id);} catch(e:any){console.log('ERR',n.id,e.message)} } }
let goals:Record<string,number>={}; for(let s=0;s<min*60;s+=5){ run(r,100); for(const m of r.crewMinds) {const g=m.mind.goal?.id?.replace(/:.*/,''); if(g) goals[g]=(goals[g]??0)+1;} }
console.log(L.slice(0,60).join('\n')); console.log(Object.entries(goals).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+':'+v).join(' '));
const e=w.crew()[0]; const v=viewOf(w,e); console.log(JSON.stringify(v.aims,null,0).slice(0,1600), v.own, v.ties.length, v.asks.map((q:any)=>`${q.from}<-${q.to} ${q.name} ${q.taken}/${q.done}`));
