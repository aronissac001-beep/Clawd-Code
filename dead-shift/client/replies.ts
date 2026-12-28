// What a person might want to say back to what they have just heard, so that joining in does not need a keyboard.
// It reads only lines this player was sent. The words are ordinary speech: the crew understand them typed or tapped.
export interface Heard { n?: string; x?: string; ch?: string; id?: number; at?: number }
export interface Reply { text: string; ch: string }
const first = (n: string) => n.split(' ')[0], WANT: [RegExp, string][] = [[/\bsecurity\b/, 'security off our backs'], [/\b(hole|breach)\b/, 'that hole mended'], [/\b(eat|sandwich|starving|food|meal)\b/, 'a proper meal'], [/\b(dark|lights?|power)\b/, 'the power back'], [/\b(lying|dead|moved|body)\b/, 'somebody to see to the dead']];
export function replies(lines: Heard[], me: { id: number; name: string }, area: string, now: number): Reply[] {
  const out: Reply[] = [], add = (text: string, ch: string) => { if (out.length < 5 && !out.some((r) => r.text === text)) out.push({ text, ch }); }, mine = first(me.name).toLowerCase(); let cause = '';
  for (let i = lines.length - 1; i >= 0 && i > lines.length - 60; i--) {
    const l = lines[i], age = (now - (l.at ?? -1e9)) / 1000, ch = l.ch ?? 'local'; if (age > 150) break; if (!l.x || !l.n || /^(emote|announce|system)$/.test(ch)) continue; const t = l.x.toLowerCase(), own = l.id === me.id || l.n === me.name, who = first(l.n), radio = ch === 'local' ? 'local' : 'Common';
    if (own) {
      if (/\bon strike\b/.test(t)) add('The strike is over', 'Common');
      else if (/enough is enough/.test(t)) { const w = WANT.find(([re]) => re.test(cause || lines.slice(0, i).filter((q) => q.id === me.id || q.n === me.name).map((q) => q.x).join(' ').toLowerCase()))?.[1] ?? 'the power back'; add(`Captain, we want ${w}, or we stop work`, 'Common'); add('We are on strike', 'Common'); }
      else if (/\bfed up\b/.test(t)) { cause = t; add(`Enough is enough. Everybody who is fed up, ${area}, now`, 'Common'); }
      continue;
    }
    if (age > 45) continue; const toMe = new RegExp(`\\b${mine.replace(/[^a-z]/g, '')}\\b`).test(t);
    if (toMe && /\b(did you take|have you got our|give (me|us)? ?back)\b/.test(t)) { add(`${who}, it was not me`, radio); add(`Sorry ${who}, it was me`, radio); }
    else if (toMe && /\bi borrow\b/.test(t)) { add(`Yes ${who}, take it`, radio); add(`No ${who}`, radio); }
    else if (toMe && /or we stop work/.test(t)) { add(`Alright ${who}, you will have it`, 'Common'); add(`No, ${who}. Back to work`, 'Common'); }
    else if (/\bfed up\b|\bis anybody in charge\b|\bsomebody should do something\b/.test(t)) add(`${who} is right, you know`, 'Common');
    else if (/\bon strike\b|\btools down\b/.test(t)) { add('I am with you. We are on strike', 'Common'); add('Back to work, everybody', 'Common'); }
    else if (/enough is enough/.test(t)) add(`I am with ${who} on this`, 'Common');
  }
  return out;
}
