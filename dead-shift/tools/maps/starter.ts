// A small station that works, for a crew of about ten: something to learn on, and to build outward from in the editor.
import { ROOMS as ALL } from './overdue.ts';
import type { Room } from './overdue.ts';
export const ID = 'starter', NAME = 'Second Chance', OFFSET: [number, number] = [8, 2], SIZE: [number, number] = [96, 34];
const kind = (id: string) => ALL.find((r) => r.id === id)!, from = (id: string, x: number, y: number): Room => { const { stamp, ...r } = kind(id); return stamp ? { ...r, x, y, rects: undefined, put: stamp.map(([w, a, b]) => [w, a - r.x + x, b - r.y + y]) } : { ...r, x, y }; };
// One long hall. Rooms above it end on row 11, rooms below start on row 17.
const up = (id: string, x: number) => from(id, x, 12 - kind(id).rows!.length), down = (id: string, x: number) => from(id, x, 17);
export const ROOMS: Room[] = [
  { ...kind('hallN'), name: 'Main Hall', rects: [[18, 13, 84, 15]], put: [[['Table', 'MedkitFilled', 'ToolboxEmergencyFilled'], 24, 15], ['ClosetEmergencyFilledRandom', 84, 15], ['ClosetFireFilled', 43, 13]] },
  from('arrivals', 3, 9), from('arrivalsShuttle', -5, 10),
  up('tools', 18), up('bar', 24), up('kitchen', 37), up('hydro', 50), up('medbay', 61), up('bridge', 73),
  down('atmos', 3), down('secOffice', 18), down('evac', 27), down('engBay', 43), down('smes', 58), down('engine', 66),
];
export const DOORS: [string, number, number][] = [
  ['AirlockGlassShuttle', 2, 11], ['AirlockGlassShuttle', 2, 13], ['AirlockGlass', 17, 13], ['AirlockGlass', 17, 14], ['AirlockGlass', 20, 12], ['AirlockGlass', 28, 12], ['AirlockGlass', 32, 12],
  ['AirlockKitchenGlassLocked', 38, 12], ['AirlockKitchenGlassLocked', 36, 7], ['AirlockHydroGlassLocked', 54, 12], ['AirlockKitchenLocked', 49, 9], ['AirlockMedicalGlassLocked', 66, 12], ['AirlockCommandLocked', 78, 12],
  ['AirlockAtmosphericsGlassLocked', 7, 16], ['AirlockSecurityGlassLocked', 21, 16], ['AirlockGlass', 29, 16], ['AirlockGlass', 39, 16], ['AirlockEngineeringGlassLocked', 49, 16], ['AirlockEngineeringLocked', 57, 18], ['AirlockEngineeringLocked', 65, 18], ['AirlockEngineeringLocked', 69, 16],
];
export const WINDOWS: [number, number, number, number][] = [[25, 12, 26, 12], [30, 12, 30, 12], [68, 12, 69, 12], [33, 16, 36, 16], [51, 16, 52, 16], [-6, 11, -6, 13]];
export const LOCKS: [number, number, number, number][] = [[35, 13, 35, 15], [59, 13, 59, 15]];
