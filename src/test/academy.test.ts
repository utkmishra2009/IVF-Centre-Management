import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LESSONS } from '../modules/academy/lessons';
import { GLOSSARY_BY_KEY } from '../modules/academy/glossary';
import { SCENARIOS } from '../data/scenarios';
import { allTargets, buildFlow, LIBRARY, listFlows } from '../modules/academy/engine/flows';
import { generateDataset } from '../data/seed';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f: string) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(f) && !p.includes('/test/') ? [p] : [];
  });
}

describe('IVF Academy content', () => {
  it('has 25 lessons, each answering all 12 questions with 3–5 quiz questions', () => {
    expect(LESSONS.length).toBe(25);
    for (const l of LESSONS) {
      for (const k of ['what', 'why', 'how', 'when', 'who', 'department', 'module', 'output', 'next'] as const) expect(String(l[k]).length, `${l.id}.${k}`).toBeGreaterThan(5);
      expect(l.collected.length).toBeGreaterThan(0);
      expect(l.exceptions.length).toBeGreaterThan(0);
      expect(l.terms.length).toBeGreaterThan(0);
      for (const t of l.terms) expect(GLOSSARY_BY_KEY[t], `${l.id} term ${t}`).toBeTruthy();
      expect(l.quiz.length).toBeGreaterThanOrEqual(3);
      expect(l.quiz.length).toBeLessThanOrEqual(5);
      for (const q of l.quiz) expect(q.answer).toBeLessThan(q.options.length);
    }
  });

  it('glossary terms carry relevance, location and workflow', () => {
    for (const k of ['AMH', 'AFC', 'FSH', 'LH', 'E2', 'P4', 'Follicle', 'Oocyte', 'OPU', 'ICSI', 'IVF', '2PN', 'Blastocyst', 'Grading', 'Cryopreservation', 'FET', 'BetaHCG', 'Motility', 'Morphology', 'Endometrium']) {
      const g = GLOSSARY_BY_KEY[k];
      expect(g?.relevance, k).toBeTruthy();
      expect(g?.where, k).toBeTruthy();
    }
  });

  it('has 15 primary and 15 exception scenarios', () => {
    expect(SCENARIOS.filter((s) => s.kind === 'primary').length).toBe(15);
    expect(SCENARIOS.filter((s) => s.kind === 'exception').length).toBe(15);
  });
});

describe('guide engine configuration', () => {
  const data = generateDataset('2026-12-08');
  const ctx = { yy: '26', cycleKeys: JSON.parse(data.meta.find((m) => m.key === 'cycleKeys')!.value) as Record<string, string> };

  it('every flow builds, and every token resolves to a real record', () => {
    const { tutorials, roles } = listFlows();
    const ids = ['journey', ...tutorials.map((t) => t.id), ...roles.map((r) => r.id), ...SCENARIOS.map((s) => `scenario-${s.id}`), ...LIBRARY.map((l) => l.flowId)];
    const known = new Set([...data.couples.map((c) => c.id), ...data.cycles.map((c) => c.id), ...data.embryos.map((e) => e.id)]);
    for (const id of ids) {
      const f = buildFlow(id, ctx);
      expect(f, id).toBeTruthy();
      for (const s of f!.steps) {
        const text = `${s.route ?? ''} ${s.target ?? ''} ${s.body}`;
        expect(text, `${id}: unresolved token`).not.toMatch(/\{(couple|cycle|embryo):/);
        for (const m of text.match(/(CPL|CYC|EMB)-\d{2}-[\d-]+/g) ?? []) expect(known.has(m), `${id} references ${m}`).toBe(true);
      }
    }
    expect(buildFlow('journey', ctx)!.steps.length).toBe(23);
    expect(LIBRARY.length).toBe(18);
  });

  it('no tutorial points to a UI element that does not exist in the source', () => {
    const src = sourceFiles(join(__dirname, '..')).map((f) => readFileSync(f, 'utf8')).join('\n');
    const dynamic = (t: string) => t.startsWith('row-') || t.startsWith('nav-') || t.startsWith('tab-');
    const missing = allTargets().filter((t) => !dynamic(t) && !src.includes(`data-tour="${t}"`) && !src.includes(`'${t}'`));
    expect(missing).toEqual([]);
    for (const t of allTargets().filter((x) => x.startsWith('tab-'))) expect(src.includes(`key: '${t.slice(4)}'`), t).toBe(true);
  });
});
