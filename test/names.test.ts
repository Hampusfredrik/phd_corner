import { describe, expect, it } from 'vitest';
import { editDistance, fuzzyKey, matchName, nameKey } from '../src/lib/names.ts';

const tags = ["Parkinson's disease", 'Stroke', 'Sports injury', 'Primary care', 'Psychometrics', 'RCT', 'Qualitative', 'Neuroimaging', 'Systematic review'].map(
  (name, i) => ({ id: i + 1, name }),
);
const names = (r: { similar: { name: string }[] }) => r.similar.map((t) => t.name);

describe('name keys', () => {
  it('nameKey trims, collapses spaces and lower-cases', () => {
    expect(nameKey('  Primary   Care ')).toBe('primary care');
    expect(nameKey('ÅSA')).toBe('åsa');
  });
  it('fuzzyKey ignores case, punctuation, spaces and accents', () => {
    expect(fuzzyKey("Parkinson's disease")).toBe(fuzzyKey('parkinsons-disease'));
    expect(fuzzyKey('Parkinson\u2019s Disease')).toBe(fuzzyKey('PARKINSONS DISEASE'));
    expect(fuzzyKey('Café')).toBe(fuzzyKey('cafe'));
    expect(fuzzyKey('R.C.T.')).toBe('rct');
  });
  it('editDistance counts swapped neighbours as one edit', () => {
    expect(editDistance('stroke', 'storke')).toBe(1);
    expect(editDistance('abc', 'abc')).toBe(0);
    expect(editDistance('', 'abc')).toBe(3);
  });
});

describe('matchName', () => {
  it('finds the same tag written differently', () => {
    for (const input of ["parkinson's disease", 'Parkinsons disease', 'PARKINSONS-DISEASE', 'Parkinson\u2019s disease', 'r.c.t', ' rct ']) {
      expect(matchName(input, tags).exact, input).not.toBeNull();
    }
    expect(matchName('Parkinsons disease', tags).exact?.name).toBe("Parkinson's disease");
  });

  it('suggests close names for small typos', () => {
    expect(names(matchName('Storke', tags))).toEqual(['Stroke']);
    expect(names(matchName('Psychometric', tags))).toEqual(['Psychometrics']);
    expect(names(matchName('Neuro-imageing', tags))).toEqual(['Neuroimaging']);
    expect(names(matchName('Qualitive', tags))).toEqual(['Qualitative']);
    expect(names(matchName('Parkinson', tags))).toEqual(["Parkinson's disease"]);
    expect(names(matchName('Systematic reviews', tags))).toEqual(['Systematic review']);
  });

  it('does not suggest unrelated names', () => {
    for (const input of ['Dementia', 'Cohort study', 'Gait', 'MRI', 'Pain', 'Ageing']) {
      expect(matchName(input, tags), input).toEqual({ exact: null, similar: [] });
    }
  });

  it('short names need a closer match', () => {
    expect(names(matchName('RCTs', tags))).toEqual(['RCT']);
    expect(names(matchName('ABC', tags))).toEqual([]);
  });

  it('handles empty input and empty lists', () => {
    expect(matchName('  ', tags)).toEqual({ exact: null, similar: [] });
    expect(matchName('Stroke', [])).toEqual({ exact: null, similar: [] });
  });
});
