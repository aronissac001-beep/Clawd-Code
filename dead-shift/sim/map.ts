// The shape of a station file, shared by the map tools, the simulation and the client.
export interface Area { id: string; name: string; dept: string; maint: boolean }
export interface MapEntity { p: string; x: number; y: number; d?: number; area?: number; color?: string }
export interface StationMap {
  id: string; name: string; w: number; h: number;
  floors: string[]; walls: string[]; areas: Area[];
  floor: number[]; wall: number[]; area: number[]; // index + 1 into the lists above, 0 for none
  entities: MapEntity[]; spawns: Record<string, [number, number][]>; lateSpawns: [number, number][]; slots: Record<string, number>;
}
/** Directions in the order the art uses: south, north, east, west. */
export const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
export const WINDOW_WALLS = new Set(['Window', 'ReinforcedWindow', 'ShuttleWindow']);

export function dirOf(dx: number, dy: number, prev = 0): number {
  if (!dx && !dy) return prev;
  if (Math.abs(dx) > Math.abs(dy) + 1e-3) return dx > 0 ? 2 : 3;
  if (Math.abs(dy) > Math.abs(dx) + 1e-3) return dy > 0 ? 0 : 1;
  // Exact diagonal: keep facing sideways or up/down as before.
  return prev >= 2 ? (dx > 0 ? 2 : 3) : dy > 0 ? 0 : 1;
}
