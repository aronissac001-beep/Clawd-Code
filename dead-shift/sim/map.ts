// The shape of a station file, shared by the map tools, the simulation and the client.
export interface Area { id: string; name: string; dept: string; maint: boolean; /** Bare framework outside the hull. */ open?: boolean; /** A sealed chamber for gas: which one it is meant to hold, or Mix, Burn or Cold; and how full it starts, in kPa. */ tank?: string; kpa?: number }
export interface MapEntity { p: string; x: number; y: number; d?: number; area?: number; color?: string }
/** Where the evacuation shuttle waits and where it docks; see ship.ts. Cells are at its parking place. */
export interface Dock { /** Rows of the station proper; the parking strip is below. */ rows: number; cells: number[]; off: number; dx: number; dy: number; area: number; gate: number; ship: number; d: number; at: string; atId: string; in: number; small: boolean }
export interface StationMap {
  dock?: Dock;
  /** Where the supply shuttle waits and docks, if the station has a bay for one. */ supply?: Dock;
  /** Where the Undersigned's boat waits, and where it ties up. */ raid?: Dock;
  /** Escape pods. The other way about: cells are where they hang on the station, and off is to where they are put once they have gone. */ pods?: Dock[];
  /** The space outside the salvage airlock; see salvage.ts. */ yard?: { cells: number[]; gate: number; out: number; area: number; d: number };
  id: string; name: string; w: number; h: number;
  floors: string[]; walls: string[]; areas: Area[];
  floor: number[]; wall: number[]; area: number[]; // index + 1 into the lists above, 0 for none
  /** Runs under the floor: 1 high, 2 medium, 4 low voltage; 8 air supply, 16 waste, 32, 64 and 128 any other pipe. */
  under: number[];
  entities: MapEntity[]; spawns: Record<string, [number, number][]>; lateSpawns: [number, number][]; slots: Record<string, number>;
}
/** Directions in the order the art uses: south, north, east, west. */
export const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
export const WINDOW_WALLS = new Set(['Window', 'ReinforcedWindow', 'ShuttleWindow']);
/** What each kind of wall tile stops: 0 nothing, 1 people, air and sight, 2 people and air, 3 people only. */
export const wallKindOf = (id: string | undefined): number => (!id || id === 'GrilleBroken' ? 0 : WINDOW_WALLS.has(id) ? 2 : /Grille|Girder/.test(id) ? 3 : 1);
export const HV = 1, MV = 2, LV = 4, SUPPLY = 8, WASTE = 16, /** Whatever the crew lay for themselves, in three colours that cross without mixing. */ PLAIN = 32, AMBER = 64, GREEN = 128;
/** Every kind of pipe, in the order a machine looks for one. */
export const PIPING = [PLAIN, AMBER, GREEN, SUPPLY, WASTE], ALLPIPE = PLAIN | AMBER | GREEN | SUPPLY | WASTE;

export function dirOf(dx: number, dy: number, prev = 0): number {
  if (!dx && !dy) return prev;
  if (Math.abs(dx) > Math.abs(dy) + 1e-3) return dx > 0 ? 2 : 3;
  if (Math.abs(dy) > Math.abs(dx) + 1e-3) return dy > 0 ? 0 : 1;
  // Exact diagonal: keep facing sideways or up/down as before.
  return prev >= 2 ? (dx > 0 ? 2 : 3) : dy > 0 ? 0 : 1;
}

/** What joins the pipes on either side of it: two ends, or three. */
/** Kinds with a third mouth at the side. */
export const SIDED = /^(Gas(Filter|Mixer)|PressureControlled)/;
/** Which way the mouths of one of those point: up 1, down 2, right 4, left 8. */
export const mouthsOf = (p: string, dir: number) => { const [dx, dy] = ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const)[dir & 3], bit = (x: number, y: number) => (y < 0 ? 1 : y > 0 ? 2 : x > 0 ? 4 : 8); return bit(dx, dy) | bit(-dx, -dy) | (SIDED.test(p) ? bit(-dy, dx) : 0); };
export const FITTING = /^(Gas(PressurePump|VolumePump|PassiveGate|Valve|PressureRegulator|Filter|FilterFlipped|Mixer|MixerFlipped)|PressureControlledValve|HeatExchanger|GasTurbine|GasRecycler)$/;
/** One end, on the pipe that runs under it. */
export const ENDING = /^Gas(Port|PassiveVent|OutletInjector|VentPump|VentScrubber|ThermoMachine(Heater|Freezer)|PipeSensor|Condenser)$/;
