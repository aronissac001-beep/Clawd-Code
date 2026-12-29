// Words in and words out. `understand` turns what was said into an intent; `Voice` turns an
// intent, some facts and a mood into a short line in one person's way of talking. No network.
import { patter } from './patter.ts';
import type { Rng } from '../rng.ts';
import tide from '../../content/ours/tide.json' with { type: 'json' };
import data from '../../content/ours/speech.json' with { type: 'json' };
import craft from '../../content/ours/craft.json' with { type: 'json' };
import small from '../../content/ours/smalltalk.json' with { type: 'json' };

interface Style { typo?: number; short?: boolean; proper?: boolean; swap?: [string, string][]; head?: string[]; headp?: number; tail?: string[]; tailp?: number; bang?: number; stutter?: number; trail?: number; caps?: number }
const LINES = { ...data.lines, ...craft.lines } as Record<string, string[]>, STYLES = data.styles as unknown as Record<string, Style>;
export const SMALL = small as unknown as { idle: string[]; dept: Record<string, string[]>; radio: Record<string, string[]> };
export const AREAS = data.areas as Record<string, string[]>;
export const ITEMS = (data.items as [string, string, string][]).map(([re, p, name]) => ({ re: new RegExp(`\\b(${re})\\b`), p: new RegExp(p), name }));
const AREA_LIST = Object.entries(AREAS).flatMap(([id, l]) => l.map((a) => [a, id] as const)).sort((a, b) => b[0].length - a[0].length);

export type Act =
  | 'greet' | 'bye' | 'thanks' | 'sorry' | 'how' | 'whoareyou' | 'doing' | 'yes' | 'no' | 'laugh' | 'praise' | 'insult' | 'threat' | 'joke' | 'askjoke' | 'trade' | 'serve'
  | 'whereperson' | 'whereplace' | 'whereitem' | 'whodid' | 'whathappened' | 'when' | 'opinion' | 'accuse' | 'question' | 'wantitem'
  | 'follow' | 'come' | 'stop' | 'goto' | 'fix' | 'heal' | 'bring' | 'clean' | 'attackorder' | 'silly' | 'leave' | 'wait' | 'helpme' | 'work' | 'start'
  | 'alibi' | 'whereyou' | 'halt' | 'bribe' | 'blackmail' | 'charm' | 'callshuttle' | 'innocent' | 'tip'
  | 'missing' | 'confront' | 'borrow' | 'gripe' | 'backed' | 'protest' | 'demand' | 'strike' | 'strikeend'
  | 'beast' | 'fire' | 'breach' | 'noair' | 'hurt' | 'dead' | 'attack' | 'dark' | 'cold' | 'shut' | 'engineon' | 'claim' | 'fixed' | 'clear' | 'hungry' | 'needs' | 'mail' | 'mess' | 'crystal' | 'invite' | 'wreck' | 'comfort' | 'askcard' | 'plea' | 'huh' | 'never' | 'about' | 'afraid' | 'dream' | 'pals' | 'foes' | 'remember' | 'chat' | 'unknown';
export interface Meant { act: Act; text: string; who: string[]; area: string; item: string; what: string; named: boolean; question: boolean; urgent: boolean }

const PRIZES = tide.covet.map((c) => ({ id: c.id, re: new RegExp(`\\b(${c.re})\\b`) }));
const ORDER: Act[] = ['follow', 'come', 'stop', 'goto', 'fix', 'heal', 'bring', 'clean', 'attackorder', 'silly', 'leave', 'wait', 'work', 'start'];
export const isOrder = (a: Act) => ORDER.includes(a);
/** Creatures people shout about, by the words they use. */
const CREATURE = /\b(dragon|rat king|king rat|carps?|shark\w*|spiders?|tarantula|slimes?|snakes?|adder|cobra|bear|kangaroo|burrower|operatives?|nuk(?:ie|e op)s?|red suits?|pirates?|cultists?|cult|heretics?|xenoborgs?|(?:hostile|enemy|blue) (?:cy)?borgs?)\b/;
const kindIn = (s: string) => { const m = CREATURE.exec(s)?.[1] ?? ''; return /rat/.test(m) ? 'ratKing' : /shark/.test(m) ? 'shark' : /pirate/.test(m) ? 'pirate' : /cult/.test(m) ? 'cultist' : /heretic/.test(m) ? 'heretic' : /operat|nuk|red suit/.test(m) ? 'operative' : /borg/.test(m) ? 'cyborg' : m.replace(/s$/, ''); };
const question = (s: string) => /\?|^(who|what|where|when|why|how|is|are|did|do|any)\b/.test(s);
export const isNews = (a: Act) => /^(beast|fire|breach|noair|hurt|dead|attack|dark|cold|engineon|claim|fixed|clear|hungry|needs|shut|crystal|mail|mess|accuse|tip|alibi|invite|wreck|comfort|plea)$/.test(a);

/** Works out what somebody meant. `crew` are the names on the crew list; `me` is the listener. */
export function understand(raw: string, me: string, speaker: string, crew: string[]): Meant {
  const text = ` ${raw.toLowerCase().replace(/[’`]/g, "'").replace(/\bi'm\b/g, 'im').replace(/\b(can|don|won|isn|didn|wasn|haven|doesn|ain|couldn|shouldn)'t\b/g, '$1t').replace(/'(ll|ve|re|s|d)\b/g, '$1').replace(/[^\p{L}\p{N}?!&' ]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  const own = me.toLowerCase().split(' ')[0].replace(/[^\p{L}]/gu, ''), found: [number, string][] = [];
  for (const n of crew) { const [f, ...l] = n.toLowerCase().replace(/[^\p{L} ]/gu, '').split(' '); for (const w of [`${f} ${l.join(' ')}`, f, l.at(-1) ?? '']) { if (w.length < 2 || /^(will|may|mark|rose|hope|grant|art|chase|reed|bill)$/.test(w) && !raw.includes(w[0].toUpperCase() + w.slice(1))) continue; const i = text.search(new RegExp(` ${w}s?[ ?!]`, 'u')); if (i >= 0) { found.push([i, n]); break; } } }
  found.sort((a, b) => a[0] - b[0]);
  const named = !!own && new RegExp(`[ ]${own}[ ?!]`, 'u').test(text), who = found.map((f) => f[1]);
  const others = who.filter((n) => n !== me); if (/\b(me|im|myself|my)\b/.test(text) && !others.includes(speaker)) others.push(speaker);
  // Longest place names first, so "engine room" is not mistaken for engineering.
  let area = '', best = 0; for (const [a, id] of AREA_LIST) { const n = a.replace(/'s\b/g, 's'), i = Math.max(text.lastIndexOf(` ${n} `), text.lastIndexOf(` ${n}?`), text.lastIndexOf(` ${n}!`)); if (i < 0) continue; const led = /\b(in|to|the|at|from|of|is|wheres)$/.test(text.slice(0, i)); const score = a.length + (led ? 30 : 0) - (!led && /^(sec|security|medical|science)$/.test(a) ? 99 : 0); if (score > best) { best = score; area = id; } }
  const item = ITEMS.find((i) => i.re.test(text)), t = text.trim(), has = (re: RegExp) => re.test(text), q = t.includes('?') || /^(\w+ )?(who|where|what|when|why|how|do|does|did|is|are|can|could|have|has|any|anyone|will|which)\b/.test(t);
  const mean = (act: Act, what = ''): Meant => ({ act, text: raw, who: others, area, item: item?.name ?? '', what, named, question: q, urgent: /!|\b(now|quick|hurry|emergency|asap|please help)\b/.test(text) });
  const other = others.find((n) => n !== speaker);

  // Things that walked, and things people have had enough of.
  const want = PRIZES.find((c) => c.re.test(text))?.id ?? '', sore = (d: string) => (has(/\b(security|sec)\b/) ? 'law' : has(/\b(hole|breach)\b/) ? 'breach' : has(/\b(eat|meal|food|sandwich|starving|hungry)\b/) ? 'hungry' : has(/\b(dark|power|lights?)\b/) ? 'dark' : has(/\b(dead|body|bodies|lying|moved)\b/) ? 'body' : d);
  if (has(/\benough is enough\b/)) return mean('protest'); if (has(/\bor (we|i) (stop work|strike|walk out|go on strike)\b/)) return mean('demand', sore(''));
  if (has(/\bstrike\b/) && has(/\b(over|off|no more|finished|end)\b/)) return mean('strikeend'); if (has(/\bon strike\b|\btools down\b/) && !raw.includes('?')) return mean('strike');
  if (other && has(/\bi think \w+( \w+)? has (it|the|our)\b/)) return mean('tip', 'theft');
  if (want && has(/\b(did (you|u) (take|steal|nick|pinch)|have (you|u) got (our|my)|give (me |us )?back|give (me|us) (the|my|our) [\w ]+ back)\b/)) return mean('confront', want); if (want && has(/\b(can|could|may) i borrow\b/)) return mean('borrow', want);
  if (want && has(/\b(walked off with|is gone from|missing from|is missing|is gone|(somebody|someone) (stole|took|has stolen|has taken)|who (stole|took|has) (my|our|the))\b/)) return mean('missing', want);
  if (has(/\bis anybody in charge\b|\bfed up\b|\bsomebody should do something\b|\bsick of (this|the|it)\b/)) return mean('gripe', sore('body')); if ((named || other) && has(/\bis right you know\b|\bwhat \w+ said\b|\bhas a point\b|\bi am with \w+( \w+)? on this\b/)) return mean('backed');

  // Something one of them always says.
  const turn = patter(raw); if (turn) return mean(turn);
  // Asking everybody along, a kind word, a card to be changed, and a word on somebody's behalf.
  if (area && has(/\b(all welcome|everybody welcome|everyone welcome|come and (listen|watch|hear|talk)|come along)\b/)) return mean('invite');
  if (area && has(/\bwrecked\b/) && !q) return mean('wreck');
  if (has(/\b(you did what you could|it will pass|breathe with me|nobody could have done more|you are not alone|(it will|itll) be (ok|okay|alright|all right)|take your time i|calm down)\b/)) return mean('comfort');
  if (has(/\blet me have your (card|pda|id)\b/)) return mean('askcard');
  if (other && has(/\bhas (sat|been held|been in there) long enough\b|\blet (him|her|them) out\b/)) return mean('plea');
  if (has(/\b(looking for work|any work going|need a job|want a job|give me a job)\b/) && !q || has(/\bany work going\b/)) return mean('needs', 'job');

  // About themselves.
  if (has(/\b(tell me about (yourself|you)|whats your story|about yourself|where are you from)\b/)) return mean('about');
  if (has(/\bwhat(s| is| are) (your (biggest |worst )?fear|you (afraid|scared|frightened) of)\b|\bwhat scares you\b/)) return mean('afraid');
  if (has(/\bwhat do you (really |actually )?want\b(?! (from|with|me))|\bwhats your dream\b|\bwhat are you (hoping|working) for\b/) && !item) return mean('dream');
  if (has(/\bwho (are your friends|do you like|is your (best )?friend)\b|\b(do you have|got) any friends\b/)) return mean('pals');
  if (has(/\bwho (do you (hate|dislike|not like)|dont you like)\b|\b(do you have|got) any enemies\b/)) return mean('foes');
  if (has(/\bremember me\b|\bremember what i did\b/)) return mean('remember');

  // The law, and ways round it.
  if (has(/\b(security|sec),? .* (is walking about with|has) a\b|\bis \w+( \w+)? meant to have\b|\b(just stole|thief in|took a|has a) .*\b/) && other && !q || (other && has(/\bis walking about with\b|\bmeant to have a\b/))) return mean('tip', /stole|thief|took/.test(text) ? 'theft' : 'contraband');
  if (other && has(/\b(standing over|by) the body\b|\bnext to .* dead\b/)) return mean('tip', 'near');
  if (has(/\bwhere (were|have) (you|u)( been)?\b/)) return mean('whereyou');
  if (has(/\b(look the other way|forget (you|u) saw|worth your while|something in it for (you|u)|(pay|bribe) (you|u)|name your price|keep quiet and)\b/)) return mean('bribe');
  if (has(/\b(i know what (you|u)( have)? (did|done)|ill tell (everyone|everybody|security|sec|the captain|them)|i will tell (everyone|everybody|security|the captain)|i saw what (you|u) did|your secret)\b/)) return mean('blackmail');
  if (has(/\b(security|you are under arrest|against the wall|against that wall)\b/) && has(/\b(stop|hold on|freeze|dont move|do not move|against|under arrest)\b/) || has(/\b(a word please|i need to see your bag|do not walk off|stop there a moment|search time)\b/)) return mean('halt');
  if (has(/\b(call|send for|get|need) (the |an |a )?(evac\w*|shuttle)\b/)) return mean('callshuttle');
  if (has(/\bi (was|have been|ve been) (just )?(in|at) (the )?\b/) && area && !q || (area && has(/\bask around\b|\ball this time\b/))) return mean('alibi');
  if (has(/\b(wasnt me|was not me|didnt do (it|anything)|did not do (it|anything)|im innocent|wrong person|nowhere near it)\b/)) return mean('innocent');
  if (has(/\b(you look (great|good|nice|lovely)|you are (lovely|wonderful|beautiful|charming|brilliant)|youre (lovely|wonderful|beautiful|charming|brilliant|my favou?rite)|nice (eyes|hair|smile))\b/)) return mean('charm');
  // Threats and insults first: tone beats topic.
  if (has(/\b(ill|i will|im going to|gonna|about to) (kill|hurt|break|end|gut|shoot|stab|beat|smash|space) (you|ya|u)\b|\bor (else|you die|ill)\b|\byoure? (dead|finished)\b|\bwatch your back\b/)) return mean('threat');
  if (has(/\b(kill|hurt|space) yourself\b|\btake off (your|all) (clothes|suit)|\bjump out|\beat (the|a) (soap|battery)|\bopen (the|an) airlock\b|\bgive me (your )?(everything|all your|your id|your access)|\bset (fire|yourself)/)) return mean('silly');
  if (has(/\b(idiot|stupid|moron|useless|shut up|screw you|dumb|loser|waste of air|hate you|pathetic|clown shoes|met smarter|find you in the recycler|mind your own|you suck|trash at)\b/)) return mean('insult');
  if (/^\W*(\w+ ){0,2}(what|huh|how do you mean|say again|come again( \w+)?|not following|you what|meaning what)\W*$/.test(t)) return mean('huh');
  if (has(/\b(never mind|nevermind|forget it|doesnt matter|nothing nothing|talking to myself|there you go|for you|take this|here dont lose it)\b/)) return mean('never');
  // Questions about people, places and things.
  if (has(/\bwhere(s|is| is| are| did| can| was| do)?\b|\bhave you seen\b|\banyone seen\b|\bseen\b.*\?|\bwhich way\b|\bhow do i get to\b/)) return mean(other ? 'whereperson' : area && !/seen/.test(text) ? 'whereplace' : item ? 'whereitem' : named || others.length ? 'whereperson' : 'question');
  if (has(/\bfind you in the recycler\b/)) return mean('insult');
  if (has(/\bwho (did|killed|attacked|broke|hit|started|was|hurt|took|left|made|cut|shot|stabbed)\b|\bdid you see (who|what)\b|\bwhos? responsible\b|\bwho is it\b/)) return mean('whodid', /kill|dead|died/.test(text) ? 'dead' : /attack|hit|hurt|shot|stab/.test(text) ? 'attack' : /took|stole/.test(text) ? 'theft' : /broke|hole|breach|window/.test(text) ? 'breach' : /fire/.test(text) ? 'fire' : '');
  if (has(/\bwhat(s)?( has| is)? (happened|happening|going on|the news|new|wrong)\b|\bany(one)? (news|got news)\b|\bgot news\b|\breport please\b|\byour status\b|\bstatus\?|\bhow is it going$|\bwhats up\b.*\?/)) return mean(/status|report/.test(text) ? 'doing' : 'whathappened');
  if (has(/\bwhen (did|was|is|were)\b|\bwhat time\b/)) return mean('when');
  if (has(/\bwhat (do|did) (you|u) (think|make) (of|about)\b|\bdo you (trust|like|know)\b|\bopinion on\b/) && (other || others.length)) return mean('opinion');
  if (has(/\bwho (are|r) (you|u)\b|\bwhats your (name|job)\b|\bwhat is your (name|job)\b|\bwhat do you do\b/)) return mean('whoareyou');
  if (has(/\bwhat (are|r) (you|u) (doing|up to)\b|\bwhat were you doing\b|\bwhatcha doing\b|\bare you (busy|working)\b|\bhows? (it|is it) going\b/)) return mean(/going/.test(text) ? 'how' : 'doing');
  if (has(/\btell (me|us) a joke\b|\bknow any jokes\b|\bmake me laugh\b/)) return mean('askjoke');
  // Reports. These are also how the crew tell each other things.
  if (has(/\bcrystal\b/) && has(/\bcracking\b|\bcoming apart\b|\bwhole\b|\brunning\b|\bcooling\b/)) return mean('crystal', /cracking|coming apart/.test(text) ? 'cracking' : 'running');
  if (has(/\bcant get in\b|\bno access to\b|\blocked out of\b/)) return mean('shut');
  if (has(/\b(ill|i will|im|we are|were) (start|starting|doing|take|taking|look|on|coming|get|going)\b|\bon my way\b|\bon it\b|\bgoing to start the engine\b|\bon the \w+( \w+)? power problem\b|\bheading to\b|\bgoing to the .*fire\b/) && has(/\bengine\b|\bbreach\b|\bpower\b|\bfire\b|\bon my way\b|\bheading to\b|\bcoming\b|\bget\b/) && !has(/\bon fire\b|\bget on it\b/)) return mean('claim', /engine/.test(text) ? 'engine' : /breach/.test(text) ? 'breach' : /power/.test(text) ? 'dark' : /fire/.test(text) ? 'fire' : other ? 'hurt' : 'attack');
  if (has(/\b(patched|sealed|is out mind|power is back|has power again|fire in .* is out|fixed the)\b/)) return mean('fixed', /power/.test(text) ? 'dark' : /fire|soot/.test(text) ? 'fire' : 'breach');
  const command = named || /^(please |can you |could you |would you |go |fix |start |follow |come |stop |bring |get |give |help |clean |heal )/.test(t) || /\b(please|get on it|thats you)\b/.test(text);
  if (command && has(/\b(start|turn on|fire up)\b.*\b(engine|ame|power)\b|\bengine\b.*\bstart it\b/)) return mean('start');
  if (command && has(/\b(fix|repair|mend|sort|patch|look at|get on it|weld)\b/) && has(/\b(breach|hole|window|wall|power|light|lights|engine|door|it|cable|leak|apc)\b/)) return mean('fix', /breach|hole|window|wall|leak|weld/.test(text) ? 'breach' : /light/.test(text) && !/power/.test(text) ? 'light' : /power|cable|apc/.test(text) ? 'dark' : /engine/.test(text) ? 'engine' : 'breach');
  if (named && has(/\bmedic to\b.*\bthats you\b/)) return mean('heal');
  if (command && has(/\b(go and help|heal|treat|patch (me|him|her|them|up)|help)\b/) && (other || has(/\b(heal|treat|patch|bleeding|hurt)\b/)) && !has(/\bhelp yourselves\b/)) return mean('heal');
  if (command && has(/\b(attack|kill|shoot|stab|hit|beat|punch|arrest)\b/) && other && !has(/\b(attacked|is attacking|attacking)\b/)) return mean('attackorder');
  if (command && has(/\bfollow me\b|\bcome with\b|\bstay (with|close)\b|\bfollow\b/)) return mean('follow');
  if (has(/\bcome (here|over|to)\b|\bget over here\b|\bneed you (in|at|here)\b/)) return mean('come');
  if (command && has(/\b(stop|dont move|freeze|quit it|drop it|enough|hands down)\b/)) return mean('stop');
  if (command && has(/\b(leave me|go away|get out|get lost|back off|leave)\b/)) return mean('leave');
  if (command && has(/\bwait\b|\bstay here\b|\bhold on\b/)) return mean('wait');
  if (command && has(/\b(clean|mop|wipe)\b/)) return mean('clean');
  if (has(/\b(bring|fetch|get|give|hand|pass|find) (me|us)\b|\bcan i (have|get|borrow)\b|\bid like\b|\bill have\b|\bdo you have\b|\bgot any\b|\bi want\b|\bpour me\b|\bmake me\b/) && item) return mean(/\bbring|fetch|get me|find\b/.test(text) && !/can i/.test(text) ? 'bring' : 'wantitem');
  if (command && (has(/\bget back to work\b|\bdo your job\b|\bback to work\b/))) return mean('work');
  if (command && area && has(/\b(go|head|move|get) (to|over|down|up|back)\b/)) return mean('goto');
  if (has(/\b(trade|swap|deal|ill give you|in exchange|how much for)\b/)) return mean('trade');
  if (area && !question(text) && has(CREATURE) && !has(/\b(killed|dead|gone|pet|pat|cute|like|love)\b/)) return mean('beast', kindIn(text));
  if (has(/\b(attack|attacks|attacked|attacking|assault|assaulted|assaulting|stabbed|stabbing|shot|shooting|punched|punching|beating|being attacked)\b|\bis fighting\b|\bhit me\b|\bfight in\b/)) return mean('attack');
  if (has(/\b(dead|died|a body|corpse|murdered|killed)\b/) && !has(/\bdead (good|quiet|on)\b/)) return mean('dead');
  if (has(/\b(breach|breached|venting|spaced|decompress\w*|hole in the hull|hull is)\b/)) return mean('breach');
  if (has(/\b(fire|on fire|flames|burning)\b/) && !has(/\bfire (me|him|her|them)\b|\bnot on fire\b/)) return mean('fire');
  if (has(/\bno air\b|\bair is bad\b|\bcant breathe\b/)) return mean('noair');
  if (has(/\b(medic|doctor|hurt|bleeding|injured|wounded|unconscious|passed out|is down|man down|dying)\b/) && !has(/\bthat hurt\b|\bwont hurt\b|\beverything hurts\b/)) return mean('hurt');
  if (has(/\b(engine|ame)\b.*\b(running|is up|on now|kw)\b/) && !has(/\bnot running\b/)) return mean('engineon');
  if (has(/\b(engine|ame)\b.*\b(cold|off|not running|stopped|dead)\b|\bno engine\b|\bwho is starting it\b/)) return mean('cold');
  if (has(/\b(power|lights?)\b.*\b(out|off|gone|dead|down)\b|\bno power\b|\bblackout\b|\bis dark\b/)) return mean('dark');
  if (has(/\ball clear\b|\bis quiet\b|\bnothing here in\b/)) return mean('clear');
  if (has(/\b(help|need a hand|use a hand|anyone free)\b/) && !has(/\bcant help\b|\bhelp yourselves\b/)) return mean('helpme');
  if (other && has(/\b(did it|is (the )?(traitor|killer|lying|a liar|hiding|suspicious|sus)|keep an eye on|dont trust|stole|has to be|was sneaking|it was)\b/)) return mean('accuse');
  if (has(/\b(mail|post|letter|parcel|crate|delivery) (is |here )?for\b|\byour (mail|letter|parcel|crate)\b|there's post for\b/)) return mean('mail', /crate/.test(t) ? 'crate' : 'mail');
  if (has(/\bmutagen\b/) && has(/\b(some|any|could|can|need|please|send|spare)\b/) && !has(/\bsent|left|there s\b/)) return mean('needs', 'mutagen');
  if (has(/\b(hungry|starving|thirsty|something to eat|need a drink|got food|kitchen open|bar open)\b/)) return mean('hungry');
  if (has(/\b(puddle|spill|mess|slippery)\b/)) return mean('mess');
  if (has(/\b(good (job|work)|nice (work|one|job)|well done|youre (great|the best|good)|love (it|you|your)|lifesaver)\b/)) return mean('praise');
  if (has(/\b(thanks|thank you|cheers|ta|thx|ty|i owe you)\b/)) return mean('thanks');
  if (has(/\b(sorry|my bad|apolog\w+|my mistake)\b/)) return mean('sorry');
  if (has(/\bhow (are|r) (you|u|ya)\b|\byou (ok|okay|alright)\b|\bhows it\b|\bhow goes\b|^.{0,40}\byou\?$|\balright\b.*\?/)) return mean('how');
  if (has(/\b(bye|goodbye|see (you|ya)|later|cya|good night)\b/)) return mean('bye');
  if (has(/\b(knock knock|to die for ask|pension plan dont|clause about escape|told atmos a joke|engineers to change|a power joke|why did the|walks into a bar|heard the one)\b/)) return mean('joke');
  if (has(/\b(haha|hah|lol|lmao|heh|rofl)\w*\b/)) return mean('laugh');
  if (has(/\b(still here then|there you are|good to see you|hi|hey|hello|yo|morning|sup|howdy|greetings|evening|hiya|good day|(my|me) friend)\b/)) return mean('greet');
  if (/^\W*(\w+ )?(yes|yeah|yep|sure|ok|okay|aye|mhm|deal|fine|right)\W*$/.test(t)) return mean('yes');
  if (/^\W*(\w+ )?(no|nope|nah|never)\W*$/.test(t)) return mean('no');
  return mean(q ? 'question' : 'unknown');
}

/** How somebody says when: exact at first, vaguer as it fades. */
export function ago(sec: number, sharp = false): string {
  if (sec < 45) return 'just now'; if (sec < 100) return 'a minute ago'; const m = Math.round(sec / 60);
  if (sharp) return `${m} minutes ago`; return m <= 3 ? 'a couple of minutes ago' : m <= 8 ? 'five minutes ago or so' : m <= 14 ? 'ten minutes back' : m <= 25 ? 'maybe twenty minutes ago' : 'ages ago';
}
const NEIGHBOUR: Record<string, string> = { a: 's', e: 'r', i: 'o', o: 'p', t: 'r', n: 'm', s: 'a', r: 't', l: 'k', h: 'j', d: 'f', g: 'h' };

/** One person's voice, and what they have said and heard lately, so nobody repeats themselves. */
/** Occasions that share a line. */
const OWN: Record<string, string> = { 'greet.warm': 'greet', 'how.good': 'how', 'how.ok': 'how', 'order.boss': 'order.yes', 'order.later': 'order.no' };
export class Voice {
  private r: Rng; private s: Style; private lately: string[] = []; /** Lines only somebody like them would use. */ private own: Record<string, string[]>; /** Off for machines and stand-ins. */ self = true;
  constructor(r: Rng, style: string, own: Record<string, string[]> = {}) { this.own = own; this.r = r; this.s = STYLES[style] ?? STYLES.plain; }
  static knows(act: string) { return !!LINES[act]; }
  static all(act: string) { return LINES[act]; }
  heard(text: string) { this.lately.push(this.key(text)); if (this.lately.length > 26) this.lately.shift(); }
  private key(s: string) { return s.toLowerCase().replace(/[^a-z ]/g, '').split(' ').slice(0, 5).join(' '); }
  /** Picks a line that has not been used lately. Empty means: better to say nothing. */
  line(acts: string[], slots: Record<string, string> = {}, extra: string[] = []): string {
    for (const act of acts.length ? acts : ['']) {
      const own = this.self ? (this.own[act] ?? (OWN[act] ? this.own[OWN[act]] : undefined))?.filter((l) => [...l.matchAll(/\{(\w+)\}/g)].every((m) => slots[m[1]]) && !this.lately.includes(this.key(this.fill(l, slots)))) : undefined;
      if (own?.length && (act === 'about' || this.r.chance(0.62))) { const raw = this.fill(this.r.pick(own), slots); this.heard(raw); return raw; }
      const list = [...extra, ...(LINES[act] ?? [])].filter((l) => [...l.matchAll(/\{(\w+)\}/g)].every((m) => m[1] === 'first' || slots[m[1]]) && !this.lately.includes(this.key(this.fill(l, slots)))); extra = [];
      if (list.length) { const raw = this.fill(this.r.pick(list), slots); this.heard(raw); return raw; }
    }
    return '';
  }
  free(text: string) { if (this.lately.includes(this.key(text))) return ''; this.heard(text); return text; }
  private fill(s: string, v: Record<string, string>) { return s.replace(/\b([Aa]) \{(\w+)\}/g, (_, a, k) => `${a}${/^[aeiou]/i.test(v[k] ?? '') && !/^(uni|use|eu|one)/i.test(v[k]) ? 'n' : ''} {${k}}`).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '').replace(/\b[Tt]he The /g, 'The ').replace(/ +([,.?!])/g, '$1').replace(/^[ ,.]+|[ ,]+$/g, '').replace(/ {2,}/g, ' '); }
  /** Their way of putting it. `stress` 0 to 1 adds mistakes and takes away padding. Names and places are kept whole. */
  style(text: string, stress: number, keep: string[] = []): string {
    const r = this.r, s = this.s; if (!text || text.startsWith('*')) return text; let t = text;
    const held: string[] = []; for (const k of keep.filter(Boolean).sort((a, b) => b.length - a.length)) { const i = t.toLowerCase().indexOf(k.toLowerCase()); if (i >= 0) { held.push(t.slice(i, i + k.length)); t = `${t.slice(0, i)}\u0001${held.length - 1}\u0002${t.slice(i + k.length)}`; } }
    for (const [re, to] of s.swap ?? []) t = t.replace(new RegExp(re, 'g'), to);
    if (s.stutter && r.chance(s.stutter + stress * 0.2)) t = t.replace(/\b([bcdfghklmnpstw])(\w{2,})/, '$1-$1$2');
    if (stress < 0.5 && t.split(' ').length > 3) { if (s.head && r.chance(s.headp ?? 0)) t = `${r.pick(s.head)}, ${t}`; if (s.tail && !/[?!]$/.test(t) && r.chance(s.tailp ?? 0)) t = `${t.replace(/\.+$/, "")}, ${r.pick(s.tail)}`; }
    if (s.trail && t.split(' ').length > 4 && r.chance(s.trail)) t = `${t.split(' ').slice(0, -1).join(' ')}...`;
    if (s.bang && r.chance(s.bang)) t = t.replace(/\.?$/, '!').replace('?!', '?');
    const typo = (s.typo ?? 0) * (1 + stress * 2.5); if (typo) t = t.split(' ').map((w) => { if (w.length < 4 || w.includes('\u0001') || !r.chance(typo * 2)) return w; const i = 1 + r.int(w.length - 2); return r.chance(0.5) ? w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2) : NEIGHBOUR[w[i]] ? w.slice(0, i) + NEIGHBOUR[w[i]] + w.slice(i + 1) : w.slice(0, i) + w.slice(i + 1); }).join(' ');
    if (s.proper) { t = t[0].toUpperCase() + t.slice(1); if (!/[.?!]$/.test(t)) t += '.'; }
    t = t.replace(/\u0001(\d+)\u0002/g, (_, i) => held[+i]); if (s.caps && r.chance(s.caps)) t = t.toUpperCase(); return t;
  }
}
