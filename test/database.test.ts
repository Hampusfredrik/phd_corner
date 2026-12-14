import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('database migrations', () => {
  it('seeds exactly the eight starting tags, with colours for both themes', async () => {
    const { results } = await env.DB.prepare('SELECT name, kind, colour_light, colour_dark FROM tags ORDER BY id').all<{ name: string; kind: string; colour_light: string; colour_dark: string }>();
    expect(results).toHaveLength(8);
    expect(results.filter((r) => r.kind === 'topic').map((r) => r.name)).toEqual([
      "Parkinson's disease", 'Stroke', 'Sports injury', 'Primary care',
    ]);
    expect(results.filter((r) => r.kind === 'method').map((r) => r.name)).toEqual([
      'Psychometrics', 'RCT', 'Qualitative', 'Neuroimaging',
    ]);
    for (const r of results) {
      expect(r.colour_light).toMatch(/^#[0-9A-F]{6}$/);
      expect(r.colour_dark).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('seeds no papers or people', async () => {
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM papers').first())?.n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM people').first())?.n).toBe(0);
  });

  it('refuses a duplicate tag of the same kind, but allows the same name in another kind', async () => {
    await expect(
      env.DB.prepare("INSERT INTO tags (name, name_key, kind) VALUES ('rct', 'rct', 'method')").run(),
    ).rejects.toThrow(/UNIQUE/);
    await env.DB.prepare("INSERT INTO tags (name, name_key, kind) VALUES ('RCT', 'rct', 'type')").run();
  });

  it('refuses a note longer than 280 characters and a paper with neither DOI nor PMID', async () => {
    await expect(
      env.DB.prepare("INSERT INTO papers (doi, title, note) VALUES ('10.1/x', 't', ?1)").bind('x'.repeat(281)).run(),
    ).rejects.toThrow(/CHECK/);
    await expect(env.DB.prepare("INSERT INTO papers (title) VALUES ('t')").run()).rejects.toThrow(/CHECK/);
  });

  it('enforces foreign keys', async () => {
    await expect(
      env.DB.prepare("INSERT INTO papers (doi, title, added_by) VALUES ('10.1/y', 't', 9999)").run(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });
});
