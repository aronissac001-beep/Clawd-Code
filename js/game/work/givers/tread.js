// The treadwheel's walker (v0.10.1 MEC; MECH2): a hauler walks a finished treadwheel in shifts while something on its shaft
// wants more turn than the rest of its wheels give (world/sensors.js treadWanted). Nobody walked one before: the wheel was a
// workplace with no giver. No target while MECH2 is off.
import { BUS } from '../../core/bus.js';
import { workplaceGiver } from './craft.js';
import { mech2On } from '../../world/mech2flag.js';
import { treadWanted, bindBellAlert } from '../../world/sensors.js';
import { setAlert, alertLevel } from '../../people/draft.js';

const G = workplaceGiver({ id: 'tread', work: 'haul', defs: ['treadwheel'], sk: null, shiftMin: 60, perMin: 60, yieldFn: null, order: 5, ok: (s, col, b) => treadWanted(s, b) });
export const TREAD_GIVER = Object.freeze({ ...G, candidates: (s, col, k) => (mech2On() ? G.candidates(s, col, k) : []) });
export function installTread({ giver = true } = {}) {
  bindBellAlert(setAlert, alertLevel);
  if (giver && !BUS.workGivers.includes(TREAD_GIVER)) BUS.workGivers.push(TREAD_GIVER); }
