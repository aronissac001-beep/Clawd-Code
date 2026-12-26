// Reads Space Station 14 prototype YAML into plain objects.
// Custom tags such as `!type:AllSelector` become a `$type` field, and
// prototype inheritance is resolved the way RobustToolbox does it.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LineCounter, isAlias, isMap, isPair, isScalar, isSeq, parseAllDocuments } from 'yaml';
import type { Document, Node } from 'yaml';

export type Raw = Record<string, any>;

function tagName(node: any): string | undefined {
  const t: unknown = node?.tag;
  return typeof t === 'string' && t.startsWith('!type:') ? t.slice(6) : undefined;
}

function convert(node: Node | null | undefined, doc: Document): any {
  if (node == null) return null;
  if (isAlias(node)) return convert(node.resolve(doc) as Node, doc);
  const $type = tagName(node);
  if (isMap(node)) {
    const out: Raw = {};
    if ($type) out.$type = $type;
    for (const pair of node.items) {
      if (!isPair(pair)) continue;
      const key = isScalar(pair.key) ? String(pair.key.value) : JSON.stringify(convert(pair.key as Node, doc));
      const value = convert(pair.value as Node, doc);
      if (key === '<<' && value && typeof value === 'object') Object.assign(out, { ...value, ...out });
      else out[key] = value;
    }
    return out;
  }
  if (isSeq(node)) return node.items.map((n) => convert(n as Node, doc));
  if (isScalar(node)) return $type ? { $type, value: node.value } : node.value;
  return null;
}

export function readYaml(file: string): Raw[] {
  const docs = parseAllDocuments(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), {
    lineCounter: new LineCounter(), logLevel: 'silent', uniqueKeys: false, maxAliasCount: -1,
  } as any) as Document[];
  const out: Raw[] = [];
  for (const doc of docs) {
    const v = convert(doc.contents as Node, doc);
    if (Array.isArray(v)) out.push(...v.filter((x) => x && typeof x === 'object'));
  }
  return out;
}

export function walk(dir: string, ext: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (name.endsWith(ext)) out.push(p);
  }
  return out;
}

export class Prototypes {
  raw = new Map<string, Map<string, Raw>>();
  private resolved = new Map<string, Raw>();
  files = 0;
  count = 0;

  constructor(dir: string) {
    for (const file of walk(dir, '.yml')) {
      this.files++;
      for (const p of readYaml(file)) {
        // `!type:CreateVariants` makes several prototypes from one. The first is the plain one.
        if (p.id?.$type === 'CreateVariants') { p.id = p.id.values[0]; firstVariant(p); }
        if (!p.type || p.id == null) continue;
        let kind = this.raw.get(p.type);
        if (!kind) this.raw.set(p.type, (kind = new Map()));
        kind.set(String(p.id), p);
        this.count++;
      }
    }
  }

  has(type: string, id: string) { return this.raw.get(type)?.has(id) ?? false; }
  ids(type: string) { return [...(this.raw.get(type)?.keys() ?? [])]; }

  /** Prototype with every parent merged in. For entities, `components` becomes a map by type. */
  get(type: string, id: string): Raw | undefined {
    const key = `${type}/${id}`;
    const hit = this.resolved.get(key);
    if (hit) return hit;
    const raw = this.raw.get(type)?.get(id);
    if (!raw) return undefined;
    const out: Raw = { ...raw };
    if (type === 'entity') out.components = byType(raw.components);
    const parents = raw.parent == null ? [] : Array.isArray(raw.parent) ? raw.parent : [raw.parent];
    for (const parentId of parents) {
      const parent = this.get(type, parentId);
      if (!parent) throw new Error(`${key}: missing parent ${parentId}`);
      for (const [k, v] of Object.entries(parent)) {
        if (k === 'id' || k === 'abstract' || k === 'parent' || k === 'suffix' || k === 'categories') continue;
        if (k === 'components') {
          for (const [ct, comp] of Object.entries(v as Raw)) {
            // Fields the child sets win; anything it leaves out comes from the parent.
            out.components[ct] = ct in out.components ? { ...(comp as Raw), ...out.components[ct] } : { ...(comp as Raw) };
          }
        } else if (!(k in out)) out[k] = v;
      }
    }
    this.resolved.set(key, out);
    return out;
  }
}

function firstVariant(o: any): void {
  for (const [k, v] of Object.entries(o as Raw)) {
    if (!v || typeof v !== 'object') continue;
    if ((v as Raw).$type === 'CreateVariants') o[k] = (v as Raw).values?.[0] ?? null;
    else firstVariant(v);
  }
}

function byType(list: Raw[] | null | undefined): Raw {
  const out: Raw = {};
  for (const c of list ?? []) if (c?.type) out[c.type] = { ...out[c.type], ...c };
  return out;
}

/** Tiny Fluent reader: enough for `key = text` lines with no selectors. */
export function readFluent(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of walk(dir, '.ftl')) {
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = /^([a-zA-Z][\w-]*)\s*=\s*(.+)$/.exec(line);
      if (m) out.set(m[1], m[2].trim());
    }
  }
  return out;
}
