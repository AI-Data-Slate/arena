import Ajv from 'ajv';
import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { familiesSchema } from './schemas';
import type { Entry, Families } from './types';
import { type Paths, readJson, readJsonIfExists, writeJson } from './util';

const validateFamilies = new Ajv({ allErrors: true, strict: false }).compile(familiesSchema);

const WORDS = [
  'kestrel',
  'marlin',
  'osprey',
  'heron',
  'plover',
  'curlew',
  'merlin',
  'tern',
  'wren',
  'ibis',
  'egret',
  'finch',
  'harrier',
  'shrike',
  'swift',
  'lark',
  'pipit',
  'siskin',
  'bunting',
  'dunlin',
  'godwit',
  'knot',
  'avocet',
  'petrel',
  'skua',
  'gannet',
  'grebe',
  'coot',
  'teal',
  'smew',
  'pintail',
  'wigeon',
  'barbel',
  'dace',
  'roach',
  'tench',
  'chub',
  'bream',
  'perch',
  'pike',
  'sturgeon',
  'wahoo',
  'tarpon',
  'bonito',
  'cobia',
  'mullet',
  'snapper',
  'grouper',
  'otter',
  'stoat',
  'marten',
  'badger',
  'lynx',
  'ocelot',
  'serval',
  'caracal',
  'ermine',
  'vole',
  'shrew',
  'dormouse',
  'gerbil',
  'jerboa',
  'marmot',
  'pika',
];

export function loadEntries(p: Paths): Entry[] {
  if (!existsSync(p.entries)) {
    throw new Error(
      `missing ${p.entries}: list every entry as {"slug", "model", "harness", "role"?, "status"?}`,
    );
  }
  const entries = readJson<Entry[]>(p.entries);
  if (!Array.isArray(entries)) throw new Error(`${p.entries} must be a JSON array`);
  const seen = new Set<string>();
  for (const e of entries) {
    if (!e || typeof e.slug !== 'string' || !e.slug) {
      throw new Error(`${p.entries}: every entry needs a string "slug"`);
    }
    if (seen.has(e.slug)) throw new Error(`${p.entries}: duplicate slug "${e.slug}"`);
    seen.add(e.slug);
  }
  return entries;
}

export function loadCodenames(p: Paths): Record<string, string> {
  return readJsonIfExists<Record<string, string>>(p.codenames) ?? {};
}

export function loadFamilies(p: Paths): Families | null {
  const raw = readJsonIfExists<unknown>(p.families);
  if (raw === null || raw === undefined) return null;
  if (!validateFamilies(raw)) {
    const why = (validateFamilies.errors ?? [])
      .map((e) => `${e.instancePath || '(root)'} ${e.message}`)
      .join('; ');
    throw new Error(`${p.families} is malformed: ${why}`);
  }
  const f = raw as Partial<Families>;
  return { judges: f.judges ?? {}, entries: f.entries ?? {} };
}

/** Assign codenames to slugs; existing assignments are never touched. */
export function assignCodenames(
  slugs: string[],
  existing: Record<string, string>,
  pick: (n: number) => number = (n) => randomInt(n),
): Record<string, string> {
  const out = { ...existing };
  const used = new Set(Object.values(out));
  const free = WORDS.filter((w) => !used.has(w));
  for (const slug of slugs) {
    if (out[slug]) continue;
    if (free.length === 0) throw new Error('codename pool exhausted');
    out[slug] = free.splice(pick(free.length), 1)[0];
  }
  return out;
}

export function runCodenames(p: Paths): Record<string, string> {
  const entries = loadEntries(p);
  const map = assignCodenames(
    entries.map((e) => e.slug),
    loadCodenames(p),
  );
  writeJson(p.codenames, map);
  return map;
}

/**
 * The gate list of a gates.json: the runner (`npm run gates`) writes an array of
 * `{ name, status, detail }`; an object map `{ name: bool | { pass } }` is accepted too.
 */
export function gateEntries(gates: unknown): [string, unknown][] {
  if (Array.isArray(gates)) {
    return gates
      .filter(
        (g): g is { name: string } => !!g && typeof (g as { name?: unknown }).name === 'string',
      )
      .map((g) => [g.name, g]);
  }
  if (gates && typeof gates === 'object') return Object.entries(gates);
  return [];
}

/** Gates summary from evidence/<codename>/gates.json: gate name -> passed. */
export function readGates(p: Paths, codename: string): Record<string, boolean | null> {
  const raw = readJsonIfExists<{ gates?: unknown }>(join(p.evidence, codename, 'gates.json'));
  const out: Record<string, boolean | null> = {};
  for (const [name, v] of gateEntries(raw?.gates)) {
    if (typeof v === 'boolean') out[name] = v;
    else if (v && typeof v === 'object') {
      const o = v as { pass?: unknown; passed?: unknown; status?: unknown };
      const flag = o.pass ?? o.passed;
      if (typeof flag === 'boolean') out[name] = flag;
      else if (o.status === 'pass') out[name] = true;
      else if (o.status === 'fail') out[name] = false;
      else out[name] = null; // skipped or unknown
    } else out[name] = null;
  }
  return out;
}

/** An entry is did-not-finish when listed so, or when `build` or `loads` failed. */
export function isDidNotFinish(p: Paths, entry: Entry, codename: string): boolean {
  if (entry.status === 'did-not-finish') return true;
  const gates = readGates(p, codename);
  return gates.build === false || gates.loads === false;
}
