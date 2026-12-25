// Help (owner I; doc 10.9 "Every panel has a '?'", Menu > Help). Short cards for the core mechanics
// and the Stage 2 systems, and the 2-3 line explanation behind each panel's "?" button.
// v0.8 ENC: every "?" opens the Guide (encyclopedia.js) at the article js/data/text/guide.js GUIDE.panels maps the
// panel to, and Menu > Help is the Guide's home; nothing here is a toast any more. HELP_CARDS stay the short
// summaries (the title screen and tests read them); each card's article is GUIDE.cards[i].
import { h, onTap } from './kit.js';
import { hintsBlock } from './intros.js';
import { t } from './strings.js';
import { openGuide, primeGuide } from './encyclopedia.js';
import { panelArticle } from './guideindex.js';
import { setGuideOpener } from './widgets.js';
import * as FLAGS from '../game/core/flags.js';

const KNOW2_ON = FLAGS.KNOW2 === true;   // v0.10 TREE: the shipped flag (help cards are built once, at load)

/** Menu > Help: the cards, in reading order (the hooks of section 1 first). */
export const HELP_CARDS = Object.freeze([
  [t('help.theHold'), t('help.digIntoTheMountain')],
  [t('help.roles'), 'Each colonist has a role (Miner, Builder, Crafter, Hauler, Cook, Grower, Smith, Doctor, Soldier, Herder, Scholar, Artisan, Generalist) that sets what they do first. Tap a role chip to change it; Colony > Work has the grid.'],
  [t('help.diggingAndSupport'), t('help.dragMineOverRock')],
  [t('help.roomsAndStamps'), 'Build > Rooms: drag a rectangle and a whole room is planned. A room\'s role (bedroom, dining hall, workshop...) comes from what is inside; its tier (Squalid to Majestic) from wealth, beauty, space and light. Fine rooms lift mood.'],
  [t('help.stockpilesAndFilters'), t('help.zonesStockpilePickA')],
  [t('help.bills'), t('help.workbenchesMakeWhatTheir')],
  [t('help.foodAndFarming'), 'The hold starts with no fields: draw a grow zone and pick its crop; growers harvest when ripe. Cook raw food into meals, brew ale, smoke and pickle for winter. Food lasts longer cold.'],
  [t('help.seasonsAndWeather'), 'Thaw, Highsun, Ashfall and Deepcold, 10 days each. Crops stop in the cold; water freezes in Deepcold. Rain puts fires out; drought spreads them; a cold snap freezes the unprepared.'],
  [t('help.fire'), 'Wood, plants and wooden floors burn; stone does not. Colonists fight fires in the home area (Zones > Home area). Keep fires and braziers away from timber.'],
  [t('help.health'), 'Doctors (Care) tend wounds; an untended cut infects after 12 hours. Beds and an infirmary heal faster. Bandages and salves make tending better.'],
  [t('help.needsAndMood'), 'Food, rest, joy, warmth and light. Thoughts add up to mood; low mood means breaks. Joy hours (Colony > Schedule), good meals and fine rooms keep it up.'],
  [t('help.research'), KNOW2_ON ? t('tree.helpCard') : 'Scholars at a study earn lore. Colony > Research: pick a tech; finding things (ore, a tamed animal) can make a tech cheaper. New eras open with the hold\'s tier.'],
  [t('help.animals'), 'Orders > Tame on a wild animal: it goes to a pen (Zones > Pen) with room. Pens breed; hens lay, goats milk, sheep give wool. Orders > Hunt for meat. Boars and wolves fight back.'],
  [t('help.tradeAndFactions'), t('help.tradersVisitEveryFew')],
  [t('help.lightAndTheHollow'), t('help.anOmenWarnsOf')],
  [t('help.raidsAndNemeses'), t('help.reaversThievesBeastsAnd')],
  [t('help.theEmberTouched'), 'Sometimes a crafter is seized by the Ember and demands rare materials. Bring them all to the stores in time and they make a named masterwork; fail and they break.'],
  [t('help.letters'), t('help.visitorsRefugeesAndCaptives')],
  [t('help.speed'), t('help.tapTheSpeedButton')],
]);

/** The "?" text of each panel and sheet. */
export const PANEL_HELP = Object.freeze({
  Build: t('help.pickACardAnd'),
  Orders: t('help.ordersMarkWorkFor'),
  Zones: 'Zones tell colonists where things go. Stockpiles take what their filter allows; grow zones sow one crop; pens hold tamed animals.',
  Colony: t('help.theWholeHoldPeople'),
  Menu: t('help.saveBackUpTo'),
  Letters: 'Letters with choices wait here until answered; news of the session stays below them.',
  Settings: t('help.textSizeMotionColours'),
});

/** The Guide article of a "?" key (a panel or sheet title), or null. */
export const helpArticle = (key) => panelArticle(key);

/**
 * A "?" button that opens the Guide at the panel's article; null for a key with no article. Every call also
 * points the shared Guide opener (widgets.js tip links, sheet intros, item sheets) at this ctx, so a call with
 * key null only does that.
 */
export function helpButton(ctx, key) {
  if (ctx) { setGuideOpener((id, q) => openGuide(ctx, id || null, q === undefined ? null : q)); primeGuide(); }
  const id = helpArticle(key);
  if (!id) return null;
  const b = h('button.ec-ibtn.ec-help', { type: 'button', 'data-act': 'help-' + String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-'), 'data-guide': id, 'aria-label': t('help.about', { key }), text: '?' });
  onTap(b, () => openGuide(ctx, id));
  return b;
}

/** Menu > Help: the Guide's home (the Help cards are its "Start here" articles), with the hints seen so far. */
export function openHelp(ctx) {
  if (ctx) setGuideOpener((id, q) => openGuide(ctx, id || null, q === undefined ? null : q));
  openGuide(ctx, null, null, { footer: (el) => { el.append(h('h3.ec-gd-gh', { text: t('help.help') }), h('p.ec-note', { text: t('help.everyPanelHasA') })); hintsBlock(el, ctx); } });
}
