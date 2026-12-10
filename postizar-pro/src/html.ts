import type { Config } from './config.ts';
import type { DeskEvent, LaunchLeg, LaunchRecord, LinkCode, QueueItem, QueueStatus } from './db.ts';
import type { DigestReport } from './digest.ts';
import type { Insight } from './insight.ts';
import type { PreviewLeg } from './launch.ts';
import { DEFAULT_LINK_PLATFORMS, platformLabel } from './platforms.ts';
import { ACCENT_LABELS, ACCENT_SWATCH, ACCENTS, DEFAULT_LOOK, type Look } from './theme.ts';
import { formatWhen, wallInZone } from './time.ts';

export function href(config: Config, path: string): string {
  const base = config.basePath || '';
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function richText(text: string): string {
  const re = /https?:\/\/[^\s<>"']+/gi;
  let out = '';
  let last = 0;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    out += esc(text.slice(last, index)).replace(/\n/g, '<br>');
    let url = match[0];
    let tail = '';
    while (url.length > 0 && /[),.;!?]$/.test(url)) {
      tail = url.slice(-1) + tail;
      url = url.slice(0, -1);
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        out += `<a href="${esc(parsed.toString())}" target="_blank" rel="noreferrer noopener">${esc(url)}</a>`;
      } else {
        out += esc(url);
      }
    } catch {
      out += esc(url);
    }
    out += esc(tail);
    last = index + match[0].length;
  }
  out += esc(text.slice(last)).replace(/\n/g, '<br>');
  return out;
}

function modeLine(config: Config): string {
  const postiz =
    config.postizMode === 'mock'
      ? 'The PostiZar engine is in mock mode, so you can look around without keys.'
      : 'The PostiZar engine is live.';
  const zernio = config.zernio.enabled
    ? `Zernio bridge is on for ${config.zernio.platforms.join(', ') || 'the platforms you listed'}.`
    : 'Zernio bridge is off.';
  const email = config.email.enabled ? 'Weekly email is on.' : 'Weekly email is off.';
  const telegram = config.telegram.enabled ? 'Telegram is on.' : 'Telegram is off.';
  const lock = config.accessToken
    ? ''
    : ' No password is set. That is fine on this computer. Set PRO_ACCESS_TOKEN before a public address points here.';
  return `${postiz} ${zernio} ${email} ${telegram}${lock}`;
}

const NAV: { heading: string; links: { id: string; path: string; label: string }[] }[] = [
  {
    heading: 'Create',
    links: [
      { id: 'compose', path: '/compose', label: 'Compose' },
      { id: 'import', path: '/import', label: 'Import a pack' },
      { id: 'launch', path: '/launch', label: 'Zar launch' },
    ],
  },
  {
    heading: 'Schedule',
    links: [
      { id: 'queue', path: '/', label: 'Queue' },
      { id: 'calendar', path: '/calendar', label: 'Calendar' },
    ],
  },
  {
    heading: 'Channels',
    links: [
      { id: 'channels', path: '/channels', label: 'Connected channels' },
      { id: 'links', path: '/links', label: 'Link sheet' },
    ],
  },
  {
    heading: 'Results',
    links: [
      { id: 'board', path: '/launch#boards', label: 'Launch board' },
      { id: 'digest', path: '/digest', label: 'This week' },
      { id: 'logs', path: '/logs', label: 'Logs' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { id: 'plan', path: '/plan', label: 'Plan and tier' },
      { id: 'settings', path: '/settings', label: 'Settings' },
    ],
  },
  {
    heading: 'Guide',
    links: [
      { id: 'how', path: '/how', label: 'How it works' },
      { id: 'for-me', path: '/for-me', label: 'What it does for me' },
      { id: 'use-cases', path: '/use-cases', label: 'Use cases' },
    ],
  },
];

export function themeBar(config: Config, look: Look): string {
  const accent = ACCENTS.map((name) => {
    const pressed = look.accent === name ? ' aria-pressed="true"' : ' aria-pressed="false"';
    return `<button class="swatch" type="submit" name="accent" value="${name}" style="--swatch:${ACCENT_SWATCH[name]}"${pressed}>${esc(ACCENT_LABELS[name])}</button>`;
  }).join('');
  const day = (mode: 'light' | 'dark', label: string) => {
    const pressed = look.mode === mode ? ' aria-pressed="true"' : ' aria-pressed="false"';
    return `<button class="day" type="submit" name="mode" value="${mode}"${pressed}>${label}</button>`;
  };
  return `<form class="themes" method="post" action="${href(config, '/theme')}">
    <input type="hidden" name="next" value="">
    <div class="theme-set">
      <span class="theme-label">Accent</span>
      ${accent}
    </div>
    <div class="theme-set">
      <span class="theme-label">Day or night</span>
      ${day('light', 'Day')}
      ${day('dark', 'Night')}
    </div>
  </form>`;
}

function sideNav(config: Config, current: string): string {
  return NAV.map(
    (group) => `<div class="group">
      <h2>${esc(group.heading)}</h2>
      <ul>
        ${group.links
          .map((item) => {
            const on = item.id === current ? ' aria-current="page"' : '';
            return `<li><a href="${href(config, item.path)}"${on}>${esc(item.label)}</a></li>`;
          })
          .join('')}
      </ul>
    </div>`
  ).join('');
}

function layout(config: Config, title: string, current: string, body: string, look: Look = DEFAULT_LOOK): string {
  const tier = config.tier === 'pro+' ? 'Pro+' : config.tier === 'basic' ? 'Basic' : 'Pro';
  const limit = config.tier === 'basic' ? 3 : config.tier === 'pro+' ? 40 : 15;
  const nextMode = look.mode === 'dark' ? 'light' : 'dark';
  const nextLabel = look.mode === 'dark' ? 'Day' : 'Night';
  return `<!doctype html>
<html lang="en" data-accent="${look.accent}" data-mode="${look.mode}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · PostiZar Pro</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='6' fill='none' stroke='%23e4c56a' stroke-width='2'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,520;9..144,650&family=Source+Sans+3:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<div class="shell">
<aside id="side" class="side">
  <a class="brand" href="${href(config, '/')}">
    <span class="mark" aria-hidden="true"></span>
    <span>
      <span class="brand-kicker">View Buy It</span>
      <span class="brand-name">PostiZar Pro</span>
    </span>
  </a>
  <nav class="nav" aria-label="Sections">
    ${sideNav(config, current)}
  </nav>
</aside>
<div class="backdrop" hidden></div>
<div class="workspace">
<header class="top">
  <button class="menu-btn" type="button" aria-expanded="false" aria-controls="side">Menu</button>
  <div class="top-title">
    <h1>${esc(title)}</h1>
    <p class="promise">Nothing posts until you approve it.</p>
  </div>
  <span class="badge" title="${esc(tier)} covers ${limit} channels">${esc(tier)} · ${limit}</span>
  <div class="quick">
    <a class="change" href="${href(config, '/compose')}">Compose</a>
    <a class="change" href="${href(config, '/launch')}">Zar launch</a>
  </div>
</header>
<div class="content">
${body}
</div>
<footer class="colophon">
  <p>Runs on open-source software (AGPL-3.0). <a href="https://github.com/b2b45/postiz-app" target="_blank" rel="noopener">Source code</a></p>
  <p class="fine">${esc(modeLine(config))}</p>
</footer>
</div>
</div>
<form class="edge-toggle" method="post" action="${href(config, '/theme')}">
  <input type="hidden" name="next" value="">
  <input type="hidden" name="accent" value="${look.accent}">
  <button type="submit" name="mode" value="${nextMode}" aria-label="Switch to ${nextLabel}">${nextLabel}</button>
</form>
<script>
var deskBase = ${JSON.stringify(config.basePath || '')};
document.querySelectorAll('input[name="next"]').forEach(function (input) {
  var here = location.pathname;
  if (deskBase && (here === deskBase || here.indexOf(deskBase + '/') === 0)) here = here.slice(deskBase.length) || '/';
  input.value = here + location.search;
});
var menuBtn = document.querySelector('.menu-btn');
var side = document.getElementById('side');
var backdrop = document.querySelector('.backdrop');
function setMenu(open) {
  if (!side || !menuBtn) return;
  side.classList.toggle('open', open);
  document.body.classList.toggle('menu-open', open);
  menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (backdrop) backdrop.hidden = !open;
}
if (menuBtn) menuBtn.addEventListener('click', function () {
  setMenu(menuBtn.getAttribute('aria-expanded') !== 'true');
});
if (backdrop) backdrop.addEventListener('click', function () { setMenu(false); });
document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') setMenu(false);
});
var edge = document.querySelector('.edge-toggle');
var quick = document.querySelector('.quick');
var narrow = window.matchMedia('(max-width: 860px)');
function placeEdge() {
  if (!edge || !quick) return;
  if (narrow.matches) quick.appendChild(edge);
  else document.body.appendChild(edge);
}
placeEdge();
if (narrow.addEventListener) narrow.addEventListener('change', placeEdge);
</script>
</body>
</html>`;
}

function banner(notice: string, error: string): string {
  if (error) return `<p class="banner bad" role="alert">${esc(error)}</p>`;
  if (notice) return `<p class="banner good" role="status">${esc(notice)}</p>`;
  return '';
}

export function queuePage(input: {
  config: Config;
  items: QueueItem[];
  status: QueueStatus;
  counts: { awaiting: number; approved: number; skipped: number };
  events: DeskEvent[];
  notice: string;
  error: string;
  look?: Look;
  insight?: Insight;
  showWelcome?: boolean;
}): string {
  const { config } = input;
  const tab = (status: QueueStatus, label: string, count: number) => {
    const on = input.status === status ? ' class="on"' : '';
    return `<a${on} href="${href(config, `/?status=${status}`)}">${label} <span>${count}</span></a>`;
  };
  const rows = input.items.length
    ? input.items.map((item) => itemRow(config, item)).join('')
    : `<p class="empty">${emptyCopy(input.status)}</p>`;
  const events = input.events.length
    ? `<section class="log"><h2>Recent</h2><ul>${input.events
        .map(
          (event) =>
            `<li><span>${esc(eventLabel(event.action))}</span> ${esc(event.detail)}</li>`
        )
        .join('')}</ul></section>`
    : '';
  const welcome = input.showWelcome
    ? `<section class="panel welcome">
        <h2>Welcome</h2>
        <p>This desk holds every draft until you approve it. One approval can then go out through Zar launch.</p>
        <div class="actions">
          <a class="change" href="${href(config, '/how')}">How it works</a>
          <form method="post" action="${href(config, '/welcome')}"><button type="submit">Hide this</button></form>
        </div>
      </section>`
    : '';
  const body = `
<main>
  ${welcome}
  <p class="lede">Drafts from a pack or an agent wait here. Approve puts one on the calendar. Change edits it. Skip leaves it unscheduled.</p>
  ${banner(input.notice, input.error)}
  ${input.insight ? insightPanel(input.insight) : ''}
  <div class="tabs">
    ${tab('awaiting', 'Waiting', input.counts.awaiting)}
    ${tab('approved', 'Approved', input.counts.approved)}
    ${tab('skipped', 'Skipped', input.counts.skipped)}
  </div>
  <div class="list">${rows}</div>
  ${events}
</main>`;
  return layout(config, 'Approval queue', 'queue', body, input.look || DEFAULT_LOOK);
}

function insightPanel(insight: Insight): string {
  const gaps = insight.gaps.length
    ? insight.gaps
        .map((gap) => `<li><strong>${esc(gap.label)}</strong> has nothing waiting.</li>`)
        .join('')
    : '<li>Every platform on the sheet has something waiting.</li>';
  const unused = insight.unusedPacks.length
    ? insight.unusedPacks
        .map(
          (pack) =>
            `<li><strong>${esc(pack.title)}</strong> <span>${esc(pack.format)}</span></li>`
        )
        .join('')
    : '<li>Every pack in the library has been used.</li>';
  const formats = insight.formats
    .map((format) => {
      const mark = format.suggest ? ' class="suggest"' : '';
      return `<li${mark}><strong>${esc(format.label)}</strong> ${format.inLibrary} in the library${
        format.suggest ? ' · make this next' : ''
      }</li>`;
    })
    .join('');
  const prompts = insight.prompts.map((prompt) => `<li>${esc(prompt)}</li>`).join('');
  return `<section class="panel insight">
    <header>
      <h2>Content insight</h2>
      <p>What to make next</p>
    </header>
    <ol class="prompts">${prompts}</ol>
    <div class="insight-grid">
      <div>
        <h3>Quiet platforms</h3>
        <ul>${gaps}</ul>
      </div>
      <div>
        <h3>Unused packs</h3>
        <ul>${unused}</ul>
      </div>
      <div>
        <h3>Formats</h3>
        <ul>${formats}</ul>
      </div>
    </div>
  </section>`;
}

function emptyCopy(status: QueueStatus): string {
  if (status === 'approved') return 'Nothing has been approved yet.';
  if (status === 'skipped') return 'Nothing has been skipped.';
  return 'Nothing is waiting. Import a pack, or let an agent drop a draft.';
}

function eventLabel(action: string): string {
  if (action === 'approved') return 'Approved';
  if (action === 'skipped') return 'Skipped';
  if (action === 'changed') return 'Changed';
  if (action === 'restored') return 'Restored';
  return 'Queued';
}

function itemRow(config: Config, item: QueueItem): string {
  const past = new Date(item.scheduledAt).getTime() < Date.now();
  const tagged = item.taggedCaption !== item.caption;
  const bits = [
    item.integrationName ? esc(item.integrationName) : '',
    item.packTitle ? esc(item.packTitle) : '',
    item.mediaName ? `Video ${esc(item.mediaName)}` : '',
    item.srtName ? `Subtitles ${esc(item.srtName)}` : '',
    item.route === 'zernio' ? 'Zernio bridge' : 'Engine draft',
  ].filter(Boolean);
  const actions =
    item.status === 'awaiting'
      ? `<div class="actions">
          <form method="post" action="${href(config, `/queue/${item.id}/approve`)}">
            <button class="approve" type="submit"${item.remoteId ? '' : ' disabled'}>Approve</button>
          </form>
          <a class="change" href="${href(config, `/queue/${item.id}`)}">Change</a>
          <form method="post" action="${href(config, `/queue/${item.id}/skip`)}">
            <button class="skip" type="submit">Skip</button>
          </form>
        </div>`
      : item.status === 'skipped'
        ? `<form method="post" action="${href(config, `/queue/${item.id}/restore`)}">
            <button type="submit">Put back on the list</button>
          </form>`
        : item.status === 'approved'
          ? `<div class="actions"><a class="change" href="${href(config, `/launch/preview?item=${encodeURIComponent(item.id)}`)}">Zar launch</a></div>`
          : '';
  return `<article class="row">
    <header>
      <h2>${esc(platformLabel(item.platform))}</h2>
      <time datetime="${esc(item.scheduledAt)}">${esc(formatWhen(item.scheduledAt, config.timeZone))}</time>
    </header>
    <div class="preview">${richText(item.taggedCaption)}</div>
    <p class="meta">${bits.join(' · ')}</p>
    ${tagged ? '<p class="meta">Links on your sites were tagged for this platform.</p>' : ''}
    ${item.note ? `<p class="note">${esc(item.note)}</p>` : ''}
    ${past && item.status === 'awaiting' ? '<p class="note warn">This time has already passed. Approving may send it soon.</p>' : ''}
    ${actions}
  </article>`;
}

export function changePage(config: Config, item: QueueItem, error = '', look: Look = DEFAULT_LOOK): string {
  const body = `
<main>
  <p class="lede">Change · ${esc(platformLabel(item.platform))}. Saving keeps this as a draft. It is not scheduled until you approve it.</p>
  ${banner('', error)}
  <form class="sheet" method="post" action="${href(config, `/queue/${item.id}/change`)}">
    <label>Caption
      <textarea name="caption" rows="10" required>${esc(item.caption)}</textarea>
    </label>
    <label>Scheduled time <span class="hint">${esc(config.timeZone)}</span>
      <input name="when" required value="${esc(wallInZone(item.scheduledAt, config.timeZone))}">
    </label>
    <p class="meta">What would be posted now:</p>
    <div class="preview">${richText(item.taggedCaption)}</div>
    <div class="actions">
      <button class="approve" type="submit">Save change</button>
      <a class="change" href="${href(config, '/')}">Back to the list</a>
    </div>
  </form>
</main>`;
  return layout(config, 'Change', 'queue', body, look);
}

export function importPage(config: Config, notice = '', error = '', look: Look = DEFAULT_LOOK): string {
  const body = `
<main>
  <p class="lede">A pack is one video, captions per platform, and a time. Each platform becomes its own draft in the approval queue. Nothing is scheduled.</p>
  ${banner(notice, error)}
  <form class="sheet" method="post" action="${href(config, '/import')}" enctype="multipart/form-data">
    <label>Folder or zip on this computer
      <input name="path" placeholder="examples/sample-pack" autocomplete="off">
    </label>
    <label>Or choose a zip
      <input name="file" type="file" accept=".zip,application/zip">
    </label>
    <button class="approve" type="submit">Queue the drafts</button>
  </form>
  <section class="aside">
    <h2>Pack folder</h2>
    <pre>pack.json
captions/youtube.md
captions/telegram.txt
captions/x.json
video.mp4
optional.srt</pre>
    <p class="meta">A sample pack is in <span class="path">examples/sample-pack</span>. The format is written up in the README.</p>
  </section>
</main>`;
  return layout(config, 'Import a pack', 'import', body, look);
}

export function linksPage(
  config: Config,
  codes: LinkCode[],
  hosts: string,
  notice = '',
  error = '',
  look: Look = DEFAULT_LOOK
): string {
  const rows = [...codes, blankCode()]
    .map(
      (code) => `<tr>
        <td data-label="Platform"><input name="platform" value="${esc(code.platform)}" placeholder="youtube"></td>
        <td data-label="utm_source"><input name="source" value="${esc(code.utmSource)}" placeholder="youtube"></td>
        <td data-label="utm_medium"><input name="medium" value="${esc(code.utmMedium)}" placeholder="social"></td>
        <td data-label="utm_campaign"><input name="campaign" value="${esc(code.utmCampaign)}" placeholder="from the pack"></td>
        <td data-label="Code parameter"><input name="param" value="${esc(code.codeParam)}" placeholder="coupon"></td>
        <td data-label="Code"><input name="value" value="${esc(code.codeValue)}" placeholder="optional"></td>
      </tr>`
    )
    .join('');
  const body = `
<main>
  <p class="lede">Links on your own sites get a tag per platform, plus a referral or discount code when you fill one in. Other links are left as written.</p>
  ${banner(notice, error)}
  <form class="sheet" method="post" action="${href(config, '/links')}">
    <label>Tag links on these sites
      <input name="hosts" value="${esc(hosts)}" placeholder="viewbuyit.com">
    </label>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Platform</th><th>utm_source</th><th>utm_medium</th><th>utm_campaign</th><th>Code parameter</th><th>Code</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="meta">Leave the campaign blank to use the pack's campaign. A code parameter of coupon with a code becomes ?coupon=CODE. Posts on X that include a link can cost more. Leave the link out of the X caption if you want to avoid that.</p>
    <button class="approve" type="submit">Save the sheet</button>
  </form>
</main>`;
  return layout(config, 'Link sheet', 'links', body, look);
}

function blankCode(): LinkCode {
  return {
    platform: '',
    utmSource: '',
    utmMedium: 'social',
    utmCampaign: '',
    codeParam: 'coupon',
    codeValue: '',
  };
}

export function digestPage(
  config: Config,
  report: DigestReport,
  notice = '',
  error = '',
  look: Look = DEFAULT_LOOK
): string {
  const cards = [
    ['Published', String(report.published)],
    ['Failed', String(report.failed)],
    ['Still scheduled', String(report.scheduled)],
    ['Waiting for you', String(report.awaiting)],
  ]
    .map(
      ([label, value]) =>
        `<div class="stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`
    )
    .join('');
  const table = report.byPlatform.length
    ? `<table>
        <thead><tr><th>Platform</th><th>Published</th><th>Failed</th><th>Still scheduled</th></tr></thead>
        <tbody>${report.byPlatform
          .map(
            (row) =>
              `<tr><td>${esc(row.label)}</td><td>${row.published}</td><td>${row.failed}</td><td>${row.scheduled}</td></tr>`
          )
          .join('')}</tbody>
      </table>`
    : '<p class="empty">No posts in this week yet.</p>';
  const failures = report.failures.length
    ? `<section><h2>What failed</h2><ul class="failures">${report.failures
        .map(
          (failure) =>
            `<li><strong>${esc(failure.label)}</strong> ${esc(failure.error || 'No detail came back.')}<span>${esc(failure.content)}</span></li>`
        )
        .join('')}</ul></section>`
    : '';
  const analytics = report.analytics.length
    ? `<section><h2>What the channels reported</h2>
        ${report.mock ? '<p class="note warn">Sample figures from mock mode. They are not live counts. Results vary.</p>' : '<p class="meta">Results vary. These are the figures the engine returned.</p>'}
        ${report.analytics
          .map((block) => {
            const figures = block.rows.length
              ? block.rows
                  .map(
                    (row) =>
                      `<li><span>${esc(row.label)}</span> <strong>${esc(row.total || '—')}</strong></li>`
                  )
                  .join('')
              : `<li>${esc(block.note || 'Nothing came back.')}</li>`;
            return `<div class="channel"><h3>${esc(block.label)}${block.name ? ` · ${esc(block.name)}` : ''}</h3><ul>${figures}</ul></div>`;
          })
          .join('')}
      </section>`
    : '';
  const clicks = report.clicks.length
    ? `<p class="meta">Link clicks in those figures: ${report.clicks
        .map((click) => `${esc(click.label)} ${esc(click.total)}`)
        .join(' · ')}</p>`
    : '';
  const canSend = config.email.enabled || config.telegram.enabled;
  const send = canSend
    ? `<form method="post" action="${href(config, '/digest/send')}"><button type="submit">Send this week</button></form>`
    : '<p class="meta">Email and Telegram are off. This page is the digest. Turn one on in the environment when you want a copy sent.</p>';
  const body = `
<main>
  <p class="lede">${esc(formatWhen(report.start, config.timeZone))} to ${esc(formatWhen(report.end, config.timeZone))}. Published against failed, then whatever analytics came back.</p>
  ${banner(notice, error)}
  <div class="stats">${cards}</div>
  ${table}
  ${failures}
  ${analytics}
  ${clicks}
  ${send}
</main>`;
  return layout(config, 'This week', 'digest', body, look);
}

export function loginPage(config: Config, error = '', look: Look = DEFAULT_LOOK): string {
  const body = `
<main>
  <p class="lede">This desk uses the password in PRO_ACCESS_TOKEN.</p>
  ${banner('', error)}
  <form class="sheet" method="post" action="${href(config, '/login')}">
    <label>Password
      <input type="password" name="password" autocomplete="current-password" required>
    </label>
    <button class="approve" type="submit">Open the desk</button>
  </form>
</main>`;
  return layout(config, 'Sign in', '', body, look);
}

export function errorPage(config: Config, message: string, look: Look = DEFAULT_LOOK): string {
  const body = `<main>${banner('', message)}<p><a href="${href(config, '/')}">Back to the queue</a></p></main>`;
  return layout(config, 'Problem', '', body, look);
}

export function launchHome(
  config: Config,
  input: {
    tierLabel: string;
    limit: number;
    posts: QueueItem[];
    packs: { id: string; title: string; count: number }[];
    launches: LaunchRecord[];
    notice?: string;
    error?: string;
  },
  look: Look = DEFAULT_LOOK
): string {
  const posts = input.posts.length
    ? input.posts
        .map(
          (item) =>
            `<li><a href="${href(config, `/launch/preview?item=${encodeURIComponent(item.id)}`)}">${esc(platformLabel(item.platform))}${item.packTitle ? ` · ${esc(item.packTitle)}` : ''}</a></li>`
        )
        .join('')
    : '<li>No approved post yet.</li>';
  const packs = input.packs.length
    ? input.packs
        .map(
          (pack) =>
            `<li><a href="${href(config, `/launch/preview?pack=${encodeURIComponent(pack.id)}`)}">${esc(pack.title)}</a> <span>${pack.count} approved</span></li>`
        )
        .join('')
    : '<li>No approved pack yet.</li>';
  const boards = input.launches.length
    ? input.launches
        .map(
          (launch) =>
            `<li><a href="${href(config, `/launch/${encodeURIComponent(launch.id)}`)}">${esc(launch.title)}</a></li>`
        )
        .join('')
    : '<li>No launch yet.</li>';
  const body = `<main>
  <p class="kicker">PostiZar Web App</p>
  <p class="lede">One approved post, or a whole approved pack, goes to every connected channel in one click. A draft cannot launch.</p>
  ${banner(input.notice || '', input.error || '')}
  <p class="meta">${esc(input.tierLabel)} covers ${input.limit} channels.</p>
  <section class="panel">
    <h2>Approved posts</h2>
    <ul class="failures">${posts}</ul>
    <h2>Approved packs</h2>
    <ul class="failures">${packs}</ul>
    <h2 id="boards">Launch board</h2>
    <ul class="failures">${boards}</ul>
  </section>
</main>`;
  return layout(config, 'Zar launch', 'launch', body, look);
}

export function launchPreview(
  config: Config,
  input: {
    title: string;
    kind: 'item' | 'pack';
    id: string;
    tierLabel: string;
    limit: number;
    legs: PreviewLeg[];
    error?: string;
  },
  look: Look = DEFAULT_LOOK
): string {
  const rows = input.legs
    .map((leg) => {
      const notes: string[] = [];
      if (!leg.check.ok && leg.check.reason) notes.push(leg.check.reason);
      if (!leg.inPlan) notes.push(`${input.tierLabel} covers ${input.limit} channels.`);
      const state = notes.length ? (leg.check.ok ? 'Past the plan' : 'Will be skipped') : 'Ready';
      const warning = notes
        .map((note) => `<p class="note warn" role="status">${esc(note)}</p>`)
        .join('');
      return `<article class="row">
        <header><h2>${esc(platformLabel(leg.channel.platform))}</h2><span>${esc(state)}</span></header>
        <p class="meta">${esc(leg.channel.name)}</p>
        <div class="preview">${richText(leg.caption)}</div>
        ${warning}
      </article>`;
    })
    .join('');
  const field = input.kind === 'pack' ? 'pack' : 'item';
  const body = `<main>
  <p class="kicker">PostiZar Web App</p>
  <p class="lede">${esc(input.title)}. Check each channel, then launch. Channels that fail the check are not sent.</p>
  ${banner('', input.error || '')}
  <div class="list">${rows || '<p class="empty">No connected channels.</p>'}</div>
  <form class="actions" method="post" action="${href(config, '/launch')}">
    <input type="hidden" name="${field}" value="${esc(input.id)}">
    <button class="approve" type="submit"${input.legs.length ? '' : ' disabled'}>Launch</button>
    <a class="change" href="${href(config, '/launch')}">Back</a>
  </form>
</main>`;
  return layout(config, 'Zar launch', 'launch', body, look);
}

export function launchBoard(
  config: Config,
  launch: LaunchRecord,
  legs: LaunchLeg[],
  notice = '',
  error = '',
  look: Look = DEFAULT_LOOK
): string {
  const label = (status: string) => (status === 'sent' ? 'Sent' : status === 'queued' ? 'Queued' : 'Failed');
  const rows = legs
    .map((leg) => {
      const retry =
        leg.status === 'failed'
          ? `<form method="post" action="${href(config, `/launch/${encodeURIComponent(launch.id)}/retry/${encodeURIComponent(leg.id)}`)}"><button type="submit">Retry</button></form>`
          : '';
      return `<article class="row">
        <header><h2>${esc(platformLabel(leg.platform))}</h2><span>${label(leg.status)}</span></header>
        <p class="meta">${esc(leg.channelName)}</p>
        <div class="preview">${richText(leg.caption)}</div>
        ${leg.reason ? `<p class="note${leg.status === 'failed' ? ' warn' : ''}">${esc(leg.reason)}</p>` : ''}
        ${retry}
      </article>`;
    })
    .join('');
  const body = `<main>
  <p class="kicker">PostiZar Web App</p>
  <p class="lede">${esc(launch.title)}</p>
  ${banner(notice, error)}
  <div class="list">${rows}</div>
  <p class="actions"><a class="change" href="${href(config, '/launch')}">All launches</a></p>
</main>`;
  return layout(config, 'Zar launch', 'board', body, look);
}

export function composePage(config: Config, error = '', look: Look = DEFAULT_LOOK): string {
  const options = DEFAULT_LINK_PLATFORMS.map(
    (platform) => `<option value="${platform}">${esc(platformLabel(platform))}</option>`
  ).join('');
  const body = `<main>
    <p class="lede">Write the caption once. It is saved as a draft. It does not go out until you approve it.</p>
    ${banner('', error)}
    <form class="sheet" method="post" action="${href(config, '/compose')}">
      <label>Channel
        <select name="platform">${options}</select>
      </label>
      <label>Caption
        <textarea name="caption" rows="8" required placeholder="Write it once. The link sheet tags your own sites."></textarea>
      </label>
      <label>Scheduled time <span class="hint">${esc(config.timeZone)}</span>
        <input name="when" required placeholder="2026-12-20 09:00">
      </label>
      <button class="approve" type="submit">Save as a draft</button>
    </form>
  </main>`;
  return layout(config, 'Compose', 'compose', body, look);
}

export function calendarPage(
  config: Config,
  days: { label: string; items: QueueItem[] }[],
  look: Look = DEFAULT_LOOK
): string {
  const body = days.length
    ? days
        .map(
          (day) => `<section class="panel">
            <h2>${esc(day.label)}</h2>
            <ul class="failures">${day.items
              .map(
                (item) =>
                  `<li><strong>${esc(platformLabel(item.platform))}</strong> ${esc(item.status)} · ${esc(formatWhen(item.scheduledAt, config.timeZone))}</li>`
              )
              .join('')}</ul>
          </section>`
        )
        .join('')
    : '<p class="empty">Nothing is on the calendar yet.</p>';
  return layout(
    config,
    'Calendar',
    'calendar',
    `<main><p class="lede">Every draft and approved post on this desk, by day. The PostiZar engine still holds the live calendar.</p>${body}</main>`,
    look
  );
}

export function channelsPage(
  config: Config,
  channels: { name: string; platform: string; route: string }[],
  look: Look = DEFAULT_LOOK
): string {
  const rows = channels.length
    ? channels
        .map(
          (channel) =>
            `<article class="row"><header><h2>${esc(platformLabel(channel.platform))}</h2><span>${esc(channel.route === 'zernio' ? 'Bridge' : 'Engine')}</span></header><p class="meta">${esc(channel.name)}</p></article>`
        )
        .join('')
    : '<p class="empty">No channel is connected yet. Connect them on the PostiZar main page, then come back.</p>';
  return layout(
    config,
    'Connected channels',
    'channels',
    `<main><p class="lede">These are the channels Zar launch can reach. The plan caps how many go out in one click.</p><div class="list">${rows}</div></main>`,
    look
  );
}

export function logsPage(config: Config, events: DeskEvent[], look: Look = DEFAULT_LOOK): string {
  const rows = events.length
    ? events
        .map(
          (event) =>
            `<li><span>${esc(eventLabel(event.action))}</span> ${esc(event.detail)} <time>${esc(formatWhen(event.createdAt, config.timeZone))}</time></li>`
        )
        .join('')
    : '<li>No log yet.</li>';
  return layout(
    config,
    'Logs',
    'logs',
    `<main><p class="lede">What this desk has queued, approved, skipped, or launched.</p><section class="log"><ul>${rows}</ul></section></main>`,
    look
  );
}

export function planPage(config: Config, look: Look = DEFAULT_LOOK): string {
  const current = config.tier;
  const card = (id: string, label: string, limit: number, note: string) =>
    `<article class="stat${current === id ? ' on' : ''}"><span>${current === id ? 'Your plan' : 'Plan'}</span><strong>${label}</strong><p>${limit} channels in one Zar launch. ${note}</p></article>`;
  const body = `<main>
    <p class="lede">The plan only limits how many channels one click can reach. Approval still comes first. Results vary.</p>
    <div class="stats">
      ${card('basic', 'Basic', 3, 'One brand, a short list.')}
      ${card('pro', 'Pro', 15, 'The everyday desk.')}
      ${card('pro+', 'Pro+', 40, 'Many channels, one approval.')}
    </div>
    <section class="panel">
      <h2>On every plan</h2>
      <ul class="prompts">
        <li>Drafts wait until you approve them.</li>
        <li>Zar launch previews each channel and checks the format.</li>
        <li>The board shows queued, sent, or failed, with a retry.</li>
        <li>Tagged links stay on your own sites. Results vary.</li>
      </ul>
    </section>
  </main>`;
  return layout(config, 'Plan and tier', 'plan', body, look);
}

export function settingsPage(config: Config, look: Look = DEFAULT_LOOK): string {
  const body = `<main>
    <p class="lede">Colour lives here, not in the top bar. The edge button still switches day and night from any page.</p>
    <section class="panel">
      <h2>Colour theme</h2>
      ${themeBar(config, look)}
    </section>
    <section class="panel">
      <h2>This desk</h2>
      <p class="meta">${esc(modeLine(config))}</p>
    </section>
  </main>`;
  return layout(config, 'Settings', 'settings', body, look);
}

export function howPage(config: Config, look: Look = DEFAULT_LOOK): string {
  const steps = [
    ['1', 'Connect channels', 'Connect the channels on the PostiZar main page. This desk reads them. It does not replace that connection.'],
    ['2', 'Write once', 'Compose a caption, or import a pack. One video can carry a caption for each platform.'],
    ['3', 'Preview per channel', 'Zar launch shows the caption the way each channel will get it, including the tagged link.'],
    ['4', 'Approve', 'Nothing is scheduled until you approve. Skip leaves it off the calendar.'],
    ['5', 'Zar launch', 'One click sends the approved post to every connected channel inside your plan.'],
    ['6', 'Watch the board', 'Each channel comes back queued, sent, or failed, with the reason and a retry.'],
  ]
    .map(
      ([n, title, text]) =>
        `<li class="step"><span>${n}</span><div><h2>${title}</h2><p>${text}</p></div></li>`
    )
    .join('');
  const body = `<main>
    <p class="lede">Six steps. The same order every time. Results vary.</p>
    <ol class="steps">${steps}</ol>
  </main>`;
  return layout(config, 'How it works', 'how', body, look);
}

export function forMePage(config: Config, look: Look = DEFAULT_LOOK): string {
  const body = `<main>
    <p class="lede">For a View Buy It member who already makes the content. PostiZar Pro is the desk that holds it until you say yes. Results vary.</p>
    <div class="stats">
      <article class="stat"><span>Time</span><strong>One sitting</strong><p>Write it once. You are not opening a fresh box for every channel.</p></article>
      <article class="stat"><span>Control</span><strong>One approval</strong><p>That approval is what lets Zar launch fire. A draft never launches.</p></article>
      <article class="stat"><span>Brand</span><strong>Same voice</strong><p>Each channel gets its own caption and its own tagged link, from one pack.</p></article>
      <article class="stat"><span>Proof</span><strong>A board</strong><p>You can see what queued, what was sent, and what failed. Results vary.</p></article>
    </div>
    <section class="panel">
      <h2>What each plan covers</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Plan</th><th>Channels in one launch</th><th>What you use it for</th></tr></thead>
          <tbody>
            <tr><td>Basic</td><td>3</td><td>One brand, a short list of channels.</td></tr>
            <tr><td>Pro</td><td>15</td><td>A member posting most days, with tagged links and a weekly look at results.</td></tr>
            <tr><td>Pro+</td><td>40</td><td>Several brands, or a small agency, still with one approval.</td></tr>
          </tbody>
        </table>
      </div>
      <p class="meta">Results vary. The plan does not promise views, sales, or followers.</p>
    </section>
    <section class="panel">
      <h2>A member's path</h2>
      <ol class="prompts">
        <li>Make the piece with your own apps.</li>
        <li>Drop it in here, with the caption and the link.</li>
        <li>Approve it.</li>
        <li>Zar launch sends it to the channels on your plan.</li>
        <li>Read the board and this week's page. Results vary.</li>
      </ol>
    </section>
  </main>`;
  return layout(config, 'What it does for me', 'for-me', body, look);
}

export function useCasesPage(config: Config, look: Look = DEFAULT_LOOK): string {
  const cases: { title: string; who: string; steps: { text: string; image: string; alt: string }[] }[] = [
    {
      title: 'A partner blogger launches a new post',
      who: 'One article, then the same story on every channel they have connected.',
      steps: [
        { text: 'Write the post once in Compose.', image: '/assets/use-cases/compose.png', alt: 'Compose page in PostiZar Pro' },
        { text: 'Check the tagged link on the link sheet.', image: '/assets/use-cases/links.png', alt: 'Link sheet in PostiZar Pro' },
        { text: 'Approve it on the queue.', image: '/assets/use-cases/queue.png', alt: 'Approval queue in PostiZar Pro' },
        { text: 'Zar launch sends it. The board shows each channel. Results vary.', image: '/assets/use-cases/board.png', alt: 'Zar launch board in PostiZar Pro' },
      ],
    },
    {
      title: 'A local business posts a weekly offer',
      who: 'The same offer, on a set morning, without retyping it.',
      steps: [
        { text: 'Put the offer and the time in Compose.', image: '/assets/use-cases/compose.png', alt: 'Compose page with a caption and a time' },
        { text: 'See the day on the calendar.', image: '/assets/use-cases/calendar.png', alt: 'Calendar in PostiZar Pro' },
        { text: 'Approve it when the wording is right.', image: '/assets/use-cases/queue.png', alt: 'Queue waiting for approval' },
      ],
    },
    {
      title: 'A member promotes a VBI app',
      who: 'The caption carries the affiliate line, and the link carries their code.',
      steps: [
        { text: 'Write the caption with the line “Affiliate link: we may earn a commission.”', image: '/assets/use-cases/compose.png', alt: 'Compose page for a member caption' },
        { text: 'Keep the member code on the link sheet.', image: '/assets/use-cases/links.png', alt: 'Link sheet with a code column' },
        { text: 'Approve, then launch. Results vary.', image: '/assets/use-cases/board.png', alt: 'Launch board after a member post' },
      ],
    },
    {
      title: 'A creator reuses one video',
      who: 'One file, a caption per platform, then one launch.',
      steps: [
        { text: 'Import the pack. The video is attached once.', image: '/assets/use-cases/import.png', alt: 'Import a pack page' },
        { text: 'Approve the drafts that look right.', image: '/assets/use-cases/queue.png', alt: 'Drafts from a pack on the queue' },
        { text: 'Preview each channel, then Zar launch the pack.', image: '/assets/use-cases/preview.png', alt: 'Per-channel preview before launch' },
        { text: 'Read the board. Results vary.', image: '/assets/use-cases/board.png', alt: 'Board after a pack launch' },
      ],
    },
    {
      title: 'An agency on Pro+ handles many channels',
      who: 'Up to 40 channels in one launch, still behind one approval.',
      steps: [
        { text: 'The plan page shows Pro+ and the 40-channel cap.', image: '/assets/use-cases/plan.png', alt: 'Plan and tier page' },
        { text: 'Connected channels lists what Zar launch can reach.', image: '/assets/use-cases/channels.png', alt: 'Connected channels page' },
        { text: 'One approval, then the board names every channel. Results vary.', image: '/assets/use-cases/board.png', alt: 'Launch board for many channels' },
      ],
    },
  ];
  const blocks = cases
    .map(
      (item) => `<section class="panel case">
        <h2>${esc(item.title)}</h2>
        <p class="lede">${esc(item.who)}</p>
        <ol class="case-steps">
          ${item.steps
            .map(
              (step, index) => `<li>
                <span>${index + 1}</span>
                <div>
                  <p>${esc(step.text)}</p>
                  <img src="${href(config, step.image)}" alt="${esc(step.alt)}">
                </div>
              </li>`
            )
            .join('')}
        </ol>
      </section>`
    )
    .join('');
  return layout(
    config,
    'Use cases',
    'use-cases',
    `<main><p class="lede">Five ways people use the desk. The pictures are the real screens, from mock mode. Results vary.</p>${blocks}</main>`,
    look
  );
}

const css = `
:root {
  --band: #8d2f32;
  --brown: #3a2418;
  --clay: #8c3b32;
  --warn: #a86a28;
}
html[data-mode="dark"] {
  --well: #120c0a;
  --paper: #1b1310;
  --card: #2a1c18;
  --ink: #f7f0e8;
  --muted: #d4c4b8;
  --line: #4a332c;
  --shade: rgba(8, 4, 2, 0.62);
  --inset: rgba(0, 0, 0, 0.4);
  --raise: rgba(255, 244, 230, 0.05);
  --input: #16100e;
}
html[data-mode="light"] {
  --well: #ead9c8;
  --paper: #f6efe6;
  --card: #fffaf4;
  --ink: #24160f;
  --muted: #5c463c;
  --line: #e0cfc0;
  --shade: rgba(48, 28, 16, 0.18);
  --inset: rgba(48, 28, 16, 0.14);
  --raise: rgba(255, 255, 255, 0.75);
  --input: #fffdf9;
}
html[data-accent="royale"] { --accent-strong: #5c2d86; --accent-ink: #ffffff; --accent-text: #4a2170; }
html[data-accent="gold"] { --accent-strong: #8a6420; --accent-ink: #fffaf0; --accent-text: #6d4e12; }
html[data-accent="green"] { --accent-strong: #1d5c36; --accent-ink: #f4fff6; --accent-text: #1d5c36; }
html[data-accent="yellow"] { --accent-strong: #8a6a12; --accent-ink: #fffdf4; --accent-text: #6d5210; }
html[data-accent="orange"] { --accent-strong: #a34b1c; --accent-ink: #fff8f3; --accent-text: #8a3e12; }
html[data-accent="pink"] { --accent-strong: #a86b7c; --accent-ink: #fff8f8; --accent-text: #7a4554; }
html[data-mode="dark"][data-accent="royale"] { --accent-strong: #7c4db8; --accent-ink: #ffffff; --accent-text: #eadcf8; }
html[data-mode="dark"][data-accent="gold"] { --accent-strong: #c6a15a; --accent-ink: #1c1408; --accent-text: #f3e0a8; }
html[data-mode="dark"][data-accent="green"] { --accent-strong: #2f7a45; --accent-ink: #f4fff6; --accent-text: #b7e4c4; }
html[data-mode="dark"][data-accent="yellow"] { --accent-strong: #e0c15a; --accent-ink: #241c08; --accent-text: #f6e7a8; }
html[data-mode="dark"][data-accent="orange"] { --accent-strong: #c4622d; --accent-ink: #fff8f3; --accent-text: #f3c2a4; }
html[data-mode="dark"][data-accent="pink"] { --accent-strong: #c48b9a; --accent-ink: #2a1218; --accent-text: #f3d5dc; }
* { box-sizing: border-box; }
:focus-visible { outline: 2px solid #e4c56a; outline-offset: 3px; }
body {
  margin: 0;
  color: var(--ink);
  background:
    radial-gradient(1200px 480px at 100% -10%, color-mix(in srgb, var(--accent-strong) 16%, transparent), transparent 55%),
    var(--well);
  font-family: "Source Sans 3", "Segoe UI", sans-serif;
  font-size: 18px;
  line-height: 1.55;
}
.shell { display: flex; min-height: 100vh; align-items: stretch; }
.side {
  width: 280px; flex: none; position: sticky; top: 0; height: 100vh; overflow: auto;
  padding: 28px 18px 32px;
  color: #f7f1e8;
  background:
    radial-gradient(420px 220px at 0% 0%, rgba(228, 197, 106, 0.16), transparent 60%),
    linear-gradient(180deg, #3b2268 0%, #241438 46%, #160e14 100%);
  border-right: 1px solid rgba(228, 197, 106, 0.45);
  box-shadow: 12px 0 40px rgba(12, 6, 16, 0.28);
}
.brand { display: flex; gap: 12px; align-items: center; color: inherit; text-decoration: none; padding: 0 8px 22px; }
.brand-kicker { display: block; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #e4c56a; }
.brand-name { display: block; font-family: Fraunces, Georgia, serif; font-size: 26px; line-height: 1; letter-spacing: -0.03em; }
.mark {
  width: 22px; height: 22px; border-radius: 50%; flex: none;
  border: 2px solid #e4c56a;
  box-shadow: 0 0 0 4px rgba(228, 197, 106, 0.15);
}
.nav { display: flex; flex-direction: column; gap: 18px; }
.group h2 {
  margin: 0 0 6px; padding: 0 10px;
  font-family: "Source Sans 3", "Segoe UI", sans-serif;
  font-size: 11px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: #e4c56a;
}
.group ul { list-style: none; margin: 0; padding: 0; }
.group a {
  display: block; color: #f7f1e8; text-decoration: none;
  padding: 8px 12px; border-radius: 8px;
}
.group a:hover { background: rgba(255, 255, 255, 0.06); }
.group a[aria-current="page"] {
  background: rgba(228, 197, 106, 0.16);
  box-shadow: inset 3px 0 0 #e4c56a;
  font-weight: 600;
}
.workspace { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.top {
  display: flex; align-items: center; gap: 16px;
  padding: 16px 28px;
  position: sticky; top: 0; z-index: 5;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid color-mix(in srgb, #e4c56a 35%, var(--line));
}
.top-title { flex: 1; min-width: 0; }
.top h1 { margin: 0; font-size: 28px; line-height: 1.1; }
.promise { margin: 2px 0 0; color: var(--muted); font-size: 14px; font-style: italic; }
.badge {
  flex: none; padding: 6px 12px; border-radius: 999px;
  background: linear-gradient(180deg, #f3e0a8, #c6a15a);
  color: #24180c; font-size: 13px; font-weight: 600; letter-spacing: 0.04em;
}
.quick { display: flex; gap: 8px; flex: none; }
.menu-btn {
  display: none; font: inherit; cursor: pointer;
  background: transparent; color: var(--ink); border: 1px solid var(--line); padding: 6px 10px;
}
.content { padding: 28px 36px 12px; width: 100%; min-width: 0; max-width: 1180px; }
.panel, .sheet, .list, .stats { min-width: 0; max-width: 100%; }
.edge-toggle { position: fixed; left: 262px; top: 46%; z-index: 30; }
.edge-toggle button {
  font: inherit; cursor: pointer; writing-mode: vertical-rl;
  padding: 14px 8px; border-radius: 0 10px 10px 0;
  background: linear-gradient(180deg, #f3e0a8, #c6a15a);
  color: #24180c; border: 1px solid #8a6420; font-weight: 600;
  box-shadow: 4px 8px 18px rgba(20, 10, 8, 0.28);
}
.backdrop { position: fixed; inset: 0; background: rgba(12, 8, 10, 0.45); z-index: 20; }
.themes {
  display: flex; flex-wrap: wrap; gap: 16px 28px; align-items: center;
  margin-top: 8px;
}
.theme-set { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.theme-label {
  font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--muted); margin-right: 4px;
}
.swatch, .day {
  font: inherit; cursor: pointer; color: var(--ink);
  background: var(--card); border: 2px solid var(--band);
  padding: 5px 10px 5px 8px;
  box-shadow: 0 2px 0 var(--brown);
}
.swatch::before {
  content: ""; display: inline-block; width: 12px; height: 12px; margin-right: 6px;
  border-radius: 50%; background: var(--swatch); vertical-align: -1px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.25);
}
.day { padding: 5px 12px; }
.swatch[aria-pressed="true"], .day[aria-pressed="true"] {
  background: var(--accent-strong); color: var(--accent-ink); border-color: var(--accent-strong);
  box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--accent-strong);
}
h1, .content h2, .step h2 { font-family: Fraunces, Georgia, serif; font-weight: 560; letter-spacing: -0.03em; }
.content h2 { font-size: 26px; margin: 0 0 8px; }
h3 { font-family: Fraunces, Georgia, serif; font-size: 18px; font-weight: 560; margin: 0 0 8px; }
.lede { color: var(--muted); max-width: 44em; margin-top: 0; }
.kicker { display: block; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--accent-text); font-weight: 600; margin-bottom: 8px; }
.panel, .banner, .sheet, .stat, .log, .aside, pre, .table-wrap {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--card) 86%, var(--accent-strong)) 0%, var(--card) 38%);
  border: 1px solid color-mix(in srgb, #e4c56a 42%, var(--line));
  border-radius: 16px;
  padding: 26px 28px;
  box-shadow:
    inset 0 1px 0 var(--raise),
    0 1px 0 rgba(90, 50, 20, 0.25),
    0 18px 40px var(--shade);
}
.banner { margin-top: 16px; }
.banner.bad { color: var(--clay); }
.panel { margin-top: 22px; }
.insight header { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; }
.insight header p { margin: 0; color: var(--muted); font-style: italic; }
.prompts { margin: 14px 0 0; padding-left: 1.2em; }
.prompts li { margin: 6px 0; }
.insight-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 18px; }
.insight-grid ul { list-style: none; padding: 0; margin: 0; }
.insight-grid li { padding: 6px 0; border-bottom: 1px solid var(--line); }
.insight-grid li span, .insight-grid .suggest { color: var(--muted); }
.suggest strong { color: var(--accent-text); }
.tabs { display: flex; gap: 18px; margin: 22px 0 12px; }
.tabs a { color: var(--muted); text-decoration: none; }
.tabs a.on { color: var(--ink); font-weight: 600; }
.tabs span { color: var(--accent-text); }
.list {
  background: color-mix(in srgb, var(--well) 80%, #000);
  border: 1px solid color-mix(in srgb, #e4c56a 28%, var(--line));
  border-radius: 18px;
  padding: 18px;
  box-shadow: inset 0 10px 24px var(--inset);
}
.row {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--card) 90%, #fff) 0%, var(--card) 40%);
  border: 1px solid color-mix(in srgb, #e4c56a 40%, var(--line));
  border-radius: 14px;
  padding: 22px 26px;
  margin: 0 0 16px;
  box-shadow:
    inset 0 1px 0 var(--raise),
    0 10px 24px var(--shade);
}
.row:last-child { margin-bottom: 0; }
.row header { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; }
.row time { color: var(--muted); white-space: nowrap; }
.preview { margin: 12px 0; overflow-wrap: anywhere; }
.list, .row { max-width: 100%; }
.preview a { color: var(--accent-text); }
.meta, .note { color: var(--muted); margin: 6px 0; font-size: 15px; }
.note.warn {
  color: #f6e7a8;
  background: #3a2410;
  border: 1px solid #e4c56a;
  border-radius: 10px;
  padding: 10px 12px;
  font-weight: 600;
}
html[data-mode="light"] .note.warn {
  color: #6d3b08;
  background: #fff4dc;
  border-color: #a86a28;
}
.actions { display: flex; gap: 12px; align-items: center; margin-top: 16px; flex-wrap: wrap; }
button, .change {
  font: inherit; cursor: pointer; text-decoration: none;
  border: 2px solid var(--brown); background: var(--card); color: var(--ink);
  padding: 8px 16px;
  box-shadow: 0 2px 0 var(--brown);
}
button.approve { background: var(--accent-strong); color: var(--accent-ink); border-color: var(--accent-strong); }
button.skip { border-color: transparent; background: transparent; box-shadow: none; color: var(--clay); text-decoration: underline; text-underline-offset: 3px; padding-left: 4px; }
button.swatch, button.day {
  background: var(--card); color: var(--ink); border: 2px solid var(--band);
  box-shadow: 0 2px 0 var(--brown); padding: 5px 10px 5px 8px;
}
button.day { padding: 5px 12px; }
button.swatch[aria-pressed="true"], button.day[aria-pressed="true"] {
  background: var(--accent-strong); color: var(--accent-ink); border-color: var(--accent-strong);
  box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--accent-strong);
}
button:disabled { opacity: 0.45; cursor: not-allowed; }
form.sheet { display: grid; gap: 16px; margin-top: 22px; min-width: 0; max-width: 100%; }
.sheet .table-wrap { max-width: 100%; overflow-x: auto; }
.sheet table { width: 100%; table-layout: fixed; }
.sheet td input, .sheet th { min-width: 0; }
label { display: grid; gap: 8px; font-weight: 600; }
.hint { font-weight: 400; color: var(--muted); }
input, textarea {
  font: inherit; color: var(--ink); background: var(--input);
  border: 2px solid var(--brown); padding: 10px 12px; width: 100%;
}
textarea { resize: vertical; }
.aside, pre, .table-wrap, .log { margin-top: 22px; }
pre { overflow: auto; font-size: 15px; }
.path { font-family: ui-monospace, monospace; }
.table-wrap { overflow-x: auto; padding: 8px 12px 16px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin: 22px 0; }
.stat { min-width: 0; overflow-wrap: anywhere; }
.stat span { display: block; color: var(--muted); font-size: 14px; }
.stat strong {
  font-family: Fraunces, Georgia, serif;
  font-size: clamp(22px, 2.2vw, 34px);
  font-weight: 560;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.failures { list-style: none; padding: 0; margin: 8px 0 0; }
.failures li { padding: 10px 0; border-bottom: 1px solid var(--line); }
.failures a:any-link, .content a:not(.change):any-link {
  color: #f3e0a8;
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-decoration-color: #e4c56a;
  text-underline-offset: 3px;
}
html[data-mode="light"] .failures a:any-link,
html[data-mode="light"] .content a:not(.change):any-link {
  color: #4a2170;
  text-decoration-color: #4a2170;
}
.failures a:hover, .content a:not(.change):hover {
  color: #fff6d4;
  text-decoration-color: #fff6d4;
  background: rgba(228, 197, 106, 0.18);
}
html[data-mode="light"] .failures a:hover,
html[data-mode="light"] .content a:not(.change):hover {
  color: #6d4e12;
  text-decoration-color: #6d4e12;
  background: rgba(74, 33, 112, 0.08);
}
.failures a:focus-visible, .content a:not(.change):focus-visible {
  outline: 2px solid #e4c56a;
  outline-offset: 3px;
  border-radius: 4px;
}
.tabs a { color: var(--muted); text-decoration: none; }
.tabs a.on { color: var(--ink); font-weight: 600; }
.tabs a:hover { color: var(--ink); text-decoration: none; }
.failures span { display: block; color: var(--muted); }
.channel { padding: 8px 0; }
.channel ul { list-style: none; padding: 0; margin: 0; display: flex; gap: 18px; flex-wrap: wrap; }
.empty { color: var(--muted); padding: 8px; }
.log ul { list-style: none; padding: 0; margin: 10px 0 0; }
.log li { padding: 4px 0; color: var(--muted); }
.log span { color: var(--ink); font-weight: 600; margin-right: 8px; }
.steps, .case-steps { list-style: none; margin: 22px 0 0; padding: 0; display: grid; gap: 16px; }
.step, .case-steps li { display: grid; grid-template-columns: auto 1fr; gap: 16px; align-items: start; }
.step > span, .case-steps li > span {
  width: 36px; height: 36px; display: grid; place-items: center;
  border-radius: 50%; background: linear-gradient(180deg, #f3e0a8, #c6a15a); color: #24180c; font-weight: 700;
}
.case-steps img { width: 100%; max-width: 640px; margin-top: 10px; border-radius: 12px; border: 1px solid var(--line); }
.stat.on { box-shadow: inset 0 0 0 2px #e4c56a, 0 18px 40px var(--shade); }
.stat p { margin: 8px 0 0; color: var(--muted); font-size: 15px; }
.welcome { margin-bottom: 18px; }
select { font: inherit; color: var(--ink); background: var(--input); border: 2px solid var(--brown); padding: 10px 12px; width: 100%; }
.colophon { margin-top: auto; padding: 18px 36px 28px; color: var(--muted); font-size: 14px; }
.colophon p { margin: 4px 0; }
.fine { max-width: 52em; }
@media (max-width: 1200px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .menu-btn { display: inline-block; }
  .side { position: fixed; z-index: 40; transform: translateX(-105%); transition: transform 0.18s ease; }
  .side.open { transform: none; }
  .edge-toggle, .menu-open .edge-toggle, .quick .edge-toggle {
    position: static; left: auto; right: auto; top: auto; bottom: auto; z-index: 1;
  }
  .edge-toggle button {
    writing-mode: horizontal-tb;
    padding: 7px 12px;
    font-size: 13px;
    border-radius: 999px;
  }
  .content { padding: 20px 16px 24px; }
  .top { padding: 14px 16px; flex-wrap: wrap; }
  .quick { width: 100%; }
  .stats, .insight-grid { grid-template-columns: 1fr; }
  .sheet table, .sheet thead, .sheet tbody, .sheet tr, .sheet th, .sheet td { display: block; width: auto; }
  .sheet thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .sheet tr { margin: 0 0 14px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .sheet td { border: 0; padding: 8px 0; }
  .sheet td::before {
    content: attr(data-label);
    display: block;
    margin-bottom: 4px;
    font-size: 12px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .row header, .insight header { display: block; }
  .row time { display: block; margin-top: 4px; }
  .colophon { padding: 16px; }
}
`;
