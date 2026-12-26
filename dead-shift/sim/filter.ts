// Masks slurs in player text. Ordinary swearing is left alone: it is that kind of station.
import { RegExpMatcher, TextCensor, asteriskCensorStrategy, englishDataset, englishRecommendedTransformers, DataSet } from 'obscenity';

const MILD = new Set(['arse', 'ass', 'asshole', 'bastard', 'bitch', 'boob', 'cock', 'crap', 'damn', 'dick', 'fuck', 'piss', 'prick', 'shit', 'tit', 'turd', 'twat', 'wank', 'bollocks', 'bullshit', 'hell', 'penis', 'dickhead', 'motherfucker', 'cunt', 'fag end']);
const set = new DataSet<{ originalWord: string }>().addAll(englishDataset).removePhrasesIf((p) => MILD.has(p.metadata?.originalWord ?? ''));
const matcher = new RegExpMatcher({ ...set.build(), ...englishRecommendedTransformers });
const censor = new TextCensor().setStrategy(asteriskCensorStrategy());

export const mask = (s: string) => { const m = matcher.getAllMatches(s, true); return m.length ? censor.applyTo(s, m) : s; };
export const rude = (s: string) => matcher.hasMatch(s);
