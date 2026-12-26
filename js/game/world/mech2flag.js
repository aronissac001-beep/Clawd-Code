// The MECH2 switch (v0.10.1 MEC): a leaf module, so power.js, mechanisms.js and sensors.js can all read it without a cycle.
// Off until the ship step (flags.js). setMech2(on) turns it on in tests and puts the data changes in (null: back to the start
// value); ?mech2=1 turns it on for a page.
import { CONTENT } from '../../data/index.js';
import { MECH2_START, mech2Rows } from '../../data/structures/utility.js';
import { mech2Tech } from '../../data/research.js';

let on = MECH2_START;
export const mech2On = () => on;
export function setMech2(v) {
  on = v === null || v === undefined ? MECH2_START : !!v;
  mech2Rows(on); mech2Tech(on);
  CONTENT.setGate('MECH2', on);
}
