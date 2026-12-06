import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FLEETS_PATH = path.join(ROOT, 'rules', 'fleets.json');
const SCHEMA_PATH = path.join(ROOT, 'rules', 'fleets.schema.json');

interface ShipClass {
  id: string;
  faction: 'imperial' | 'traitor';
  points: number;
}

interface FleetUnit {
  id: string;
  classId: string;
  x: number;
  y: number;
}

interface FleetPreset {
  faction: 'imperial' | 'traitor';
  flagship: string;
  units: FleetUnit[];
}

interface FleetsDoc {
  license: string;
  board: { width: number; height: number };
  classes: ShipClass[];
  fleets: FleetPreset[];
}

describe('Void War fleets data validation', () => {
  it('conforms to rules/fleets.schema.json and preserves fleet invariants', async () => {
    const [schemaRaw, dataRaw] = await Promise.all([
      readFile(SCHEMA_PATH, 'utf8'),
      readFile(FLEETS_PATH, 'utf8'),
    ]);
    const schema = JSON.parse(schemaRaw) as Record<string, unknown>;
    const data = JSON.parse(dataRaw) as FleetsDoc;

    const ajv = new Ajv({ allErrors: true, strict: false });
    addFormats(ajv);
    const validate = ajv.compile(schema);
    const ok = validate(data);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);

    expect(data.license).toBe('CC-BY-4.0');

    const classById = new Map(data.classes.map((c) => [c.id, c]));
    expect(classById.size).toBe(data.classes.length);

    const seenUnitIds = new Set<string>();
    const totals = new Map<string, number>();

    for (const fleet of data.fleets) {
      let sum = 0;
      const fleetUnitIds = new Set<string>();
      for (const unit of fleet.units) {
        expect(seenUnitIds.has(unit.id)).toBe(false);
        seenUnitIds.add(unit.id);
        fleetUnitIds.add(unit.id);

        const shipClass = classById.get(unit.classId);
        expect(shipClass, `unknown classId ${unit.classId}`).toBeDefined();
        expect(shipClass?.faction).toBe(fleet.faction);
        sum += shipClass?.points ?? 0;

        expect(unit.x).toBeGreaterThan(0);
        expect(unit.x).toBeLessThan(data.board.width);
        expect(unit.y).toBeGreaterThan(0);
        expect(unit.y).toBeLessThan(data.board.height);
      }
      expect(fleetUnitIds.has(fleet.flagship)).toBe(true);
      expect(sum).toBeGreaterThan(0);
      totals.set(fleet.faction, sum);
    }

    const imperialTotal = totals.get('imperial') ?? 0;
    const traitorTotal = totals.get('traitor') ?? 0;
    expect(imperialTotal).toBeGreaterThan(0);
    expect(traitorTotal).toBeGreaterThan(0);
    expect(Math.abs(imperialTotal - traitorTotal)).toBeLessThanOrEqual(10);
  });
});
