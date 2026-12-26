// Types for imported content, and the loaded data itself.
// Everything here is data: adding an item, job or tile needs no code change.
import protoJson from '../content/generated/prototypes.json' with { type: 'json' };
import jobsJson from '../content/generated/jobs.json' with { type: 'json' };
import miscJson from '../content/generated/misc.json' with { type: 'json' };
import brandJson from '../content/ours/branding.json' with { type: 'json' };

export interface SpriteLayer { rsi: string; state: string; color?: string; offset?: [number, number]; glow?: boolean; key?: string }
export type FillTable =
  | { type: 'none'; prob?: number; weight?: number; rolls?: [number, number] }
  | { type: 'item'; id: string; prob?: number; weight?: number; rolls?: [number, number]; min?: number; max?: number }
  | { type: 'all' | 'pick'; children: FillTable[]; prob?: number; weight?: number; rolls?: [number, number] };

export interface Proto {
  id: string; name: string; desc: string;
  sprite: SpriteLayer[]; tint?: string; offset?: [number, number]; depth?: string; layers?: string[]; occluder?: boolean;
  item?: { size: string; shape?: number[][]; heldPrefix?: string; sprite?: string };
  clothing?: { slots: string[]; sprite: string; quickEquip: boolean; prefix?: string; state?: string; visuals?: any };
  storage?: { grid: number[][]; maxSize?: string; whitelistTags?: string[]; whitelistComps?: string[]; blacklistTags?: string[] };
  tool?: string[]; melee?: { damage: Record<string, number>; rate: number };
  tags?: string[]; headset?: string[]; keyChannels?: string[];
  idCard?: { job?: string }; access?: string[]; pda?: { idCard?: string };
  reader?: string[][]; locker?: { base: string; closed: string; open: string; baseOpen?: string; capacity?: number }; lock?: { locked: boolean };
  door?: { firelock?: boolean }; vending?: { stock: Record<string, number>; eject: number };
  light?: { radius: number; energy: number; color: string; toggle: boolean; cone?: boolean; on: boolean };
  useSound?: string; paper?: { text: string }; stack?: { type: string; count: number }; seat?: { lying: boolean };
  price?: number; fill?: FillTable; comps?: string[];
  telecom?: string[]; hidesFace?: string; suitStore?: boolean; slip?: { stun: number; down: number; force: number };
}
export interface Gear { equipment: Record<string, string>; back: string[]; hands: string[] }
export interface JobDef {
  id: string; name: string; desc: string; department: string; head: boolean; weight: number; access: string[]; supervisors: string;
  base: Gear; gear: { group: string; optional: boolean; options: Gear[] }[];
}
export interface TileDef { id: string; name: string; sprite: string; variants: number; steps: string; friction?: number | null; subfloor: boolean }
export interface ChannelDef { id: string; key: string; color: string; longRange: boolean }

export const PROTOS = protoJson as unknown as Record<string, Proto>;
export const JOBS = jobsJson as unknown as JobDef[];
export const JOB: Record<string, JobDef> = Object.fromEntries(JOBS.map((j) => [j.id, j]));
export const TILES = miscJson.tiles as unknown as Record<string, TileDef>;
export const SIZES = miscJson.sizes as unknown as Record<string, { weight: number; shape: number[][] }>;
export const CHANNELS = miscJson.channels as unknown as Record<string, ChannelDef>;
export const DEPARTMENTS = miscJson.departments as unknown as Record<string, { id: string; name: string; color: string; weight: number }>;
export const C = miscJson.constants;
export const BRAND = brandJson;

/** Stable numbering for the wire. Client and server share the same file. */
export const PROTO_IDS = Object.keys(PROTOS);
export const PROTO_INDEX = new Map(PROTO_IDS.map((id, i) => [id, i]));

const TINY = 1;
/** Boxes an item covers in a grid, as [x0, y0, x1, y1] inclusive. */
export function shapeOf(p: Proto): number[][] {
  return p.item?.shape ?? SIZES[p.item?.size ?? 'Small']?.shape ?? [[0, 0, 0, 0]];
}
export const weightOf = (p: Proto) => SIZES[p.item?.size ?? 'Small']?.weight ?? TINY;

const SOLID = new Set(['MachineLayer', 'TableLayer', 'WallLayer', 'GlassLayer', 'MidImpassable', 'BulletImpassable', 'HalfWallLayer']);
/** Furniture and machines that a person cannot walk through. Doors are handled on their own. */
export const isSolid = (p: Proto | undefined) => !!p && !p.item && !p.door && (p.layers ?? []).some((l) => SOLID.has(l));
/** Tops you can put things down on. */
export const isTable = (p: Proto | undefined) => !!p && !p.item && (p.layers ?? []).includes('TableLayer') && !/Altar/.test(p.id);
