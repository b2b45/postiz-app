import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import type { App } from './approval.ts';
import { approveItem, changeItem, enqueue, restoreItem, skipItem } from './approval.ts';
import type { LinkCode, QueueStatus } from './db.ts';
import { buildDigest } from './digest.ts';
import { DeskError } from './errors.ts';
import {
  calendarPage,
  changePage,
  channelsPage,
  composePage,
  digestPage,
  errorPage,
  forMePage,
  howPage,
  href,
  importPage,
  launchBoard,
  launchHome,
  launchPreview,
  linksPage,
  loginPage,
  logsPage,
  planPage,
  queuePage,
  settingsPage,
  useCasesPage,
} from './html.ts';
import { approvedPacks, connectedChannels, previewLaunch, retryLeg, runLaunch, tierOf } from './launch.ts';
import { formatDay } from './time.ts';
import { contentInsight, loadLibrary } from './insight.ts';
import { importPack } from './importer.ts';
import { deliverDigest, transportFrom } from './notify.ts';
import { canonicalPlatform } from './platforms.ts';
import { DEFAULT_LOOK, lookFromKey, lookKey, parseAccent, parseMode, type Look } from './theme.ts';
import { parseWhen } from './time.ts';

const STATUSES = new Set(['awaiting', 'approved', 'skipped']);
const ASSETS = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '../assets');

function sendAsset(res: ServerResponse, urlPath: string): void {
  const relative = decodeURIComponent(urlPath.slice('/assets/'.length));
  const file = nodePath.resolve(ASSETS, relative);
  if (!file.startsWith(ASSETS + nodePath.sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }
  const type = file.endsWith('.png') ? 'image/png' : file.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' });
  createReadStream(file).pipe(res);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

function cookie(req: IncomingMessage, name: string): string {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function authorized(app: App, req: IncomingMessage): boolean {
  if (!app.config.accessToken) return true;
  const header = req.headers.authorization || '';
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const presented = cookie(req, 'pro_access') || bearer;
  return Boolean(presented) && safeEqual(presented, app.config.accessToken);
}

function pathOf(app: App, req: IncomingMessage): { path: string; url: URL } {
  const host = req.headers.host || 'localhost';
  const url = new URL(req.url || '/', `http://${host}`);
  let pathname = url.pathname;
  const base = app.config.basePath;
  if (base && (pathname === base || pathname.startsWith(`${base}/`))) {
    pathname = pathname.slice(base.length) || '/';
  }
  return { path: pathname, url };
}

function send(res: ServerResponse, status: number, body: string, type: string): void {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(body);
}

function cookieLine(name: string, value: string, config: App['config']): string {
  const cookiePath = config.basePath || '/';
  return `${name}=${encodeURIComponent(value)}; HttpOnly; Path=${cookiePath}; SameSite=Lax; Max-Age=31536000`;
}

function html(res: ServerResponse, status: number, body: string, cookies: string[] = []): void {
  const headers: Record<string, string | string[]> = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(status, headers);
  res.end(body);
}

function resolveLook(app: App, req: IncomingMessage, url: URL): { look: Look; user: string; cookies: string[] } {
  let user = cookie(req, 'pro_user');
  const cookies: string[] = [];
  if (!/^[A-Za-z0-9-]{8,80}$/.test(user)) {
    user = randomUUID();
    cookies.push(cookieLine('pro_user', user, app.config));
  }
  const stored = lookFromKey(app.db.setting(`look:${user}`));
  const fromCookie: Look = {
    accent: parseAccent(cookie(req, 'pro_accent'), stored.accent),
    mode: parseMode(cookie(req, 'pro_mode'), stored.mode),
  };
  const look: Look = {
    accent: url.searchParams.has('accent')
      ? parseAccent(url.searchParams.get('accent'), fromCookie.accent)
      : fromCookie.accent,
    mode: url.searchParams.has('mode')
      ? parseMode(url.searchParams.get('mode'), fromCookie.mode)
      : fromCookie.mode,
  };
  const saved = app.db.setting(`look:${user}`);
  if (!saved || look.accent !== fromCookie.accent || look.mode !== fromCookie.mode || cookies.length) {
    app.db.setSetting(`look:${user}`, lookKey(look));
    cookies.push(cookieLine('pro_accent', look.accent, app.config));
    cookies.push(cookieLine('pro_mode', look.mode, app.config));
  }
  return { look, user, cookies };
}

function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  const query = value.indexOf('?');
  if (query < 0) return value;
  const params = new URLSearchParams(value.slice(query + 1));
  params.delete('accent');
  params.delete('mode');
  const rest = params.toString();
  return value.slice(0, query) + (rest ? `?${rest}` : '');
}

function deskInsight(app: App) {
  const items = app.db.items();
  return contentInsight({
    sheetPlatforms: app.db.codes().map((code) => code.platform),
    waiting: items
      .filter((item) => item.status === 'awaiting')
      .map((item) => ({ platform: item.platform, packId: item.packId })),
    usedPackIds: items.map((item) => item.packId),
    library: loadLibrary(app.config.packsDir),
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  send(res, status, JSON.stringify(body), 'application/json; charset=utf-8');
}

function redirect(res: ServerResponse, app: App, target: string): void {
  const location = target.startsWith('/') ? href(app.config, target) : href(app.config, '/');
  res.writeHead(303, { Location: location });
  res.end();
}

function wantsJson(req: IncomingMessage, path: string): boolean {
  if (path.startsWith('/api/')) return true;
  const accept = req.headers.accept || '';
  return accept.includes('application/json');
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let failed = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(new DeskError('That upload is over 200 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks));
    });
    req.on('error', (error) => {
      if (!failed) reject(error);
    });
  });
}

type FormParts = {
  fields: URLSearchParams;
  file?: { filename: string; data: Buffer };
};

function parseMultipart(body: Buffer, contentType: string): FormParts {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!match) throw new DeskError('The upload was not a valid form.');
  const boundary = (match[1] || match[2] || '').trim();
  const delim = Buffer.from(`--${boundary}`);
  const indexes: number[] = [];
  let from = 0;
  while (from < body.length) {
    const at = body.indexOf(delim, from);
    if (at < 0) break;
    indexes.push(at);
    from = at + delim.length;
  }
  const fields = new URLSearchParams();
  let file: FormParts['file'];
  for (let i = 0; i < indexes.length - 1; i++) {
    let start = indexes[i] + delim.length;
    if (body.subarray(start, start + 2).toString() === '\r\n') start += 2;
    let end = indexes[i + 1];
    if (end >= 2 && body.subarray(end - 2, end).toString() === '\r\n') end -= 2;
    const part = body.subarray(start, end);
    const splitAt = part.indexOf('\r\n\r\n');
    if (splitAt < 0) continue;
    const header = part.subarray(0, splitAt).toString('utf8');
    const data = part.subarray(splitAt + 4);
    const name = /name="([^"]*)"/.exec(header)?.[1] || '';
    const filename = /filename="([^"]*)"/.exec(header)?.[1];
    if (!name) continue;
    if (filename !== undefined) {
      if (filename && data.length) file = { filename, data: Buffer.from(data) };
    } else {
      fields.append(name, data.toString('utf8'));
    }
  }
  return { fields, file };
}

async function formOf(req: IncomingMessage, path: string): Promise<FormParts> {
  const type = req.headers['content-type'] || '';
  const limit = path === '/import' || path === '/api/import' ? 200 * 1024 * 1024 : 1024 * 1024;
  const body = await readBody(req, limit);
  if (type.includes('application/json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8') || '{}') as unknown;
    } catch {
      throw new DeskError('That was not valid JSON.');
    }
    const fields = new URLSearchParams();
    if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (value === undefined || value === null) continue;
        fields.append(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }
    return { fields };
  }
  if (type.includes('multipart/form-data')) return parseMultipart(body, type);
  return { fields: new URLSearchParams(body.toString('utf8')) };
}

function statusOf(raw: string | null): QueueStatus {
  if (raw && STATUSES.has(raw)) return raw as QueueStatus;
  return 'awaiting';
}

function deskMessage(error: unknown, fallback: string): string {
  if (error instanceof DeskError) return error.message;
  console.error(error);
  return fallback;
}

async function go(
  res: ServerResponse,
  app: App,
  work: () => Promise<string>,
  fallback: string
): Promise<void> {
  try {
    redirect(res, app, await work());
  } catch (error) {
    redirect(res, app, `/?error=${encodeURIComponent(deskMessage(error, fallback))}`);
  }
}

function saveCodes(app: App, fields: URLSearchParams): void {
  const platforms = fields.getAll('platform');
  const sources = fields.getAll('source');
  const mediums = fields.getAll('medium');
  const campaigns = fields.getAll('campaign');
  const params = fields.getAll('param');
  const values = fields.getAll('value');
  const codes: LinkCode[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < platforms.length; i++) {
    const platform = canonicalPlatform(platforms[i] || '');
    if (!platform || seen.has(platform)) continue;
    if (!/^[a-z0-9-]{1,40}$/.test(platform)) {
      throw new DeskError(`"${platforms[i]}" is not a platform name this desk can store.`);
    }
    seen.add(platform);
    const value = (values[i] || '').trim();
    codes.push({
      platform,
      utmSource: (sources[i] || platform).trim() || platform,
      utmMedium: (mediums[i] || 'social').trim() || 'social',
      utmCampaign: (campaigns[i] || '').trim(),
      codeParam: (params[i] || (value ? 'coupon' : '')).trim(),
      codeValue: value,
    });
  }
  if (!codes.length) throw new DeskError('Keep at least one platform on the sheet.');
  const hosts = (fields.get('hosts') || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  if (!hosts.length) throw new DeskError('Name at least one site to tag, such as viewbuyit.com.');
  app.db.saveCodes(codes);
  app.db.setHosts(hosts);
}

export function createHttpServer(app: App) {
  return createServer((req, res) => {
    void route(app, req, res);
  });
}

async function route(app: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const method = req.method || 'GET';
    const { path, url } = pathOf(app, req);
    if (method === 'GET' && path.startsWith('/assets/')) {
      sendAsset(res, path);
      return;
    }
    const theme =
      path.startsWith('/api/') || path === '/health'
        ? { look: DEFAULT_LOOK, user: '', cookies: [] as string[] }
        : resolveLook(app, req, url);
    if (method === 'GET' && path === '/health') {
      json(res, 200, { ok: true, mode: app.config.postizMode });
      return;
    }
    if (path === '/login') {
      if (!app.config.accessToken) {
        redirect(res, app, '/');
        return;
      }
      if (method === 'POST') {
        const form = await formOf(req, path);
        const password = form.fields.get('password') || '';
        if (!safeEqual(password, app.config.accessToken)) {
          html(res, 401, loginPage(app.config, 'That password did not match.', theme.look), theme.cookies);
          return;
        }
        res.setHeader(
          'Set-Cookie',
          `pro_access=${encodeURIComponent(password)}; HttpOnly; Path=${app.config.basePath || '/'}; SameSite=Lax; Max-Age=1209600`
        );
        redirect(res, app, '/');
        return;
      }
      html(res, 200, loginPage(app.config, '', theme.look), theme.cookies);
      return;
    }
    if (!authorized(app, req)) {
      if (wantsJson(req, path)) {
        json(res, 401, { error: 'Sign in required.' });
        return;
      }
      redirect(res, app, '/login');
      return;
    }
    if (method === 'GET' && (path === '/' || path === '')) {
      const status = statusOf(url.searchParams.get('status'));
      html(
        res,
        200,
        queuePage({
          config: app.config,
          items: app.db.items(status),
          status,
          counts: {
            awaiting: app.db.count('awaiting'),
            approved: app.db.count('approved'),
            skipped: app.db.count('skipped'),
          },
          events: app.db.recentEvents(8),
          notice: url.searchParams.get('notice') || '',
          error: url.searchParams.get('error') || '',
          look: theme.look,
          insight: deskInsight(app),
          showWelcome: app.db.setting(`welcome:${theme.user}`) !== '1',
        }),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/import') {
      html(
        res,
        200,
        importPage(
          app.config,
          url.searchParams.get('notice') || '',
          url.searchParams.get('error') || '',
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/links') {
      html(
        res,
        200,
        linksPage(
          app.config,
          app.db.codes(),
          app.db.hosts().join(', '),
          url.searchParams.get('notice') || '',
          url.searchParams.get('error') || '',
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/compose') {
      html(res, 200, composePage(app.config, url.searchParams.get('error') || '', theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/calendar') {
      const groups = new Map<string, ReturnType<typeof app.db.items>>();
      for (const item of app.db.items()) {
        const label = formatDay(item.scheduledAt, app.config.timeZone);
        const list = groups.get(label) || [];
        list.push(item);
        groups.set(label, list);
      }
      html(
        res,
        200,
        calendarPage(
          app.config,
          [...groups.entries()].map(([label, items]) => ({ label, items })),
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/channels') {
      const channels = await connectedChannels(app);
      html(
        res,
        200,
        channelsPage(
          app.config,
          channels.map((channel) => ({ name: channel.name, platform: channel.platform, route: channel.route })),
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/logs') {
      html(res, 200, logsPage(app.config, app.db.recentEvents(40), theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/plan') {
      html(res, 200, planPage(app.config, theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/settings') {
      html(res, 200, settingsPage(app.config, theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/how') {
      html(res, 200, howPage(app.config, theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/for-me') {
      html(res, 200, forMePage(app.config, theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/use-cases') {
      html(res, 200, useCasesPage(app.config, theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/launch') {
      html(
        res,
        200,
        launchHome(
          app.config,
          {
            tierLabel: tierOf(app.config.tier).label,
            limit: tierOf(app.config.tier).limit,
            posts: app.db.items('approved'),
            packs: approvedPacks(app),
            launches: app.db.recentLaunches(8),
            notice: url.searchParams.get('notice') || '',
            error: url.searchParams.get('error') || '',
          },
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/launch/preview') {
      const pack = url.searchParams.get('pack') || '';
      const item = url.searchParams.get('item') || '';
      const kind = pack ? 'pack' : 'item';
      const id = pack || item;
      try {
        const preview = await previewLaunch(app, kind, id);
        html(
          res,
          200,
          launchPreview(
            app.config,
            {
              title: preview.source.title,
              kind,
              id,
              tierLabel: preview.tierLabel,
              limit: preview.limit,
              legs: preview.legs,
            },
            theme.look
          ),
          theme.cookies
        );
      } catch (error) {
        html(
          res,
          400,
          launchHome(
            app.config,
            {
              tierLabel: tierOf(app.config.tier).label,
              limit: tierOf(app.config.tier).limit,
              posts: app.db.items('approved'),
              packs: approvedPacks(app),
              launches: app.db.recentLaunches(8),
              error: deskMessage(error, 'That cannot launch yet.'),
            },
            theme.look
          ),
          theme.cookies
        );
      }
      return;
    }
    const boardMatch = path.match(/^\/launch\/([^/]+)$/);
    if (method === 'GET' && boardMatch) {
      const launch = app.db.launch(decodeURIComponent(boardMatch[1]));
      if (!launch) {
        html(res, 404, errorPage(app.config, 'That launch is not on the board.', theme.look), theme.cookies);
        return;
      }
      html(
        res,
        200,
        launchBoard(
          app.config,
          launch,
          app.db.legs(launch.id),
          url.searchParams.get('notice') || '',
          url.searchParams.get('error') || '',
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    if (method === 'GET' && path === '/digest') {
      const report = await buildDigest(app);
      html(
        res,
        200,
        digestPage(
          app.config,
          report,
          url.searchParams.get('notice') || '',
          url.searchParams.get('error') || '',
          theme.look
        ),
        theme.cookies
      );
      return;
    }
    const itemMatch = path.match(/^\/queue\/([^/]+)$/);
    if (method === 'GET' && itemMatch) {
      const item = app.db.item(decodeURIComponent(itemMatch[1]));
      if (!item) {
        html(res, 404, errorPage(app.config, 'That item is not on the list.', theme.look), theme.cookies);
        return;
      }
      html(res, 200, changePage(app.config, item, url.searchParams.get('error') || '', theme.look), theme.cookies);
      return;
    }
    if (method === 'GET' && path === '/api/queue') {
      json(res, 200, { items: app.db.items(statusOf(url.searchParams.get('status'))) });
      return;
    }
    if (method === 'GET' && path === '/api/digest') {
      const report = await buildDigest(app);
      json(res, 200, report);
      return;
    }
    if (method !== 'POST') {
      html(res, 404, errorPage(app.config, 'That page is not on this desk.', theme.look), theme.cookies);
      return;
    }
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin && host) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = 'invalid';
      }
      if (originHost !== host) {
        html(res, 403, errorPage(app.config, 'That form came from another site.', theme.look), theme.cookies);
        return;
      }
    }
    const form = await formOf(req, path);
    if (path === '/theme') {
      const accents = form.fields.getAll('accent');
      const modes = form.fields.getAll('mode');
      const look: Look = {
        accent: accents.length ? parseAccent(accents[accents.length - 1], theme.look.accent) : theme.look.accent,
        mode: modes.length ? parseMode(modes[modes.length - 1], theme.look.mode) : theme.look.mode,
      };
      app.db.setSetting(`look:${theme.user}`, lookKey(look));
      const cookies = [
        cookieLine('pro_user', theme.user, app.config),
        cookieLine('pro_accent', look.accent, app.config),
        cookieLine('pro_mode', look.mode, app.config),
      ];
      res.writeHead(303, {
        Location: href(app.config, safeNext(form.fields.get('next'))),
        'Set-Cookie': cookies,
      });
      res.end();
      return;
    }
    if (path === '/welcome') {
      if (theme.user) app.db.setSetting(`welcome:${theme.user}`, '1');
      redirect(res, app, '/');
      return;
    }
    if (path === '/compose') {
      try {
        await enqueue(app, {
          platform: form.fields.get('platform') || '',
          caption: form.fields.get('caption') || '',
          scheduledAt: parseWhen(form.fields.get('when') || '', app.config.timeZone),
        });
        redirect(res, app, '/?notice=' + encodeURIComponent('Draft saved. It is waiting for your approval.'));
      } catch (error) {
        redirect(res, app, '/compose?error=' + encodeURIComponent(deskMessage(error, 'Could not save that draft.')));
      }
      return;
    }
    if (path === '/launch') {
      const pack = (form.fields.get('pack') || '').trim();
      const item = (form.fields.get('item') || '').trim();
      const kind = pack ? 'pack' : 'item';
      try {
        const launch = await runLaunch(app, kind, pack || item);
        redirect(res, app, `/launch/${launch.id}?notice=${encodeURIComponent('Launched. Check each channel below.')}`);
      } catch (error) {
        redirect(res, app, `/launch?error=${encodeURIComponent(deskMessage(error, 'Could not launch.'))}`);
      }
      return;
    }
    const retryMatch = path.match(/^\/launch\/([^/]+)\/retry\/([^/]+)$/);
    if (retryMatch) {
      const launchId = decodeURIComponent(retryMatch[1]);
      const legId = decodeURIComponent(retryMatch[2]);
      try {
        const leg = await retryLeg(app, launchId, legId);
        const notice = leg.status === 'failed' ? leg.reason : 'Retried.';
        redirect(res, app, `/launch/${launchId}?notice=${encodeURIComponent(notice)}`);
      } catch (error) {
        redirect(
          res,
          app,
          `/launch/${launchId}?error=${encodeURIComponent(deskMessage(error, 'Could not retry that channel.'))}`
        );
      }
      return;
    }
    if (path === '/import' || path === '/api/import') {
      try {
        const folder = (form.fields.get('path') || '').trim();
        if (!form.file && !folder) {
          throw new DeskError('Choose a zip, or type the path of a pack folder.');
        }
        const result = form.file
          ? await importPack(app, form.file.data, form.file.filename.replace(/\.zip$/i, ''))
          : await importPack(app, folder);
        const held = result.items.filter((item) => !item.remoteId).length;
        const notice = `Queued ${result.items.length} draft${result.items.length === 1 ? '' : 's'}.${
          held ? ` ${held} still need a channel.` : ''
        }${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`;
        if (path.startsWith('/api/')) {
          json(res, 200, { items: result.items, warnings: result.warnings });
          return;
        }
        redirect(res, app, `/?notice=${encodeURIComponent(notice)}`);
      } catch (error) {
        const message = deskMessage(error, 'Could not import that pack.');
        if (path.startsWith('/api/')) {
          json(res, 400, { error: message });
          return;
        }
        redirect(res, app, `/import?error=${encodeURIComponent(message)}`);
      }
      return;
    }
    if (path === '/links') {
      try {
        saveCodes(app, form.fields);
      } catch (error) {
        redirect(res, app, `/links?error=${encodeURIComponent(deskMessage(error, 'Could not save the sheet.'))}`);
        return;
      }
      redirect(res, app, '/links?notice=Sheet+saved.+New+drafts+use+it.');
      return;
    }
    if (path === '/api/drafts') {
      const scheduledAt = parseWhen(
        form.fields.get('scheduledAt') || form.fields.get('when') || '',
        app.config.timeZone
      );
      const item = await enqueue(app, {
        platform: form.fields.get('platform') || '',
        caption: form.fields.get('caption') || '',
        scheduledAt,
        packId: form.fields.get('packId') || '',
        packTitle: form.fields.get('title') || '',
        campaign: form.fields.get('campaign') || '',
        integrationId: form.fields.get('integrationId') || '',
      });
      json(res, 200, { item });
      return;
    }
    if (path === '/digest/send') {
      try {
        const report = await buildDigest(app);
        const sent = await deliverDigest(report, transportFrom(app.config));
        const notice = sent.email || sent.telegram ? 'Sent.' : 'Nothing was sent. Email and Telegram are off.';
        redirect(res, app, `/digest?notice=${encodeURIComponent(notice)}`);
      } catch (error) {
        redirect(
          res,
          app,
          `/digest?error=${encodeURIComponent(deskMessage(error, 'Could not send the digest.'))}`
        );
      }
      return;
    }
    const action = path.match(/^\/queue\/([^/]+)\/(approve|skip|change|restore)$/);
    if (!action) {
      html(res, 404, errorPage(app.config, 'That page is not on this desk.', theme.look), theme.cookies);
      return;
    }
    const id = decodeURIComponent(action[1]);
    const verb = action[2];
    if (verb === 'approve') {
      await go(res, app, async () => {
        const item = await approveItem(app, id);
        return `/?notice=${encodeURIComponent(item.note)}`;
      }, 'Could not approve that one.');
      return;
    }
    if (verb === 'skip') {
      await go(res, app, async () => {
        await skipItem(app, id);
        return '/?notice=Skipped.+It+was+not+scheduled.';
      }, 'Could not skip that one.');
      return;
    }
    if (verb === 'restore') {
      await go(res, app, async () => {
        await restoreItem(app, id);
        return '/?status=awaiting&notice=Back+on+the+list.';
      }, 'Could not restore that one.');
      return;
    }
    try {
      const scheduledAt = parseWhen(form.fields.get('when') || '', app.config.timeZone);
      await changeItem(app, id, {
        caption: form.fields.get('caption') || '',
        scheduledAt,
      });
      redirect(res, app, '/?notice=Saved.+Still+waiting+for+approval.');
    } catch (error) {
      const message = deskMessage(error, 'Could not save that change.');
      redirect(res, app, `/queue/${encodeURIComponent(id)}?error=${encodeURIComponent(message)}`);
    }
  } catch (error) {
    const message = deskMessage(error, 'Something went wrong on the desk.');
    if (wantsJson(req, pathOf(app, req).path)) {
      json(res, error instanceof DeskError ? 400 : 500, { error: message });
      return;
    }
    html(res, error instanceof DeskError ? 400 : 500, errorPage(app.config, message));
  }
}
