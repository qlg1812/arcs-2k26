import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { indexDomain } from './data';
import { computeStats, xpFor, dailyChallenge, buildBadges, levelFromXp, sectorChallenges } from './game';
import { encodeDone, decodeDone, encodeCard, decodeCard } from './share';

const idx = indexDomain(JSON.parse(readFileSync('public/data/domain.json', 'utf8')));
const arcs = idx.domain.items.filter((i) => i.resort === 'arcs');

describe('données officielles', () => {
  it('Les Arcs : 52 remontées et 115 pistes (14 vertes, 49 bleues, 35 rouges, 17 noires)', () => {
    expect(arcs.filter((i) => i.kind === 'lift').length).toBe(52);
    const runs = arcs.filter((i) => i.kind === 'run');
    expect(runs.length).toBe(115);
    const c = (l: string) => runs.filter((r) => r.level === l).length;
    expect([c('green'), c('blue'), c('red'), c('black')]).toEqual([14, 49, 35, 17]);
  });
  it('La Plagne : 9 vertes, 78 bleues, 33 rouges, 19 noires', () => {
    const runs = idx.domain.items.filter((i) => i.resort === 'plagne' && i.kind === 'run');
    const c = (l: string) => runs.filter((r) => r.level === l).length;
    expect([c('green'), c('blue'), c('red'), c('black')]).toEqual([9, 78, 33, 19]);
  });
});

describe('jeu', () => {
  it('XP : une noire rapporte plus qu\'une verte', () => {
    const g = arcs.find((i) => i.level === 'green')!, b = arcs.find((i) => i.level === 'black')!;
    expect(xpFor(b)).toBeGreaterThan(xpFor(g));
  });
  it('statistiques et 100 % des Arcs', () => {
    const t = Date.parse('2026-12-27T10:00:00');
    const s = computeStats(idx, arcs.map((i, k) => ({ id: i.id, t: t + k * 1000 })));
    expect(s.arcs.pct).toBe(100); expect(s.plagne.unlocked).toBe(false);
    const badges = buildBadges(idx).filter((b) => b.test(s, idx)).map((b) => b.id);
    expect(badges).toContain('arcs100'); expect(badges).toContain('allblack'); expect(badges).toContain('tour');
    expect(levelFromXp(s.xp).level).toBeGreaterThan(5);
  });
  it('une répétition ne donne que peu d\'XP', () => {
    const p = arcs.find((i) => i.kind === 'run')!;
    const one = computeStats(idx, [{ id: p.id, t: 1 }]).xp, two = computeStats(idx, [{ id: p.id, t: 1 }, { id: p.id, t: 2 }]).xp;
    expect(two - one).toBe(2);
  });
  it('défi du jour identique pour tous et différent selon les jours', () => {
    expect(dailyChallenge(idx, '2026-12-27').title).toBe(dailyChallenge(idx, '2026-12-27').title);
    const titles = new Set(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map((d) => dailyChallenge(idx, d).title));
    expect(titles.size).toBeGreaterThan(3);
  });
  it('défis de secteur générés pour chaque secteur des Arcs', () => {
    const c = sectorChallenges(idx);
    for (const r of ['arc1600', 'arc1800', 'arc2000', 'peisey', 'villaroger']) expect(c.some((x) => x.region === r)).toBe(true);
  });
});

describe('échange QR', () => {
  it('aller-retour sans perte', () => {
    const done = new Set(idx.domain.items.filter((_, k) => k % 3 === 0).map((i) => i.id));
    expect(new Set(decodeDone(idx, encodeDone(idx, done)))).toEqual(done);
    const card = encodeCard(idx, { id: 'abc', name: 'Lou|ise', emoji: '🦊', color: '#fff', allowed: [] }, done, 1234);
    expect(card.length).toBeLessThan(200);
    const f = decodeCard(idx, card)!;
    expect(f.name).toBe('Lou ise'); expect(f.xp).toBe(1234); expect(new Set(f.done)).toEqual(done);
  });
});
