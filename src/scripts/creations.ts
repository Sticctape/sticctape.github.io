// /creations/: owner-approved creations. Friends and up get full specs, everyone else names + ingredients.
import { friendlyError } from '../lib/api';
import { getGallery } from '../lib/creator-api';
import { drinkCard } from '../lib/creator-ui';
import { $, skeletonCards, stateBlock } from '../lib/dom';
import { onSessionChange } from '../lib/session';

const host = $('[data-cr-gallery]')!;
let ctl: AbortController | null = null;

async function load() {
  ctl?.abort();
  ctl = new AbortController();
  host.setAttribute('aria-busy', 'true');
  host.replaceChildren(skeletonCards(3));
  try {
    const { items } = await getGallery(ctl.signal);
    host.replaceChildren(...(items.length
      ? items.map(d => drinkCard(d, { compact: true }))
      : [stateBlock('empty', 'Nothing here yet', 'Be the first: create a drink and it may end up here.')]));
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    host.replaceChildren(stateBlock('error', 'Could not load the gallery', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    host.removeAttribute('aria-busy');
  }
}

onSessionChange(() => void load());
void load();
