import { describe, expect, it } from 'vitest';
import { arcOf, aspectOf, bearing, normDeg, onBoard, stepFrom, turnHeading } from './geometry';
import { armourFor } from './combat';
import { game, place } from './testkit';

const at = (heading: number) => ({ x: 30, y: 20, heading });

describe('headings and steps (RULES 1.3)', () => {
  it('0 points up, 90 right, steps are 1 unit', () => {
    expect(stepFrom(10, 10, 0)).toEqual({ x: 10, y: 9 });
    expect(stepFrom(10, 10, 90)).toEqual({ x: 11, y: 10 });
    expect(stepFrom(10, 10, 180)).toEqual({ x: 10, y: 11 });
    expect(stepFrom(10, 10, 270)).toEqual({ x: 9, y: 10 });
    const d = stepFrom(10, 10, 45);
    expect(d.x).toBeCloseTo(10.7071, 4);
    expect(d.y).toBeCloseTo(9.2929, 4);
  });

  it('turns are 45° and normalise to [0, 360)', () => {
    expect(turnHeading(0, 'port')).toBe(315);
    expect(turnHeading(315, 'starboard')).toBe(0);
    expect(normDeg(-45)).toBe(315);
  });

  it('board is 60 x 40 with the edge included', () => {
    expect(onBoard(0, 0)).toBe(true);
    expect(onBoard(60, 40)).toBe(true);
    expect(onBoard(60.5, 20)).toBe(false);
    expect(onBoard(10, -0.1)).toBe(false);
  });
});

describe('arcs (RULES 1.5)', () => {
  it('bearing uses 0 = up, clockwise', () => {
    expect(bearing(0, 0, 0, -5)).toBe(0);
    expect(bearing(0, 0, 5, 0)).toBe(90);
    expect(bearing(0, 0, 0, 5)).toBe(180);
    expect(bearing(0, 0, -5, 0)).toBe(270);
  });

  it('classifies the four quadrants for heading 0', () => {
    expect(arcOf(at(0), 30, 10)).toBe('prow');
    expect(arcOf(at(0), 40, 20)).toBe('starboard');
    expect(arcOf(at(0), 30, 30)).toBe('aft');
    expect(arcOf(at(0), 20, 20)).toBe('port');
  });

  it('exact 45/315 lines are prow, 135/225 lines are aft', () => {
    expect(arcOf(at(0), 35, 15)).toBe('prow'); // r = 45
    expect(arcOf(at(0), 25, 15)).toBe('prow'); // r = 315
    expect(arcOf(at(0), 35, 25)).toBe('aft'); // r = 135
    expect(arcOf(at(0), 25, 25)).toBe('aft'); // r = 225
    expect(arcOf(at(0), 35.01, 15)).toBe('starboard');
  });

  it('is relative to heading', () => {
    expect(arcOf(at(90), 40, 20)).toBe('prow');
    expect(arcOf(at(90), 30, 10)).toBe('port');
    expect(arcOf(at(270), 40, 20)).toBe('aft');
    expect(arcOf(at(45), 40, 20)).toBe('prow'); // r = 45, boundary
  });

  it('coincident centres are in the prow arc', () => {
    expect(arcOf(at(180), 30, 20)).toBe('prow');
  });
});

describe('aspect and armour (RULES 1.6)', () => {
  it('maps the target arc containing the shooter to aspect and armour', () => {
    const s = game();
    const target = place(s, 'tra-cr', 30, 20, 0); // Severance: prow 5, flank 5, aft 4
    const imp = place(s, 'imp-cr', 48, 20, 0);
    expect(aspectOf(target, imp)).toBe('abeam');
    const bs = place(s, 'imp-bs', 30, 30, 0);
    expect(aspectOf(target, bs)).toBe('away');
    expect(armourFor(target, 'away')).toBe(4);
    const esc = place(s, 'imp-esc', 30, 5, 0);
    expect(aspectOf(target, esc)).toBe('closing');
    expect(armourFor(target, 'closing')).toBe(5);
    const dom = place(s, 'imp-cr', 30, 20, 0);
    expect(armourFor(dom, 'closing')).toBe(6);
    expect(armourFor(dom, 'abeam')).toBe(5);
    expect(armourFor(dom, 'away')).toBe(4);
  });
});
