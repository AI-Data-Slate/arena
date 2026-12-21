import {
  boardEntry,
  formatDate,
  highestScore,
  recordOf,
  type Arena,
  type DemoManifest,
} from './data.js';
import { chip, el, emptyState, external } from './dom.js';
import { effortText, mediaUrl, minutes, money, tokens } from './format.js';
import { AXES } from './leaderboard.js';
import { reducedMotion } from './media.js';
import { promptUrl } from './url.js';

interface Playtest {
  what_the_game_is?: string;
  best_thing?: string;
  worst_thing?: string;
  minutes_played?: number;
  reached_battle?: boolean;
  finished_a_battle?: boolean;
  bugs?: string[];
  axes?: Record<string, number>;
}

function gameFrame(demo: DemoManifest, base: string, attract: boolean): HTMLIFrameElement {
  const query = attract ? '?attract=1&seed=show' : '';
  return el('iframe', {
    class: 'game-frame',
    'data-testid': 'game-frame',
    src: `${base}demos/${demo.slug}/${query}`,
    title: `${demo.title}${attract ? ' (attract mode)' : ''}`,
    allow: 'fullscreen; autoplay; gamepad',
    allowfullscreen: '',
    sandbox: 'allow-scripts allow-pointer-lock',
  });
}

function stage(demo: DemoManifest, base: string, wantsPlay: boolean): HTMLElement {
  const host = el('div', { class: 'stage-frame', 'data-testid': 'stage' });
  if (demo.status === 'dnf') {
    host.classList.add('media-dnf');
    host.append(
      el('span', { class: 'media-dnf-label', text: 'Did not finish' }),
      el('span', { class: 'media-dnf-title', text: demo.title }),
      el('span', {
        class: 'muted',
        text: demo.dnf_reason ?? 'The build did not produce a playable page.',
      }),
    );
    return el('div', { class: 'stage' }, host);
  }
  const hasAttract = Boolean(demo.evidence?.video);
  let mode: 'attract' | 'play' = wantsPlay || !hasAttract ? 'play' : 'attract';
  const poster = mediaUrl(base, demo.evidence?.poster);
  const modeButtons = {
    attract: el(
      'button',
      { type: 'button', class: 'toggle-btn', 'data-testid': 'mode-attract' },
      'Watch attract mode',
    ),
    play: el(
      'button',
      { type: 'button', class: 'toggle-btn toggle-hot', 'data-testid': 'mode-play' },
      'Play it yourself',
    ),
  };
  const fullscreen = el(
    'button',
    { type: 'button', class: 'btn btn-ghost btn-small', 'data-testid': 'fullscreen' },
    'Fullscreen',
  );
  const status = el('p', { class: 'stage-status muted', 'aria-live': 'polite' });
  const mount = (): void => {
    const waiting = mode === 'attract' && reducedMotion();
    host.replaceChildren();
    if (waiting) {
      const start = el(
        'button',
        { type: 'button', class: 'btn btn-primary', 'data-testid': 'start-attract' },
        'Start attract mode',
      );
      if (poster) host.append(el('img', { class: 'stage-poster', src: poster, alt: '' }));
      host.append(el('div', { class: 'stage-cover' }, start));
      start.addEventListener('click', () => {
        host.replaceChildren(gameFrame(demo, base, true));
      });
    } else host.append(gameFrame(demo, base, mode === 'attract'));
    (Object.keys(modeButtons) as Array<keyof typeof modeButtons>).forEach((k) =>
      modeButtons[k].setAttribute('aria-pressed', String(mode === k)),
    );
    status.textContent =
      mode === 'attract'
        ? 'Two AI admirals are fighting. Nothing you do affects it.'
        : 'You are in control.';
  };
  modeButtons.attract.addEventListener('click', () => {
    mode = 'attract';
    mount();
  });
  modeButtons.play.addEventListener('click', () => {
    mode = 'play';
    mount();
  });
  fullscreen.addEventListener('click', () => void host.requestFullscreen?.().catch(() => {}));
  mount();
  const bar = el(
    'div',
    { class: 'stage-bar' },
    hasAttract
      ? el(
          'div',
          { class: 'toggle', role: 'group', 'aria-label': 'Mode' },
          modeButtons.attract,
          modeButtons.play,
        )
      : null,
    status,
    fullscreen,
  );
  return el('div', { class: 'stage' }, host, bar);
}

function receipts(demo: DemoManifest): HTMLElement {
  const r = demo.receipts;
  const rows: Array<[string, string]> = [
    ['Model', demo.model],
    ['Harness', demo.harness],
    ['Route', demo.route],
    ['Wall time', minutes(r.wall_minutes)],
    ['Tokens', `${tokens(r.tokens_in)} in · ${tokens(r.tokens_out)} out`],
    ['Cost', money(r.cost_usd)],
    ['Built', formatDate(demo.date)],
  ];
  const effort = effortText(demo.effort);
  if (effort) rows.splice(3, 0, ['Effort', effort]);
  const score = highestScore(demo);
  if (score) rows.push(['v1 score', score]);
  return el(
    'dl',
    { class: 'receipts', 'data-testid': 'entry-receipts' },
    ...rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]),
  );
}

function gates(demo: DemoManifest): HTMLElement | null {
  if (!demo.gates) return null;
  return el(
    'ul',
    { class: 'gate-list', 'data-testid': 'entry-gates' },
    ...Object.entries(demo.gates).map(([name, ok]) =>
      el('li', {}, chip(`${ok ? '✓' : '✕'} ${name}`, ok ? 'ok' : 'bad')),
    ),
  );
}

function playtestBlock(p: Playtest): HTMLElement {
  const facts = [
    p.reached_battle === undefined ? null : `Reached a battle: ${p.reached_battle ? 'yes' : 'no'}`,
    p.finished_a_battle === undefined
      ? null
      : `Finished one: ${p.finished_a_battle ? 'yes' : 'no'}`,
    p.minutes_played === undefined ? null : `${p.minutes_played} min played`,
  ].filter((s): s is string => s !== null);
  return el(
    'div',
    { class: 'playtest', 'data-testid': 'playtest' },
    p.what_the_game_is ? el('p', { text: p.what_the_game_is }) : null,
    el('p', { class: 'muted', text: facts.join(' · ') }),
    p.best_thing ? el('p', {}, el('strong', { text: 'Best: ' }), p.best_thing) : null,
    p.worst_thing ? el('p', {}, el('strong', { text: 'Worst: ' }), p.worst_thing) : null,
    p.axes
      ? el('p', {
          class: 'muted',
          text: AXES.map((a) => `${a} ${p.axes?.[a] ?? '–'}/7`).join(' · '),
        })
      : null,
    p.bugs?.length ? el('p', { class: 'muted', text: `Bugs noted: ${p.bugs.join(' ')}` }) : null,
  );
}

function shotStrip(demo: DemoManifest, base: string): HTMLElement | null {
  const shots = (demo.evidence?.shots ?? [])
    .map((s) => mediaUrl(base, s))
    .filter((s): s is string => s !== null);
  if (shots.length === 0) return null;
  return el(
    'ul',
    { class: 'shot-strip', 'data-testid': 'shot-strip' },
    ...shots.map((src, i) =>
      el('li', {}, el('img', { src, alt: `${demo.title} screenshot ${i + 1}`, loading: 'eager' })),
    ),
  );
}

export function renderEntry(
  demo: DemoManifest | undefined,
  arena: Arena,
  base: string,
  root: HTMLElement,
): void {
  if (!demo) {
    root.replaceChildren(
      emptyState('Entry not found', 'That entry is not in the index.', 'entry-missing'),
    );
    return;
  }
  const rank = boardEntry(arena, demo);
  const record = recordOf(arena, demo);
  const wantsPlay = new URLSearchParams(window.location.search).get('play') === '1';
  const side = el('div', { class: 'entry-side' });
  const docLinks = el(
    'p',
    { class: 'doc-links' },
    external('View prompt', promptUrl(demo.prompt_ref)),
  );
  const evidence = mediaUrl(base, demo.evidence?.playtest);
  const gateList = gates(demo);
  side.append(
    el(
      'section',
      { class: 'panel', 'aria-labelledby': 'rc-title' },
      el('h2', { id: 'rc-title', text: 'Receipts' }),
      receipts(demo),
    ),
  );
  if (gateList)
    side.append(
      el(
        'section',
        { class: 'panel', 'aria-labelledby': 'gt-title' },
        el('h2', { id: 'gt-title', text: 'Gates' }),
        gateList,
      ),
    );
  const strip = shotStrip(demo, base);
  const showPlaytest = (p: Playtest): void => {
    const panel = el(
      'section',
      { class: 'panel', 'aria-labelledby': 'pt-title' },
      el('h2', { id: 'pt-title', text: 'Playtest' }),
      playtestBlock(p),
    );
    docLinks.before(panel);
  };
  if (evidence) {
    void fetch(evidence)
      .then((r) =>
        r.ok ? (r.json() as Promise<Playtest>) : Promise.reject(new Error(String(r.status))),
      )
      .then(showPlaytest)
      .catch(() => undefined);
  }
  root.replaceChildren(
    el(
      'div',
      { class: 'wrap page', 'data-testid': 'entry-page' },
      el(
        'a',
        { href: demo.bakeoff ? `${base}bakeoff/${demo.bakeoff}/` : base, class: 'back-link' },
        demo.bakeoff ? '← Leaderboard' : '← All entries',
      ),
      el('h1', { class: 'display', 'data-testid': 'entry-title', text: demo.title }),
      el(
        'p',
        { class: 'meta-line' },
        demo.role
          ? demo.role === 'anchor'
            ? 'Anchor: the v1 Void War build, judged beside the entries'
            : 'Broken fixture: a blank page that must finish last'
          : `${demo.model} · ${demo.harness}`,
        rank ? ` · rating ${rank.rating} (${rank.lo}–${rank.hi})` : '',
        record
          ? ` · judged ${record.wins}–${record.losses}–${record.ties} (W–L–T), no ranking published`
          : '',
      ),
      stage(demo, base, wantsPlay),
      el(
        'div',
        { class: 'entry-grid' },
        el(
          'div',
          { class: 'entry-main' },
          demo.tagline
            ? el('p', { class: 'lede', 'data-testid': 'entry-tagline', text: demo.tagline })
            : null,
          demo.controls
            ? el(
                'p',
                { class: 'controls-line', 'data-testid': 'entry-controls' },
                el('strong', { text: 'Controls ' }),
                demo.controls,
              )
            : null,
          docLinks,
        ),
        side,
      ),
      strip
        ? el(
            'section',
            { class: 'subsection', 'aria-labelledby': 'shots-title' },
            el('h2', { id: 'shots-title', class: 'display', text: 'Screenshots' }),
            strip,
          )
        : null,
    ),
  );
}
