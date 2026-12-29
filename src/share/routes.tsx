import type { Context, Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { t } from '../strings.ts';
import { parseInput } from '../lib/identifiers.ts';
import { feedPapers, findPaperByIds, getPaper, listPeople, listTags, type Paper, listGroups } from '../db/queries.ts';
import { lookupReference, type Identifier } from '../lookup/index.ts';
import { emptyReference } from '../lookup/types.ts';
import { checkForm, readForm, type CheckOptions, type FormBody, type ShareForm } from './form.ts';
import { addToPaper, fillMissing, savePaper } from './save.ts';
import { DuplicatePage, PreviewPage } from '../pages/share.tsx';
import { FeedPage } from '../pages/feed.tsx';

const messages: CheckOptions['messages'] = {
  person: t.share.errors.person,
  personTooLong: t.share.errors.personTooLong,
  personTaken: t.share.errors.personTaken,
  topic: t.share.errors.topic,
  note: t.share.errors.note,
  title: t.share.errors.title,
  tagTooLong: t.share.errors.tagTooLong,
};

function blankForm(): ShareForm {
  return { doi: null, pmid: null, title: '', person: '', newPerson: '', tagIds: [], newNames: { topic: '', method: '', type: '' }, confirmed: [], note: '' };
}

const DOI_SHAPE = /^10\.\d{4,9}\/\S+$/;

async function home(c: Context<AppEnv>, extra: { flash?: string; input?: string; error?: string; me?: number } = {}, status: 200 | 400 = 200) {
  const [papers, tags, people, groups] = await Promise.all([feedPapers(c.env.DB), listTags(c.env.DB), listPeople(c.env.DB), listGroups(c.env.DB)]);
  const feedToken = (c.env.FEED_TOKEN ?? '').length >= 32 ? c.env.FEED_TOKEN : null;
  return c.html(<FeedPage papers={papers} tags={tags} people={people} groups={groups} now={Date.now()} feedToken={feedToken} {...extra} />, status);
}

async function duplicatePage(c: Context<AppEnv>, paper: Paper, extra: { form?: ShareForm; errors?: Record<string, string>; suggestions?: Parameters<typeof DuplicatePage>[0]['suggestions']; flash?: string } = {}, status: 200 | 409 | 422 = 409) {
  const [people, tags] = await Promise.all([listPeople(c.env.DB), listTags(c.env.DB)]);
  const form = extra.form ?? { ...blankForm(), note: paper.note ?? '' };
  return c.html(<DuplicatePage paper={paper} form={form} people={people} tags={tags} errors={extra.errors} suggestions={extra.suggestions} flash={extra.flash} />, status);
}

function paperId(c: Context<AppEnv>): number | null {
  const id = Number(c.req.param('id'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function shareRoutes(app: Hono<AppEnv>): void {
  app.get('/', async (c) => {
    const saved = Number(c.req.query('saved'));
    const updated = c.req.query('updated');
    const me = Number(c.req.query('me'));
    const flash = saved ? t.share.saved : updated === 'none' ? t.share.nothingChanged : updated ? t.share.updated : c.req.query('looked') !== undefined ? t.paper.lookedUp(Number(c.req.query('looked'))) : undefined;
    return home(c, { flash, me: Number.isInteger(me) && me > 0 ? me : undefined });
  });

  // Step 1: paste → normalise → duplicate check → lookup → preview.
  app.post('/share', async (c) => {
    const body = await c.req.parseBody();
    const input = typeof body.input === 'string' ? body.input : '';
    const parsed = parseInput(input);
    if (!parsed.ok) {
      const error = parsed.reason === 'empty' ? t.share.errorEmpty : parsed.reason === 'pmc' ? t.share.errorPmc : t.share.errorUnrecognised;
      return home(c, { input, error }, 400);
    }
    const id: Identifier = parsed.kind === 'doi' ? { doi: parsed.doi } : { pmid: parsed.pmid };
    const before = await findPaperByIds(c.env.DB, 'doi' in id ? id.doi : null, 'pmid' in id ? id.pmid : null);
    if (before) return duplicatePage(c, before);

    const contact = c.env.CONTACT_EMAIL?.trim();
    let result;
    if (contact) {
      result = await lookupReference(c.env.DB, contact, id);
    } else {
      console.error('CONTACT_EMAIL is not set: external lookups are switched off');
      const ref = emptyReference();
      if ('doi' in id) ref.doi = id.doi;
      else ref.pmid = id.pmid;
      result = { ref, failed: [], notFound: false };
    }
    if ('pmid' in id && result.notFound) return home(c, { input, error: t.share.errorPmidNotFound }, 400);
    const after = await findPaperByIds(c.env.DB, result.ref.doi, result.ref.pmid);
    if (after) return duplicatePage(c, after);

    const [people, tags] = await Promise.all([listPeople(c.env.DB), listTags(c.env.DB)]);
    return c.html(
      <PreviewPage ref_={result.ref} failed={result.failed} notFound={result.notFound} noContact={!contact} form={blankForm()} people={people} tags={tags} />,
    );
  });

  // Step 2: check the choices and save.
  app.post('/share/save', async (c) => {
    const form = readForm((await c.req.parseBody({ all: true })) as FormBody);
    if (form.doi && !DOI_SHAPE.test(form.doi)) form.doi = null;
    if (!form.doi && !form.pmid) return home(c, { error: t.share.errors.identifiers }, 400);

    const dup = await findPaperByIds(c.env.DB, form.doi, form.pmid);
    if (dup) return duplicatePage(c, dup);

    // Metadata comes from the server's own lookup cache, not from the form.
    const id: Identifier = form.doi ? { doi: form.doi } : { pmid: form.pmid! };
    const { ref } = await lookupReference(c.env.DB, c.env.CONTACT_EMAIL ?? '', id, { offline: true });
    if (!ref.doi && !ref.pmid) ref.pmid = form.pmid;

    const [people, tags] = await Promise.all([listPeople(c.env.DB), listTags(c.env.DB)]);
    const checked = checkForm(form, { people, tags, requireTopic: true, requireTitle: !ref.title, messages });
    if (!checked.ok) {
      return c.html(
        <PreviewPage ref_={ref} failed={[]} notFound={false} form={form} people={people} tags={tags} errors={checked.errors} suggestions={checked.suggestions} />,
        422,
      );
    }
    const saved = await savePaper(c.env.DB, checked.plan, ref);
    if (!saved.ok) {
      const existing = await findPaperByIds(c.env.DB, ref.doi, ref.pmid);
      if (existing) return duplicatePage(c, existing);
      return home(c, { error: t.share.errors.identifiers }, 400);
    }
    const paper = await getPaper(c.env.DB, saved.id);
    return c.redirect(`/?saved=${saved.id}${paper?.added_by ? `&me=${paper.added_by}` : ''}#paper-${saved.id}`, 303);
  });

  // An already shared paper: add tags or change the note.
  app.post('/papers/:id/add', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const form = readForm((await c.req.parseBody({ all: true })) as FormBody);
    const [people, tags] = await Promise.all([listPeople(c.env.DB), listTags(c.env.DB)]);
    const checked = checkForm(form, { people, tags, requireTopic: false, requireTitle: false, messages });
    if (!checked.ok) return duplicatePage(c, paper, { form, errors: checked.errors, suggestions: checked.suggestions }, 422);
    const changes = await addToPaper(c.env.DB, paper.id, checked.plan, paper.note, paper.tags.map((x) => x.id));
    const who = 'id' in checked.plan.person ? checked.plan.person.id : (await listPeople(c.env.DB)).find((p) => p.name === (checked.plan.person as { newName: string }).newName)?.id;
    return c.redirect(`/?updated=${changes ? paper.id : 'none'}${who ? `&me=${who}` : ''}#paper-${paper.id}`, 303);
  });

  // Look a saved paper up again, filling in what is still missing (after a timeout, say).
  app.post('/papers/:id/lookup', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const contact = c.env.CONTACT_EMAIL?.trim();
    if (!contact) return home(c, { error: t.share.noContact }, 400);
    const { ref } = await lookupReference(c.env.DB, contact, paper.doi ? { doi: paper.doi } : { pmid: paper.pmid! });
    const changed = await fillMissing(c.env.DB, paper.id, paper, ref);
    const fromPaperPage = (await c.req.parseBody()).back === 'paper';
    return c.redirect(fromPaperPage ? `/papers/${paper.id}?looked=${changed.length}` : `/?looked=${changed.length}#paper-${paper.id}`, 303);
  });
}
