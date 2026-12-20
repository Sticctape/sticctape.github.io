// /review/ (owner): approve, reject or edit creations before they go to the public gallery.
import { friendlyError } from '../lib/api';
import { creatorSpend, reviewBoard, reviewCreation, type OwnerCreation, type ReviewStatus, type SpecDrink } from '../lib/creator-api';
import { drinkCard } from '../lib/creator-ui';
import { $, $$, h, stateBlock, timeAgo, toast } from '../lib/dom';
import { getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';

const list = $('[data-rv-list]')!;
const spendEl = $('[data-rv-spend]')!;
const tabs = $('[data-rv-tabs]')!;
let status: ReviewStatus = 'pending';
let ctl: AbortController | null = null;

const isOwner = () => getSession()?.role === 'owner';

/** The creator's raw result, shaped like a spec drink for the shared card. */
function asSpec(c: OwnerCreation): SpecDrink {
  const r = c.result!;
  return {
    id: c.id, name: r.name, description: r.description ?? '', ingredients: r.ingredients ?? [], glass: r.glass ?? '',
    riffed_from: r.riffed_from ? { name: r.riffed_from.name, citation: r.riffed_from.citation } : null,
    method: r.method ?? '', garnish: r.garnish ?? '', house_prep: r.house_prep ?? [], why_it_works: r.why_it_works ?? '',
    changes: r.changes ?? [], also_influenced_by: r.also_influenced_by ?? null,
    notes_cited: (r.notes_cited ?? []).map((n: { citation: string }) => ({ citation: n.citation })), abv: r.abv ?? null,
  };
}

function meta(c: OwnerCreation) {
  const r: Record<string, any> = c.result ?? {};
  const warn = [...(r.warnings ?? []), ...Object.entries(r.screen_flags ?? {}).map(([k, v]) => `Screened ${k}: ${(v as string[]).join(', ')}`)];
  return h('div', { class: 'cr-review__meta' },
    h('span', {}, h('strong', {}, 'Brief: '), c.brief),
    h('span', {}, `${c.requester_name || 'Someone'} - ${timeAgo(c.created_at)} - ${c.mode === 'shelf' ? 'shelf' : 'dream'} mode`),
    h('span', {}, `${r.model ?? '?'} - ${r.cost_usd ? `$${Number(r.cost_usd).toFixed(3)}` : 'free'} - ${r.volume_oz ?? '?'} oz, ${r.sugar_g ?? '?'} g sugar / ${r.acid_g ?? '?'} g acid, parent distance ${r.parent_distance ?? '?'}`),
    ...warn.map(w => h('span', { class: 'cr-review__warn' }, w)),
  );
}

function item(c: OwnerCreation) {
  const r = c.result!;
  const name = h('input', { class: 'input', value: r.name, maxlength: '40', 'aria-label': 'Name' }) as HTMLInputElement;
  const desc = h('textarea', { class: 'textarea', maxlength: '220', 'aria-label': 'Description' }) as HTMLTextAreaElement;
  desc.value = r.description ?? '';
  const why = h('textarea', { class: 'textarea', maxlength: '700', 'aria-label': 'Why it works' }) as HTMLTextAreaElement;
  why.value = r.why_it_works ?? '';
  const edits = () => {
    const e: Record<string, string> = {};
    if (name.value.trim() && name.value.trim() !== r.name) e.name = name.value.trim();
    if (desc.value.trim() !== (r.description ?? '')) e.description = desc.value.trim();
    if (why.value.trim() !== (r.why_it_works ?? '')) e.why_it_works = why.value.trim();
    return Object.keys(e).length ? e : undefined;
  };
  const wrap = h('div', { class: 'cr-review__item' });
  const act = (action: 'approve' | 'reject' | 'pending', label: string, cls = 'btn') =>
    h('button', { class: cls, type: 'button', onclick: (async (ev: Event) => {
      const b = ev.currentTarget as HTMLButtonElement;
      b.disabled = true;
      try {
        await reviewCreation(c.id, action, action === 'approve' ? edits() : undefined);
        toast(action === 'approve' ? 'Approved - it is in the gallery' : action === 'reject' ? 'Rejected' : 'Moved back to waiting', 'success');
        wrap.remove();
        if (!list.children.length) list.replaceChildren(stateBlock('empty', 'Nothing here'));
      } catch (err) {
        toast(friendlyError(err), 'error');
        b.disabled = false;
      }
    }) as EventListener }, label);
  const editor = h('details', { class: 'cr-review__edit' }, h('summary', {}, 'Edit before approving'),
    h('div', { class: 'field' }, h('label', {}, 'Name'), name),
    h('div', { class: 'field' }, h('label', {}, 'Description'), desc),
    h('div', { class: 'field' }, h('label', {}, 'Why it works'), why));
  const actions = h('div', { class: 'cr-review__actions' },
    status !== 'approved' ? act('approve', 'Approve', 'btn btn--primary') : null,
    status !== 'rejected' ? act('reject', 'Reject', 'btn btn--danger') : null,
    status !== 'pending' ? act('pending', 'Back to waiting', 'btn btn--ghost') : null);
  wrap.append(meta(c), drinkCard(asSpec(c)));
  if (status !== 'approved') wrap.append(editor);
  wrap.append(actions);
  return wrap;
}

async function load() {
  if (!isOwner()) {
    list.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn({ then: () => void load() }) }));
    return;
  }
  ctl?.abort();
  ctl = new AbortController();
  list.replaceChildren(stateBlock('loading', 'Loading...'));
  creatorSpend().then(s => {
    spendEl.textContent = `Paid model spend: $${s.today_usd.toFixed(2)} today (cap $${s.daily_cap_usd}), $${s.month_usd.toFixed(2)} this month (cap $${s.monthly_cap_usd}). Default model: ${s.default_provider}.`;
  }).catch(() => { spendEl.textContent = ''; });
  try {
    const { items } = await reviewBoard(status, ctl.signal);
    const done = items.filter(i => i.result);
    list.replaceChildren(...(done.length ? done.map(item) : [stateBlock('empty', 'Nothing here')]));
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    list.replaceChildren(stateBlock('error', 'Could not load', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

tabs.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-rv]');
  if (!b) return;
  status = b.dataset.rv as ReviewStatus;
  for (const t of $$<HTMLButtonElement>('[data-rv]', tabs)) { t.setAttribute('aria-selected', String(t === b)); t.tabIndex = t === b ? 0 : -1; }
  void load();
});

onSessionChange(() => void load());
void load();
