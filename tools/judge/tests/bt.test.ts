import { describe, expect, it } from 'vitest';
import { buildWins, fitBT, fitWithInterval, toRating } from '../src/bt';
import { buildBoard } from '../src/rate';
import { generateSynthetic, trueRatings } from '../src/synth';
import { agentBoard, trueOrder } from './helpers';

describe('Bradley-Terry fit', () => {
  it('recovers the true order on synthetic data', () => {
    const strengths = [3, 2, 1, 0, -1, -2, -3, -4];
    const s = generateSynthetic({ n: 8, seed: 'order', repeats: 4, strengths, floorCount: 2 });
    const board = agentBoard(s);
    expect(board.overall.map((r) => r.codename)).toEqual(trueOrder(s));
  });

  it('is centred on 1000 and ordered by strength', () => {
    const s = generateSynthetic({ n: 6, seed: 'centre', repeats: 3 });
    const rows = agentBoard(s).overall;
    const mean = rows.reduce((t, r) => t + r.rating, 0) / rows.length;
    // the phantom opponent shrinks slightly, so the mean of log strengths stays at zero
    expect(mean).toBeGreaterThan(990);
    expect(mean).toBeLessThan(1010);
    expect(rows[0].rating).toBeGreaterThan(rows[rows.length - 1].rating);
  });

  it('counts a tie as half a win each way', () => {
    const w = buildWins(2, [{ i: 0, j: 1, score: 0.5 }]);
    expect(w).toEqual([
      [0, 0.5],
      [0.5, 0],
    ]);
    const fit = fitBT(w);
    expect(fit[0]).toBeCloseTo(fit[1], 9);
    expect(toRating(fit[0])).toBeCloseTo(1000, 6);
    // a decisive win moves the ratings apart, a tie does not
    const won = fitBT(buildWins(2, [{ i: 0, j: 1, score: 1 }]));
    expect(won[0]).toBeGreaterThan(won[1]);
  });

  it('keeps an entry that lost every game finite', () => {
    const games = Array.from({ length: 12 }, () => ({ i: 0, j: 1, score: 1 }));
    const fit = fitBT(buildWins(2, games));
    expect(Number.isFinite(fit[0])).toBe(true);
    expect(Number.isFinite(fit[1])).toBe(true);
  });

  it('gives a 95% interval that covers the true rating at roughly the nominal rate', () => {
    let covered = 0;
    let total = 0;
    for (let rep = 0; rep < 40; rep++) {
      const s = generateSynthetic({ n: 6, seed: `cover-${rep}`, repeats: 3 });
      const truth = trueRatings(s.truth);
      for (const row of buildBoard('agent', s.comparisons, `b-${rep}`, 200).overall) {
        total++;
        if (row.low <= truth[row.codename] && truth[row.codename] <= row.high) covered++;
      }
    }
    const rate = covered / total;
    expect(rate).toBeGreaterThan(0.85);
    expect(rate).toBeLessThan(0.995);
  });

  it('is deterministic for a seed and wider for fewer verdicts', () => {
    const small = generateSynthetic({ n: 5, seed: 'width', repeats: 1 });
    const large = generateSynthetic({ n: 5, seed: 'width', repeats: 6 });
    const width = (comps: typeof small.comparisons): number => {
      const rows = buildBoard('agent', comps, 'w', 200).overall;
      return rows.reduce((t, r) => t + (r.high - r.low), 0) / rows.length;
    };
    expect(width(small.comparisons)).toBeGreaterThan(width(large.comparisons));
    expect(buildBoard('agent', small.comparisons, 'w', 50)).toEqual(
      buildBoard('agent', small.comparisons, 'w', 50),
    );
  });

  it('reports intervals that overlap as not separated', () => {
    const s = generateSynthetic({
      n: 5,
      seed: 'overlap',
      repeats: 1,
      strengths: [0.2, 0.1, 0, -0.1, -0.2],
    });
    const rows = buildBoard('agent', s.comparisons, 'o', 200).overall;
    expect(rows[0].notSeparatedWith.length).toBeGreaterThan(0);
    for (const r of rows) {
      for (const other of r.notSeparatedWith) {
        expect(rows.find((x) => x.codename === other)?.notSeparatedWith).toContain(r.codename);
      }
    }
  });

  it('handles a fit with no games', () => {
    const iv = fitWithInterval(3, [], () => 0.5, 10);
    expect(iv.map((x) => x.rating)).toEqual([1000, 1000, 1000]);
  });
});
