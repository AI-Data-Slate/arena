/**
 * Vote mode. Only codenames are used here: no title, model, harness or slug reaches the DOM,
 * the URL or the page title. Data comes from vote.json, which the build keeps free of them.
 */
import { el, emptyState } from './dom.js';
import { mediaUrl } from './format.js';
import { AXES, AXIS_HELP, type Axis } from './leaderboard.js';
import {
  buildBallot,
  issueUrl,
  loadVotes,
  nextBatch,
  pickPair,
  saveVotes,
  type Choice,
  type Vote,
} from './vote-store.js';

interface VoteEntry {
  codename: string;
  label: string;
  play: string;
  poster: string | null;
}
interface VoteIndex {
  bakeoff: string;
  question: string;
  entries: VoteEntry[];
}

const CHOICES: Array<[Choice, string]> = [
  ['A', 'A'],
  ['tie', 'Tie'],
  ['B', 'B'],
];

function choiceGroup(
  name: string,
  label: string,
  help: string | null,
  onPick: (c: Choice) => void,
  big = false,
): HTMLElement {
  const group = el(
    'fieldset',
    { class: `choice${big ? ' choice-big' : ''}`, 'data-testid': `choice-${name}` },
    el('legend', { text: label }),
  );
  if (help) group.append(el('p', { class: 'muted choice-help', text: help }));
  const options = el('div', { class: 'choice-options' });
  for (const [value, text] of CHOICES) {
    const input = el('input', {
      type: 'radio',
      name,
      value,
      id: `${name}-${value}`,
      'data-testid': `${name}-${value}`,
    });
    input.addEventListener('change', () => onPick(value));
    options.append(input, el('label', { for: `${name}-${value}` }, text));
  }
  group.append(options);
  return group;
}

function playPanel(entry: VoteEntry, side: 'A' | 'B', base: string): HTMLElement {
  const host = el('div', { class: 'stage-frame vote-frame', 'data-testid': `vote-stage-${side}` });
  const poster = mediaUrl(base, entry.poster);
  const start = el(
    'button',
    { type: 'button', class: 'btn btn-primary', 'data-testid': `play-${side}` },
    `Play ${side}`,
  );
  if (poster) host.append(el('img', { class: 'stage-poster', src: poster, alt: '' }));
  host.append(el('div', { class: 'stage-cover' }, start));
  const mount = (): void => {
    host.replaceChildren(
      el('iframe', {
        class: 'game-frame',
        src: `${base}${entry.play}?seed=vote`,
        title: `Game ${side}`,
        allow: 'fullscreen; autoplay; gamepad',
        allowfullscreen: '',
        sandbox: 'allow-scripts allow-pointer-lock',
      }),
    );
  };
  start.addEventListener('click', mount);
  const fullscreen = el(
    'button',
    { type: 'button', class: 'btn btn-ghost btn-small' },
    'Fullscreen',
  );
  fullscreen.addEventListener('click', () => void host.requestFullscreen?.().catch(() => {}));
  return el(
    'div',
    { class: 'vote-side' },
    el('h2', { class: 'vote-label', text: `${side}` }),
    host,
    el(
      'div',
      { class: 'stage-bar' },
      el('span', { class: 'muted', text: entry.label }),
      fullscreen,
    ),
  );
}

export async function renderVote(base: string, root: HTMLElement): Promise<void> {
  let index: VoteIndex;
  try {
    const response = await fetch(`${base}vote.json`);
    if (!response.ok) throw new Error(String(response.status));
    index = (await response.json()) as VoteIndex;
  } catch {
    root.replaceChildren(
      emptyState(
        'Voting is not open',
        'There are no playable entries to vote on yet.',
        'vote-empty',
      ),
    );
    return;
  }
  const byCode = new Map(index.entries.map((e) => [e.codename, e]));
  let votes = loadVotes(window.localStorage);
  let current = pickPair([...byCode.keys()], votes);
  if (!current) {
    root.replaceChildren(
      emptyState('Voting is not open', 'Voting needs at least two playable entries.', 'vote-empty'),
    );
    return;
  }
  const shown = (): [VoteEntry, VoteEntry] => [
    byCode.get((current as [string, string])[0]) as VoteEntry,
    byCode.get((current as [string, string])[1]) as VoteEntry,
  ];

  const render = (): void => {
    const [a, b] = shown();
    let overall: Choice | null = null;
    const axes: Partial<Record<Axis, Choice>> = {};
    const save = el(
      'button',
      { type: 'button', class: 'btn btn-primary', 'data-testid': 'save-vote' },
      'Save vote and show next pair',
    );
    save.disabled = true;
    const skip = el(
      'button',
      { type: 'button', class: 'btn btn-ghost', 'data-testid': 'next-pair' },
      'Skip: next pair',
    );
    const advance = (): void => {
      current = pickPair([...byCode.keys()], votes, Math.random, current as [string, string]);
      render();
      window.scrollTo({ top: 0 });
    };
    save.addEventListener('click', () => {
      if (!overall || !current) return;
      const vote: Vote = {
        order: [current[0], current[1]],
        overall,
        axes: Object.fromEntries(AXES.map((x) => [x, axes[x] ?? 'tie'])) as Record<Axis, Choice>,
        at: new Date().toISOString(),
      };
      votes = [...votes, vote];
      saveVotes(window.localStorage, votes);
      advance();
    });
    skip.addEventListener('click', advance);

    const axisGroups = AXES.map((x) =>
      choiceGroup(
        `axis-${x}`,
        x.charAt(0).toUpperCase() + x.slice(1),
        AXIS_HELP[x],
        (c) => (axes[x] = c),
      ),
    );
    const unsent = votes.filter((v) => !v.sent);
    const submit = el(
      'button',
      { type: 'button', class: 'btn btn-cool', 'data-testid': 'submit-ballot' },
      'Submit ballot',
    );
    submit.disabled = unsent.length === 0;
    submit.addEventListener('click', () => {
      const batch = nextBatch(index.bakeoff, votes);
      const url = issueUrl(buildBallot(index.bakeoff, batch));
      votes = votes.map((v) => (batch.includes(v) ? { ...v, sent: true } : v));
      saveVotes(window.localStorage, votes);
      window.open(url, '_blank', 'noopener');
      render();
    });
    root.replaceChildren(
      el(
        'div',
        { class: 'wrap page', 'data-testid': 'vote-page' },
        el('p', { class: 'eyebrow', text: 'Vote mode · names hidden' }),
        el('h1', { class: 'display', 'data-testid': 'vote-question', text: index.question }),
        el('p', {
          class: 'muted',
          text: 'Play both for a few minutes, then choose. Names are hidden on this page, but results are published, so votes are informed preference, not blind judging.',
        }),
        el('div', { class: 'vote-pair' }, playPanel(a, 'A', base), playPanel(b, 'B', base)),
        el(
          'section',
          { class: 'panel vote-form', 'aria-label': 'Your verdict' },
          choiceGroup(
            'overall',
            'Overall: which would you rather keep playing and show to a friend?',
            null,
            (c) => {
              overall = c;
              save.disabled = false;
            },
            true,
          ),
          el('h2', { text: 'By axis (optional)' }),
          el('div', { class: 'axis-choices' }, ...axisGroups),
          el('div', { class: 'vote-actions' }, save, skip),
        ),
        el(
          'section',
          { class: 'panel', 'aria-label': 'Ballot' },
          el('h2', { text: 'Your ballot' }),
          el('p', {
            'data-testid': 'vote-count',
            text: `${votes.length} vote${votes.length === 1 ? '' : 's'} saved on this device, ${unsent.length} not yet submitted.`,
          }),
          el('p', {
            class: 'muted',
            text: 'Submitting opens a prefilled GitHub issue labelled ballot. You review it and press Submit new issue there; nothing is sent from this page.',
          }),
          submit,
        ),
      ),
    );
  };
  render();
}
