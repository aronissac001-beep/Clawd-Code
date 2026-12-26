// Developer view: what each of the crew senses, believes and plans. Only `npm run dev` loads it, and only for solo shifts.
export function mindView(send: (d: string) => void): (d: string) => void {
  const box = document.createElement('div'), tab = document.createElement('button'), head = document.createElement('select'), body = document.createElement('pre'); let open = false, id = 0;
  box.style.cssText = 'position:fixed;right:0;top:20%;z-index:99;max-width:min(92vw,420px);font:11px/1.35 monospace;color:#cfe;text-align:right'; body.style.cssText = 'display:none;margin:0;max-height:60vh;overflow:auto;background:#0b1118ee;padding:8px;white-space:pre-wrap;text-align:left;pointer-events:auto;touch-action:pan-y'; head.style.display = 'none';
  tab.textContent = 'Minds'; tab.onclick = () => { open = !open; body.style.display = head.style.display = open ? 'block' : 'none'; if (open) send(`minds:${id}`); }; head.onchange = () => { id = +head.value; send(`minds:${id}`); };
  box.append(tab, head, body); document.body.append(box); setInterval(() => { if (open) send(`minds:${id}`); }, 1000);
  const row = (o: object) => Object.entries(o).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(', ') || 'none' : v}`).join(' · ');
  return (d) => {
    const m = JSON.parse(d); if (head.options.length !== m.list.length) { head.replaceChildren(...m.list.map(([i, n, j]: [number, string, string]) => new Option(`${n}, ${j}`, String(i)))); if (!id && m.list[0]) { id = m.list[0][0]; send(`minds:${id}`); } head.value = String(id); }
    const r = m.one; if (!r) return;
    body.textContent = [`${r.name}, ${r.job}: ${r.attitude}; wants ${r.want}; fears ${r.fear}; talks ${r.style}`, row(r.traits), `quirks: ${r.quirks.join('; ') || 'none'}`, `mood: ${row(r.mood)}`, '', `SENSES ${row(r.senses)}`, '', `DOING ${r.goal || 'deciding'}${r.blocked ? ` (${r.blocked})` : ''}`, `plan: ${r.plan.join(' > ')} · ${r.route} steps to walk`,
      r.last ? `why: ${r.last.why} [${r.last.cites.map((c: { k: string; src: string }) => `${c.src} ${c.k}`).join(', ')}]` : '', '', 'SCORES', ...r.scores.map(([n, s]: [string, number]) => `${String(s).padStart(4)}  ${n}`), '', 'BELIEVES ABOUT PEOPLE', ...r.people.map((p: object) => row(p)), '', 'REMEMBERS', ...r.facts.map((f: object) => row(f))].join('\n');
  };
}
