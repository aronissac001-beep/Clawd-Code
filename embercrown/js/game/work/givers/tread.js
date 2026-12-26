// The treadwheel's walker (v0.10.1 MEC): a hauler walks a finished treadwheel in shifts while something on its shaft
// wants more turn than the rest of its wheels give (world/sensors.js treadWanted). Nobody walked one before: the wheel was a
// workplace with no giver.
import { BUS } from '../../core/bus.js';
import { workplaceGiver } from './craft.js';
import { treadWanted, bindBellAlert } from '../../world/sensors.js';
import { setAlert, alertLevel } from '../../people/draft.js';

export const TREAD_GIVER = workplaceGiver({ id: 'tread', work: 'haul', defs: ['treadwheel'], sk: null, shiftMin: 60, perMin: 60, yieldFn: null, order: 5, ok: (s, col, b) => treadWanted(s, b) });
export function installTread({ giver = true } = {}) {
  bindBellAlert(setAlert, alertLevel);
  if (giver && !BUS.workGivers.includes(TREAD_GIVER)) BUS.workGivers.push(TREAD_GIVER); }
