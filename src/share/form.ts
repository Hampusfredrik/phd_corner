import { cleanName, fuzzyKey, matchName } from '../lib/names.ts';
import { TAG_KINDS, type Person, type Tag, type TagKind } from '../db/queries.ts';

export const NOTE_MAX = 280;
export const NAME_MAX = 40;
export const TITLE_MAX = 500;

/** Everything the share (and "add to existing paper") form sends back. */
export interface ShareForm {
  doi: string | null;
  pmid: string | null;
  title: string;
  person: string; // a person's id, "new", or ""
  newPerson: string;
  tagIds: number[];
  newNames: Record<TagKind, string>;
  confirmed: string[]; // "kind:fuzzyKey" of new tag names the poster chose to create anyway
  note: string;
}

export type FormBody = Record<string, string | File | (string | File)[]>;

function str(v: unknown): string {
  if (Array.isArray(v)) return str(v[0]);
  return typeof v === 'string' ? v : '';
}

function strs(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return typeof v === 'string' ? [v] : [];
}

export function readForm(body: FormBody): ShareForm {
  const form: ShareForm = {
    doi: str(body.doi).trim().toLowerCase() || null,
    pmid: /^\d{1,9}$/.test(str(body.pmid).trim()) ? str(body.pmid).trim() : null,
    title: str(body.title).trim().replace(/\s+/g, ' '),
    person: str(body.person).trim(),
    newPerson: cleanName(str(body.new_person)),
    tagIds: [...new Set(strs(body.tag).map(Number).filter((n) => Number.isInteger(n) && n > 0))],
    newNames: { topic: str(body.new_topic), method: str(body.new_method), type: str(body.new_type) },
    confirmed: strs(body.confirmed),
    note: str(body.note).trim(),
  };
  applyResolve(form, str(body.resolve));
  return form;
}

export function splitNames(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(',')) {
    const name = cleanName(raw);
    const key = fuzzyKey(name);
    if (!name || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** "use:<kind>:<tagId>:<name>" picks an existing tag instead; "new:<kind>:<name>" confirms a new one. */
function applyResolve(form: ShareForm, resolve: string): void {
  const m = resolve.match(/^(use|new):(topic|method|type):(?:(\d+):)?(.*)$/s);
  if (!m) return;
  const kind = m[2] as TagKind;
  const key = fuzzyKey(m[4] ?? '');
  if (m[1] === 'use' && m[3]) {
    form.newNames[kind] = splitNames(form.newNames[kind]).filter((n) => fuzzyKey(n) !== key).join(', ');
    form.tagIds = [...new Set([...form.tagIds, Number(m[3])])];
  } else if (m[1] === 'new') {
    form.confirmed = [...new Set([...form.confirmed, `${kind}:${key}`])];
  }
}

export interface Suggestion {
  kind: TagKind;
  name: string;
  similar: Tag[];
}

export interface Plan {
  person: { id: number } | { newName: string };
  tagIds: number[];
  newTags: { kind: TagKind; name: string }[];
  title: string | null;
  note: string | null;
}

export type Checked =
  | { ok: true; plan: Plan }
  | { ok: false; errors: Partial<Record<'person' | 'topic' | 'note' | 'title' | 'tags', string>>; suggestions: Suggestion[] };

export interface CheckOptions {
  people: Person[];
  tags: Tag[];
  /** Saving a new paper needs a topic, and a title when the lookup found none. */
  requireTopic: boolean;
  requireTitle: boolean;
  messages: { person: string; personTooLong: string; personTaken: (name: string) => string; topic: string; note: string; title: string; tagTooLong: string };
}

export function checkForm(form: ShareForm, o: CheckOptions): Checked {
  const errors: Partial<Record<'person' | 'topic' | 'note' | 'title' | 'tags', string>> = {};
  const suggestions: Suggestion[] = [];

  let person: Plan['person'] | null = null;
  if (form.person === 'new') {
    if (!form.newPerson) errors.person = o.messages.person;
    else if (form.newPerson.length > NAME_MAX) errors.person = o.messages.personTooLong;
    else {
      // The same name written differently (case, accents, punctuation) counts as taken.
      const same = o.people.find((p) => fuzzyKey(p.name) === fuzzyKey(form.newPerson));
      if (same) errors.person = o.messages.personTaken(same.name);
      else person = { newName: form.newPerson };
    }
  } else {
    const p = o.people.find((x) => String(x.id) === form.person);
    if (p) person = { id: p.id };
    else errors.person = o.messages.person;
  }

  const known = new Map(o.tags.map((t) => [t.id, t]));
  const tagIds = new Set(form.tagIds.filter((id) => known.has(id)));
  const newTags: Plan['newTags'] = [];
  for (const kind of TAG_KINDS) {
    const ofKind = o.tags.filter((t) => t.kind === kind);
    for (const name of splitNames(form.newNames[kind])) {
      if (name.length > NAME_MAX) {
        errors.tags = o.messages.tagTooLong;
        continue;
      }
      const { exact, similar } = matchName(name, ofKind);
      if (exact) tagIds.add(exact.id);
      else if (similar.length && !form.confirmed.includes(`${kind}:${fuzzyKey(name)}`)) suggestions.push({ kind, name, similar });
      else newTags.push({ kind, name });
    }
  }

  const hasTopic = [...tagIds].some((id) => known.get(id)?.kind === 'topic') || newTags.some((t) => t.kind === 'topic');
  const suggestedTopic = suggestions.some((s) => s.kind === 'topic');
  if (o.requireTopic && !hasTopic && !suggestedTopic) errors.topic = o.messages.topic;
  if ([...form.note].length > NOTE_MAX) errors.note = o.messages.note;
  if (o.requireTitle && (!form.title || form.title.length > TITLE_MAX)) errors.title = o.messages.title;

  if (!person || Object.keys(errors).length || suggestions.length) return { ok: false, errors, suggestions };
  return {
    ok: true,
    plan: { person, tagIds: [...tagIds], newTags, title: form.title || null, note: form.note || null },
  };
}
