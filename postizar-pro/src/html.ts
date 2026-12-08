import type { Config } from './config.ts';
import type { DeskEvent, LaunchLeg, LaunchRecord, LinkCode, QueueItem, QueueStatus } from './db.ts';
import type { DigestReport } from './digest.ts';
import type { Insight } from './insight.ts';
import type { PreviewLeg } from './launch.ts';
import { platformLabel } from './platforms.ts';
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
      ? 'Postiz is in mock mode, so you can look around without keys.'
      : 'Postiz is live.';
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

function themeBar(config: Config, look: Look): string {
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
      <span class="theme-label">Day</span>
      ${day('light', 'Day')}
      ${day('dark', 'Night')}
    </div>
  </form>`;
}

function layout(config: Config, title: string, current: string, body: string, look: Look = DEFAULT_LOOK): string {
  const link = (path: string, id: string, label: string) =>
    `<a href="${href(config, path)}"${current === id ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!doctype html>
<html lang="en" data-accent="${look.accent}" data-mode="${look.mode}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · PostiZar Pro</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='6' fill='none' stroke='%236b3fa0' stroke-width='2'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,560;9..144,650&family=Source+Sans+3:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<div class="page">
<header class="mast">
  <a class="wordmark" href="${href(config, '/')}">
    <span class="mark" aria-hidden="true"></span>
    <span>
      <span class="kicker">View Buy It</span>
      <span class="name">PostiZar Pro</span>
    </span>
  </a>
  <p class="promise">Nothing posts until you approve it.</p>
</header>
${themeBar(config, look)}
<nav class="nav">
  ${link('/', 'queue', 'Approval queue')}
  ${link('/import', 'import', 'Import a pack')}
  ${link('/links', 'links', 'Link sheet')}
  ${link('/digest', 'digest', 'This week')}
  ${link('/launch', 'launch', 'Zar launch')}
</nav>
${body}
<footer class="colophon">
  <p>Powered by open-source Postiz (AGPL-3.0)</p>
  <p class="fine">${esc(modeLine(config))}</p>
</footer>
</div>
<script>
document.querySelectorAll('form.themes input[name="next"]').forEach(function (input) {
  input.value = location.pathname + location.search;
});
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
  const body = `
<main>
  <h1>Approval queue</h1>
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
    item.route === 'zernio' ? 'Zernio bridge' : 'Postiz draft',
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
  <h1>Change · ${esc(platformLabel(item.platform))}</h1>
  <p class="lede">Saving keeps this as a draft. It is not scheduled until you approve it.</p>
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
  <h1>Import a pack</h1>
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
        <td><input name="platform" value="${esc(code.platform)}" placeholder="youtube"></td>
        <td><input name="source" value="${esc(code.utmSource)}" placeholder="youtube"></td>
        <td><input name="medium" value="${esc(code.utmMedium)}" placeholder="social"></td>
        <td><input name="campaign" value="${esc(code.utmCampaign)}" placeholder="from the pack"></td>
        <td><input name="param" value="${esc(code.codeParam)}" placeholder="coupon"></td>
        <td><input name="value" value="${esc(code.codeValue)}" placeholder="optional"></td>
      </tr>`
    )
    .join('');
  const body = `
<main>
  <h1>Link sheet</h1>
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
        ${report.mock ? '<p class="note warn">Sample figures from mock mode. They are not live counts. Results vary.</p>' : '<p class="meta">Results vary. These are the figures Postiz returned.</p>'}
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
  <h1>This week</h1>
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
  <h1>Sign in</h1>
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
  const body = `<main><h1>That did not work</h1>${banner('', message)}<p><a href="${href(config, '/')}">Back to the queue</a></p></main>`;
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
  <h1>Zar launch</h1>
  <p class="lede">One approved post, or a whole approved pack, goes to every connected channel in one click. A draft cannot launch.</p>
  ${banner(input.notice || '', input.error || '')}
  <p class="meta">${esc(input.tierLabel)} covers ${input.limit} channels.</p>
  <section class="panel">
    <h2>Approved posts</h2>
    <ul class="failures">${posts}</ul>
    <h2>Approved packs</h2>
    <ul class="failures">${packs}</ul>
    <h2>Launch board</h2>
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
      const state = !leg.inPlan ? 'Past the plan' : leg.check.ok ? 'Ready' : 'Needs a fix';
      const reason = !leg.inPlan
        ? `${input.tierLabel} covers ${input.limit} channels.`
        : leg.check.reason;
      return `<article class="row">
        <header><h2>${esc(platformLabel(leg.channel.platform))}</h2><span>${esc(state)}</span></header>
        <p class="meta">${esc(leg.channel.name)}</p>
        <div class="preview">${richText(leg.caption)}</div>
        ${reason ? `<p class="note${leg.check.ok && leg.inPlan ? '' : ' warn'}">${esc(reason)}</p>` : ''}
      </article>`;
    })
    .join('');
  const field = input.kind === 'pack' ? 'pack' : 'item';
  const body = `<main>
  <p class="kicker">PostiZar Web App</p>
  <h1>Zar launch</h1>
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
  <h1>Zar launch</h1>
  <p class="lede">${esc(launch.title)}</p>
  ${banner(notice, error)}
  <div class="list">${rows}</div>
  <p class="actions"><a class="change" href="${href(config, '/launch')}">All launches</a></p>
</main>`;
  return layout(config, 'Zar launch', 'launch', body, look);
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
:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }
body {
  margin: 0;
  color: var(--ink);
  background:
    radial-gradient(900px 380px at 0% -10%, color-mix(in srgb, var(--accent-strong) 22%, transparent), transparent 60%),
    var(--well);
  font-family: "Source Sans 3", "Segoe UI", sans-serif;
  font-size: 18px;
  line-height: 1.5;
}
.page {
  max-width: 1040px;
  margin: 0 auto;
  padding: 32px 28px 72px;
}
.mast { display: flex; justify-content: space-between; gap: 24px; align-items: end; }
.wordmark { display: flex; gap: 14px; align-items: center; color: inherit; text-decoration: none; }
.mark {
  width: 22px; height: 22px; border-radius: 50%;
  border: 2px solid var(--accent-strong);
  box-shadow: 0 0 0 4px var(--paper), 0 0 0 6px var(--accent-strong);
  flex: none;
}
.kicker {
  display: block; font-size: 12px; letter-spacing: 0.16em;
  text-transform: uppercase; color: var(--accent-text); font-weight: 600;
}
.name {
  display: block; font-family: Fraunces, Georgia, serif;
  font-size: 36px; font-weight: 650; letter-spacing: -0.03em; line-height: 1;
}
.promise { margin: 0; color: var(--muted); font-style: italic; max-width: 16em; text-align: right; }
.themes {
  display: flex; flex-wrap: wrap; gap: 14px 22px; align-items: center;
  margin-top: 22px; padding: 16px 18px;
  background: var(--well);
  border: 3px solid var(--band);
  box-shadow: inset 0 8px 16px var(--inset), 0 1px 0 var(--brown);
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
.nav { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 18px 0 8px; }
.nav a { color: var(--ink); text-decoration: none; padding: 8px 0 10px; }
.nav a[aria-current="page"] { color: var(--accent-text); box-shadow: inset 0 -3px 0 var(--accent-strong); font-weight: 600; }
h1 { font-family: Fraunces, Georgia, serif; font-weight: 560; font-size: 40px; letter-spacing: -0.03em; margin: 22px 0 0; }
h2 { font-family: Fraunces, Georgia, serif; font-weight: 560; font-size: 28px; margin: 0; }
h3 { font-family: Fraunces, Georgia, serif; font-size: 18px; font-weight: 560; margin: 0 0 8px; }
.lede { color: var(--muted); max-width: 42em; margin-top: 8px; }
.panel, .banner, .sheet, .stat, .log, .aside, pre, .table-wrap {
  background: var(--card);
  border: 3px solid var(--band);
  padding: 22px 26px;
  box-shadow:
    inset 0 1px 0 var(--raise),
    0 2px 0 var(--brown),
    0 14px 28px var(--shade);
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
  background: var(--well);
  border: 3px solid var(--band);
  padding: 16px;
  box-shadow: inset 0 10px 22px var(--inset);
}
.row {
  background: var(--card);
  border: 3px solid var(--band);
  padding: 22px 26px;
  margin: 0 0 14px;
  box-shadow:
    inset 0 1px 0 var(--raise),
    0 8px 0 var(--brown),
    0 16px 24px var(--shade);
}
.row:last-child { margin-bottom: 0; }
.row header { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; }
.row time { color: var(--muted); white-space: nowrap; }
.preview { margin: 12px 0; overflow-wrap: anywhere; }
.list, .row { max-width: 100%; }
.preview a { color: var(--accent-text); }
.meta, .note { color: var(--muted); margin: 6px 0; font-size: 15px; }
.note.warn { color: var(--warn); }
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
form.sheet { display: grid; gap: 16px; margin-top: 22px; }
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
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin: 22px 0; }
.stat span { display: block; color: var(--muted); font-size: 14px; }
.stat strong { font-family: Fraunces, Georgia, serif; font-size: 40px; font-weight: 560; }
.failures { list-style: none; padding: 0; margin: 8px 0 0; }
.failures li { padding: 10px 0; border-bottom: 1px solid var(--line); }
.failures span { display: block; color: var(--muted); }
.channel { padding: 8px 0; }
.channel ul { list-style: none; padding: 0; margin: 0; display: flex; gap: 18px; flex-wrap: wrap; }
.empty { color: var(--muted); padding: 8px; }
.log ul { list-style: none; padding: 0; margin: 10px 0 0; }
.log li { padding: 4px 0; color: var(--muted); }
.log span { color: var(--ink); font-weight: 600; margin-right: 8px; }
.colophon { margin-top: 48px; padding-top: 16px; color: var(--muted); font-size: 14px; border-top: 3px solid var(--band); }
.colophon p { margin: 4px 0; }
.fine { max-width: 48em; }
@media (max-width: 800px) {
  .page { padding: 20px 16px 48px; }
  .mast, .row header, .insight header { display: block; }
  .promise { text-align: left; margin-top: 8px; }
  .name { font-size: 30px; }
  h1 { font-size: 32px; }
  .stats, .insight-grid { grid-template-columns: 1fr; }
  .row time { display: block; margin-top: 4px; }
}
`;
