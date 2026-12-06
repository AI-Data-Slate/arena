import { formatDate, highestScore, type DemoManifest } from './data.js';
import { backLink, el, link, panel } from './dom.js';
import { promptUrl } from './url.js';

function receiptRow(label: string, value: string): HTMLElement {
  return el('div', { class: 'receipt-row' }, el('dt', { text: label }), el('dd', { text: value }));
}

export function renderDemo(demo: DemoManifest | undefined, base: string, root: HTMLElement): void {
  if (!demo) {
    root.replaceChildren(
      panel(
        'Demo not found',
        el('h2', { text: 'Demo not found' }),
        el('p', { class: 'dim', text: 'That demo is not in the manifest index.' }),
        backLink(base),
      ),
    );
    return;
  }

  const frame = el('iframe', {
    class: 'demo-frame',
    'data-testid': 'demo-frame',
    src: `${base}demos/${demo.slug}/`,
    title: `${demo.title} demo`,
    loading: 'lazy',
    sandbox: 'allow-scripts',
  });
  const score = highestScore(demo);
  const receipts = el(
    'dl',
    { class: 'receipts', 'data-testid': 'demo-receipts' },
    receiptRow('Model', demo.model),
    receiptRow('Harness', demo.harness),
    receiptRow('Route', demo.route),
    receiptRow('Date', formatDate(demo.date)),
    receiptRow('Family', demo.family),
    receiptRow('Wall time', `${demo.receipts.wall_minutes} min`),
    receiptRow('Tokens', `${demo.receipts.tokens_in} in / ${demo.receipts.tokens_out} out`),
    receiptRow('Cost', `$${demo.receipts.cost_usd.toFixed(2)}`),
    receiptRow('Transcript', demo.receipts.transcript_ref),
    receiptRow('Nudges', String(demo.receipts.nudges.length)),
    receiptRow('Score', score ?? 'unscored'),
  );

  root.replaceChildren(
    el(
      'div',
      { 'data-testid': 'demo-page' },
      backLink(base),
      el('h2', { class: 'page-title', text: demo.title, 'data-testid': 'demo-title' }),
      el(
        'div',
        { class: 'demo-layout' },
        panel('Live demo', el('h3', { text: 'Live demo' }), frame),
        panel(
          'Metadata and receipts',
          el('h3', { text: 'Metadata and receipts' }),
          receipts,
          el(
            'p',
            { class: 'prompt-row' },
            'Prompt: ',
            link('View prompt', promptUrl(demo.prompt_ref), 'prompt-link'),
          ),
        ),
      ),
    ),
  );
}
