import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { indexDomain } from './data';
import { computeStats, buildBadges, sectorChallenges, dailyChallenge, BAR_XP, dayKey } from './game';

const bars = JSON.parse(readFileSync('public/data/bars.json', 'utf8')).places;
const idx = indexDomain(JSON.parse(readFileSync('public/data/domain.json', 'utf8')), bars);

describe('tournée des bars', () => {
  it('liste officielle : 53 lieux dans les 4 villages, coordonnées sur le domaine', () => {
    expect(idx.bars.length).toBe(53);
    expect(new Set(idx.bars.map((b) => b.village))).toEqual(new Set(['Arc 1600', 'Arc 1800', 'Arc 1950', 'Arc 2000']));
    for (const b of idx.bars) { expect(b.lat).toBeGreaterThan(45.54); expect(b.lat).toBeLessThan(45.61); expect(b.url).toMatch(/^https:\/\/www\.lesarcs\.com\//); }
    expect(new Set(idx.bars.map((b) => b.id)).size).toBe(idx.bars.length);
  });
  it('XP au premier verre seulement, joker compris ; stats par catégorie et village', () => {
    const [a, s2] = [idx.bars.find((b) => b.cat === 'altitude')!, idx.bars.find((b) => b.cat === 'station')!];
    const base = computeStats(idx, []).xp;
    const st = computeStats(idx, [], [{ id: a.id, t: 1, kind: 'wine', gps: true }, { id: a.id, t: 2, kind: 'beer', gps: true }, { id: s2.id, t: 3, kind: 'soft', gps: false }]);
    expect(st.xp - base).toBe(BAR_XP.altitude + BAR_XP.station);
    expect(st.tour.done.size).toBe(2);
    expect(st.tour.kinds).toEqual({ beer: 1, wine: 1, soft: 1 });
    expect(st.tour.cat.altitude.done).toBe(1);
    expect(st.tour.villages.get(a.village)!.done).toBeGreaterThanOrEqual(1);
  });
  it('badges et défis de la tournée', () => {
    const b = buildBadges(idx);
    const s = computeStats(idx, [], idx.bars.map((x, k) => ({ id: x.id, t: k, kind: 'beer' as const, gps: true })));
    for (const id of ['bar1', 'beer1', 'bar10', 'barvillages', 'baralt', 'barall', 'barhigh']) expect(b.find((x) => x.id === id)!.test(s, idx)).toBe(true);
    expect(b.find((x) => x.id === 'wine1')!.test(s, idx)).toBe(false);
    const ch = sectorChallenges(idx).filter((c) => c.bar);
    expect(ch.length).toBe(5);
    for (const c of ch) { const p = c.progress(s); expect(p.cur).toBe(p.max); }
    // le défi du jour reste déterministe
    expect(dailyChallenge(idx, '2026-12-27').title).toBe(dailyChallenge(idx, '2026-12-27').title);
    expect(dayKey(0)).toMatch(/^\d{4}-/);
  });
});
