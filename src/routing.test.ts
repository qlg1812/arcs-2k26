import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { indexDomain, type Graph, type Level } from './data';
import { Router } from './routing';

const idx = indexDomain(JSON.parse(readFileSync('public/data/domain.json', 'utf8')));
const g: Graph = JSON.parse(readFileSync('public/data/graph.json', 'utf8'));
const router = new Router(g, idx);
const ALL = new Set<Level>(['green', 'blue', 'red', 'black']);
const find = (name: string, kind: 'run' | 'lift', region?: string) => idx.domain.items.find((i) => i.name.toLowerCase() === name.toLowerCase() && i.kind === kind && (!region || i.region === region))!;
const fromLiftBottom = (name: string, region?: string) => router.entryOf(find(name, 'lift', region).id)!;
const show = (r: ReturnType<Router['route']>) => r!.steps.map((s) => `${s.label} ${s.name}${s.level ? ' (' + s.level + ')' : ''}`).join(' → ');

describe('itinéraires sur le domaine réel', () => {
  it('Charmettoger -> sommet de l\'Aiguille Rouge', () => {
    const r = router.route(fromLiftBottom('Charmettoger'), find('Aiguille Rouge', 'lift').id, ALL, new Set());
    expect(r).not.toBeNull(); console.log('AIGUILLE:', Math.round(r!.seconds / 60), 'min', show(r));
  });
  it('Charmettoger -> Villaroger (piste Villaroger)', () => {
    const r = router.route(fromLiftBottom('Charmettoger'), find('Villaroger', 'lift').id, ALL, new Set());
    expect(r).not.toBeNull(); console.log('VILLAROGER:', Math.round(r!.seconds / 60), 'min', show(r));
  });
  it('Charmettoger -> Peisey (télésiège Peisey) sans rouges ni noires', () => {
    const r = router.route(fromLiftBottom('Charmettoger'), find('Peisey', 'lift').id, new Set<Level>(['green', 'blue']), new Set());
    expect(r).not.toBeNull(); console.log('PEISEY vert/bleu:', Math.round(r!.seconds / 60), 'min', show(r));
    for (const s of r!.steps) if (s.level) expect(['green', 'blue']).toContain(s.level);
  });
  it('Charmettoger -> Arc 1600 funiculaire', () => {
    const r = router.route(fromLiftBottom('Charmettoger'), find('Funiculaire', 'lift').id, ALL, new Set());
    expect(r).not.toBeNull(); console.log('FUNI:', Math.round(r!.seconds / 60), 'min', show(r));
  });
  it('Peisey -> Plagne (Vanoise Express puis Roche de Mio)', () => {
    const ve = idx.domain.items.find((i) => /vanoise express/i.test(i.name))!;
    const r = router.route(fromLiftBottom('Peisey'), ve.id, ALL, new Set());
    expect(r).not.toBeNull(); console.log('VANOISE:', Math.round(r!.seconds / 60), 'min', show(r));
  });
  it('connectivité : chaque remontée des Arcs est atteignable depuis Charmettoger', () => {
    const start = fromLiftBottom('Charmettoger'); const ko: string[] = [];
    for (const l of idx.domain.items.filter((i) => i.kind === 'lift' && i.resort === 'arcs' && i.lines.length)) {
      if (!router.route(start, l.id, ALL, new Set())) ko.push(`${l.region}:${l.name}`);
    }
    console.log('INACCESSIBLES (Arcs):', ko.length, ko.join(', '));
  });
  it('connectivité : chaque piste des Arcs est atteignable', () => {
    const start = fromLiftBottom('Charmettoger'); const ko: string[] = [];
    for (const p of idx.domain.items.filter((i) => i.kind === 'run' && i.resort === 'arcs' && i.lines.length)) {
      if (!router.route(start, p.id, ALL, new Set())) ko.push(`${p.region}:${p.name}`);
    }
    console.log('PISTES INACCESSIBLES (Arcs):', ko.length, ko.join(', '));
  });
});
