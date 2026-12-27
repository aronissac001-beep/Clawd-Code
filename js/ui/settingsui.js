// Settings and Storage (owner I; W1.4, EMBERCROWN-WORLD.md 8.7, 11 item 12; A request W1.4a: the Storage UI moves
// out of js/main.js). Every setting of A's save/settings.js, grouped Display, Play, Sound, Storage, Accessibility,
// with a jump strip that scrolls to each group. Yes/no settings are pixel-art switches (a 44 x 28 pt switch inside a
// 44 pt row; the whole row is the target, one tap toggles). Values live in A's settings (readSettings /
// writeSettings, applied to <html> as data-ec-*). Backup reminders can be turned off only in the Home Screen app.
//   openSettings(ctx, api)        the in-game sheet (a push from the Menu at the large detent)
//   settingsList(el, o)           the groups (in-game and on the title): o { read(), write(patch), toast(text),
//                                 standalone, storage?(el) (fills the Storage group), threats?(el) (C1.7: adds and
//                                 fills the Threats group), jump? (false: no strip) }
//   SETTING_GROUPS                [[group id, [setting keys]]]
//   mountRecoverPanel(el, opts)   Storage > Recover from a device problem (moved from js/main.js; A keeps the data:
//                                 recoveryList, recoverCopy, RECOVER_TEXT); opts.onLoaded(state), opts.toast(text)
// t-keys: settings.group.*
import { h, clear, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { SETTINGS } from '../game/save/settings.js';
import { openMoveToApp } from './cards.js';
import { recoveryList, recoverCopy, RECOVER_TEXT, simMode } from '../main.js';
import { isFallen } from '../game/colony/fall.js';
import { arrivalsUi, threatSettings } from './threatsheet.js';
import { stripEdges } from './widgets.js';
import { ux2On, hintsRow } from './explain.js';   // v0.9.7 UX
import { rebuildOn } from '../game/work/rebuild.js';   // v0.9.8

export const SETTING_GROUPS = Object.freeze([
  ['display', ['textSize', 'reduceMotion', 'batterySaver', 'colourSafe']],
  ['play', ['autoPauseImminent', 'autoPauseLetter', 'autoPauseDowned']],
  ['sound', ['sound', 'effectsVolume', 'musicLevel', 'musicVolume']],   // v0.8 SND: Volume stays as the old fallback
  ['storage', ['backupPrompt']],
  ['access', ['leftHanded', 'twoFingerPause']],
]);

// t-keys: mx.setd.*
const SET_IC = { display: 'eye', play: 'play', threats: 'shield', sound: 'sound', storage: 'export', access: 'pop' };
/** The groups on show: Threats (C1.7) after Play when the caller fills it (o.threats). */
const groupsOf = (o) => (o.threats ? [SETTING_GROUPS[0], SETTING_GROUPS[1], ['threats', []], ...SETTING_GROUPS.slice(2)] : SETTING_GROUPS);

/** The in-game Settings sheet: the groups, then Storage's facts and actions inside its group. */
export function openSettings(ctx, api) {
  const standalone = !!(api.isStandalone && api.isStandalone());
  ctx.openSheet(t('settings.title'), (el) => {
    settingsList(el, { read: () => (api.readSettings ? api.readSettings() : {}), write: (patch) => { if (api.writeSettings) api.writeSettings(patch); },
      toast: ctx.toast, standalone, storage: (box) => storageGroup(box, ctx, api, standalone),
      // C1.7 (CITY 1.6, 9.1): Settings > Threats in a hold on the arrivals rules: the switches, the caps, Show thresholds
      threats: ctx.s && arrivalsUi(ctx.s) ? (box) => threatSettings(box, { ...ctx, api }) : null,
      rebuild: ctx.s && ctx.send ? ctx : null });   // v0.9.8: a hold setting, saved with the hold
  }, { push: true, detent: 'large', help: t('settingsui.settings') });
}

/** A pixel-art switch row: label and help on the left, the 44 x 28 switch on the right; one tap toggles. */
function switchRow(key, d, v, enabled, o) {
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': v ? 'true' : 'false', 'data-act': 'set-' + key, 'aria-disabled': enabled ? null : 'true' },
    h('span.ec-row-n', null, d.label, h('span.ec-row-help', { text: enabled ? d.help : t('settings.appOnly') })),
    h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  let on = !!v;
  onTap(b, () => {
    if (!enabled) { o.toast(t('settings.appOnlyToast')); return; }
    on = !on;
    o.write({ [key]: on });
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  return b;
}

/** The setting groups with a jump strip on top (o.jump === false: none). */
export function settingsList(el, o) {
  const st = o.read() || {}, app = !!o.standalone;
  const heads = {};
  if (o.jump !== false) {
    const strip = h('div.ec-strip.ec-setjump', { role: 'navigation', 'aria-label': t('settings.jump') });
    for (const [g] of groupsOf(o)) {
      const b = h('button.ec-strip-tab', { type: 'button', 'data-act': 'set-jump-' + g, text: t('settings.group.' + g) });
      onTap(b, () => { const x = heads[g]; if (x && x.scrollIntoView) x.scrollIntoView({ block: 'start', behavior: 'auto' }); });
      strip.append(b);
    }
    el.append(h('div.ec-setjump-bar', null, strip));   // the bar keeps the rows from showing through the strip's faded edge
    stripEdges(strip);
  }
  for (const [g, keys] of groupsOf(o)) {
    const head = h('h3.ec-sub.ec-banner.ec-setgroup', { id: 'set-' + g, 'data-group': g }, h('span.ec-banner-ic', { html: icon(SET_IC[g] || 'gear') }), h('span', { text: t('settings.group.' + g) }));
    heads[g] = head;
    el.append(head, h('p.ec-set-desc', { text: t('mx.setd.' + g) }));
    for (const key of keys) {
      const d = SETTINGS[key];
      if (!d) continue;
      const v = st[key] === undefined ? d.def : st[key];
      if (SND_ROWS[key]) { el.append(SND_ROWS[key](key, d, v, st, o)); continue; }   // v0.8 SND
      if (d.type === 'bool') el.append(switchRow(key, d, v, key !== 'backupPrompt' || app, o));
      else if (d.type === 'enum') el.append(enumRow(key, d, v, o));
      else if (d.type === 'int') el.append(intRow(key, d, v, o));
    }
    if (g === 'play' && ux2On()) el.append(hintsRow());   // v0.9.7 UX (UX2): Settings > Play > Hints
    if (g === 'play' && o.rebuild) el.append(rebuildRow(o.rebuild));   // v0.9.8: Settings > Play > Rebuild destroyed buildings
    if (g === 'storage' && o.storage) { const box = h('div.ec-setstore'); el.append(box); o.storage(box); }
    if (g === 'threats' && o.threats) { const box = h('div.ec-setthreats', { 'data-group-body': 'threats' }); el.append(box); o.threats(box); }
  }
}
/** v0.9.8: Rebuild destroyed buildings, a switch saved with the hold (the rebuildSet command), not a device setting. */
function rebuildRow(ctx) {
  let on = false;
  try { on = rebuildOn(ctx.s); } catch (_) { on = false; }
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': 'set-rebuild' },
    h('span.ec-row-n', null, t('rebuild.set'), h('span.ec-row-help', { text: t('rebuild.setHelp') })),
    h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => {
    on = !on;
    ctx.send({ t: 'rebuildSet', on }, on ? t('rebuild.on') : t('rebuild.off'));
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  return b;
}
/** A segmented choice (Text size: 100 %, 115 %, 130 %): one tap picks. */
function enumRow(key, d, v, o) {
  const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': d.label });
  const pick = (x) => { for (const b of seg.children) { const on = b.dataset.v === String(x); b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } };
  for (const x of d.vals) {
    const b = h('button.ec-seg-b' + (v === x ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': v === x ? 'true' : 'false', 'data-act': `set-${key}-${x}`, 'data-v': String(x), text: key === 'textSize' ? `${x}%` : String(x) });
    onTap(b, () => { o.write({ [key]: x }); pick(x); });
    seg.append(b);
  }
  return h('div.ec-setenum', null, h('span.ec-row-n', null, d.label, h('span.ec-row-help', { text: d.help })), seg);
}
/** A number with - and + (Volume, steps of 10). */
function intRow(key, d, v0, o) {
  let v = v0;
  const step = 10;
  const n = h('b.ec-bill-n', { text: String(v) });
  const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `set-${key}-minus`, 'aria-label': t('settings.down', { name: d.label }), html: icon('minus') });
  const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `set-${key}-plus`, 'aria-label': t('settings.up', { name: d.label }), html: icon('plus') });
  const set = (x) => { v = Math.max(d.min, Math.min(d.max, x)); o.write({ [key]: v }); n.textContent = String(v); minus.disabled = v <= d.min; plus.disabled = v >= d.max; };
  minus.disabled = v <= d.min; plus.disabled = v >= d.max;
  onTap(minus, () => set(v - step));
  onTap(plus, () => set(v + step));
  return h('div.ec-row.ec-setint', null, h('span.ec-row-n', { text: d.label }), minus, n, plus);
}

// ---- v0.8 SND (sound and music): Music: Off / Quiet / Full, and the Music and Effects volume sliders (44 pt) ----
// t-keys: snd.level.* snd.musicVol snd.musicVolHelp snd.fxVol snd.fxVolHelp
/** Music: Off / Quiet / Full (a segmented choice; writes musicLevel). An older hold's Music switch, off, reads as Off here; a pick turns it on again. */
function musicLevelRow(key, d, v0, st, o) {
  const v = st.music === false ? 'off' : v0;
  const seg = h('div.ec-seg.ec-snd-level', { role: 'radiogroup', 'aria-label': t('snd.level') });
  const pick = (x) => { for (const b of seg.children) { const on = b.dataset.v === x; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } };
  for (const x of d.vals) {
    const b = h('button.ec-seg-b' + (v === x ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': v === x ? 'true' : 'false', 'data-act': `set-${key}-${x}`, 'data-v': x, text: t('snd.level.' + x) });
    onTap(b, () => { o.write({ [key]: x, music: true }); pick(x); });
    seg.append(b);
  }
  return h('div.ec-setenum.ec-snd-row', { 'data-set': key }, h('span.ec-row-n', null, t('snd.level'), h('span.ec-row-help', { text: t('snd.levelHelp') })), seg);
}
/** A 0-100 slider (Music volume, Effects volume): -1 (older settings) shows and starts from Volume. */
function volumeRow(key, d, v, st, o) {
  const music = key === 'musicVolume';
  const start = v >= 0 ? v : (typeof st.volume === 'number' ? st.volume : 80);
  const label = t(music ? 'snd.musicVol' : 'snd.fxVol');
  const n = h('b.ec-snd-n', { text: String(start) });
  const input = h('input.ec-snd-range', { type: 'range', min: '0', max: '100', step: '5', value: String(start), 'data-act': 'set-' + key, 'aria-label': label });
  const set = () => { const x = Math.max(0, Math.min(100, Math.round(+input.value || 0))); n.textContent = String(x); o.write({ [key]: x }); };
  input.addEventListener('input', set);
  input.addEventListener('change', set);
  return h('div.ec-setenum.ec-snd-row', { 'data-set': key }, h('span.ec-row-n', null, label, h('span.ec-row-help', { text: t(music ? 'snd.musicVolHelp' : 'snd.fxVolHelp') })),
    h('div.ec-snd-slide', null, input, n));
}
const SND_ROWS = Object.freeze({ musicLevel: musicLevelRow, musicVolume: volumeRow, effectsVolume: volumeRow });

/** Settings / Storage in the game: whether the browser keeps the saves, the use, Back up and Move to the app. */
function storageGroup(box, ctx, api, standalone) {
  const info = h('p.ec-bio-d', { role: 'status', text: t('settings.checking') });
  box.append(info);
  box.append(modeRow());   // v0.8 WRK
  if (!standalone) {
    const mv = h('button.ec-row', { type: 'button', 'data-act': 'menu-move' }, h('span.ec-menu-ic', { html: icon('share') }), h('span.ec-row-n', null, t('settings.move'), h('span.ec-row-help', { text: t('settings.moveHelp') })));
    onTap(mv, () => openMoveToApp(ctx, api));
    box.append(mv);
  }
  if (!api.storageInfo) { info.textContent = t('settings.noInfo'); return; }
  api.storageInfo().then((x) => {
    const kb = (n) => (n === null || n === undefined ? null : t('settingsui.kb', { v1: Math.max(1, Math.round(n / 1024)) }));
    const used = kb(x.usage), mine = (x.colonies || []).find((c) => c.id === ctx.s.id);
    info.textContent = [x.persistText, x.mode === 'idb' ? t('settings.modeIdb') : x.mode === 'local' ? t('settings.modeLocal') : x.mode === 'none' ? t('settings.modeNone') : '',
      mine && mine.size ? t('settings.thisHold', { size: kb(mine.size) }) : '', used ? t('settings.siteUses', { size: used }) : '',
      x.max ? t('settings.holdCount', { n: x.count || (x.colonies || []).length, max: x.max }) : ''].filter(Boolean).join(' ');
  }).catch(() => { info.textContent = t('settings.infoFailed'); });
}

// ---- v0.8 WRK (the sim in a worker): where the hold runs (Storage group, in the game) ----
// t-keys: wrk.modeWorker wrk.modeMain
function modeRow() {
  const w = simMode() === 'worker';
  return h('div.ec-row.ec-setmode', { 'data-set': 'simMode', 'data-mode': w ? 'worker' : 'main' },
    h('span.ec-row-n', null, t('wrk.mode'), h('span.ec-row-help', { text: t(w ? 'wrk.modeWorker' : 'wrk.modeMain') })));
}

/**
 * Storage > Recover from a device problem (DOM, browser only; moved from js/main.js for A request W1.4a): one
 * section per colony, one row per stored copy; a tap asks once (RECOVER_TEXT.confirm), then loads through A's
 * recoverCopy. opts.onLoaded(state) enters the game, opts.toast(text).
 */
export function mountRecoverPanel(el, opts = {}) {
  const root = h('section.ec-recover', { 'data-panel': 'recover' }, h('h3.ec-sub', { text: RECOVER_TEXT.title }), h('p.ec-bio-d', { text: RECOVER_TEXT.help }));
  const list = h('div.ec-recover-list', { role: 'list' });
  const status = h('p.ec-bio-d', { role: 'status', text: t('settings.reading') });
  root.append(list, status);
  el.append(root);
  const ask = (row, c, k) => {
    for (const x of list.querySelectorAll('.ec-recover-ask')) x.remove();
    const yes = h('button.ec-btn.primary', { type: 'button', 'data-act': 'recover-load' }, h('span.ec-btn-label', { text: RECOVER_TEXT.load }), h('span.ec-btn-sub', { text: `${c.name}, ${k.date}` }));
    const no = h('button.ec-btn', { type: 'button', 'data-act': 'recover-cancel' }, h('span.ec-btn-label', { text: RECOVER_TEXT.cancel }));
    const box = h('div.ec-recover-ask', { role: 'group', 'aria-label': `${c.name}: ${k.label}`, style: { display: 'grid', gap: '10px', margin: '4px 0 12px' } }, h('p.ec-bio-d', { text: RECOVER_TEXT.confirm }), yes, no);
    row.after(box);
    no.addEventListener('click', () => box.remove());
    yes.addEventListener('click', async () => {
      yes.disabled = true; status.textContent = t('settings.loading');
      try {
        const s = await recoverCopy(c.id, k.which);
        status.textContent = isFallen(s) ? t('settings.ruinCopy') : RECOVER_TEXT.done;
        if (opts.toast) opts.toast(status.textContent);
        if (opts.onLoaded) opts.onLoaded(s);
      } catch (e) { yes.disabled = false; status.textContent = t('settings.loadFailed', { why: e && e.message ? e.message : String(e) }); }
    });
  };
  recoveryList().then((cols) => {
    clear(list);
    if (!cols.length) { status.textContent = RECOVER_TEXT.none; return; }
    status.textContent = '';
    for (const c of cols) {
      list.append(h('h4.ec-row-help', { role: 'heading', 'aria-level': '4', text: c.fallen ? (c.fellText ? t('settings.fell', { name: c.name, date: c.fellText }) : t('settings.fellNoDate', { name: c.name })) : c.name }));
      if (!c.copies.length) { list.append(h('p.ec-row-help', { text: t('settings.noCopy') })); continue; }
      for (const k of c.copies) {
        const row = h('button.ec-row', { type: 'button', role: 'listitem', 'data-act': 'recover-copy', 'data-colony': c.id, 'data-which': k.which },
          h('span.ec-row-n', { text: k.date }), h('span.ec-row-s', { text: k.fallen ? t('settings.copyFallen', { label: k.label }) : k.label }));
        row.addEventListener('click', () => ask(row, c, k));
        list.append(row);
      }
    }
  }).catch(() => { status.textContent = t('settings.readFailed'); });
  return root;
}
