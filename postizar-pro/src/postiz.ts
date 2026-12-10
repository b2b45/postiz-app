import { DeskError } from './errors.ts';

export type Integration = {
  id: string;
  name: string;
  identifier: string;
  disabled: boolean;
};

export type MediaRef = {
  id: string;
  path: string;
  name: string;
};

export type RemotePost = {
  id: string;
  content: string;
  publishDate: string;
  state: 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR';
  error: string;
  platform: string;
  integrationId: string;
  integrationName: string;
};

export type AnalyticsRow = {
  label: string;
  total: string;
  percentageChange: number | null;
};

export type DraftInput = {
  integrationId: string;
  provider: string;
  content: string;
  date: string;
  tags: { value: string; label: string }[];
  image?: MediaRef | null;
};

export type PostizCall = { op: string; detail?: unknown };

export type PostizClient = {
  mode: 'mock' | 'live';
  calls: PostizCall[];
  listIntegrations(): Promise<Integration[]>;
  upload(file: { name: string; bytes: Buffer }): Promise<MediaRef>;
  createDraft(input: DraftInput): Promise<{ postId: string }>;
  deletePost(id: string): Promise<void>;
  /** The only call that moves a draft onto the calendar. */
  schedule(id: string): Promise<{ id: string; state: string }>;
  listPosts(startDate: string, endDate: string): Promise<RemotePost[]>;
  analytics(integrationId: string, days: number): Promise<AnalyticsRow[]>;
  remember(post: RemotePost): void;
  /** Mock only. Live mode has no local copy of the post. */
  peek?(id: string): RemotePost | undefined;
};

type FetchLike = typeof fetch;

function apiUrl(base: string, path: string): string {
  const root = base.replace(/\/$/, '');
  const prefix = root.endsWith('/public/v1') ? root : `${root}/public/v1`;
  return prefix + path;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    const msg = record.msg || record.message || record.error;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 240);
  return `Postiz answered ${status}.`;
}

/**
 * Body for POST /public/v1/posts as a draft.
 * Each post carries type "draft" on purpose. The public API's mapper marks
 * every post as "schedule" unless that post says it is a draft, and a
 * schedule-typed post is checked against provider settings (YouTube title
 * and the like). A draft skips that check. Scheduling is a later
 * PUT /posts/{id}/status with { status: "schedule" }.
 */
export function draftRequestBody(input: DraftInput): Record<string, unknown> {
  const image = input.image
    ? [{ id: input.image.id, path: input.image.path }]
    : [];
  return {
    type: 'draft',
    date: input.date,
    shortLink: false,
    tags: input.tags,
    posts: [
      {
        type: 'draft',
        integration: { id: input.integrationId },
        value: [{ content: input.content, image }],
        settings: { __type: input.provider },
      },
    ],
  };
}

function asState(value: unknown): RemotePost['state'] {
  const state = String(value || '').toUpperCase();
  if (state === 'QUEUE' || state === 'PUBLISHED' || state === 'ERROR' || state === 'DRAFT') {
    return state;
  }
  return 'DRAFT';
}

function mapPost(raw: Record<string, unknown>): RemotePost {
  const integration = (raw.integration || {}) as Record<string, unknown>;
  let error = '';
  if (typeof raw.error === 'string') error = raw.error;
  else if (raw.error && typeof raw.error === 'object') {
    error = JSON.stringify(raw.error).slice(0, 240);
  }
  const when = raw.publishDate || raw.date || '';
  return {
    id: String(raw.id || ''),
    content: String(raw.content || ''),
    publishDate: when instanceof Date ? when.toISOString() : String(when || ''),
    state: asState(raw.state),
    error,
    platform: String(integration.providerIdentifier || raw.platform || ''),
    integrationId: String(integration.id || raw.integrationId || ''),
    integrationName: String(integration.name || raw.integrationName || ''),
  };
}

export function createLivePostiz(options: {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: FetchLike;
}): PostizClient {
  const fetchImpl = options.fetchImpl || fetch;
  const calls: PostizCall[] = [];

  async function call(path: string, init: RequestInit): Promise<unknown> {
    if (!options.apiKey) {
      throw new DeskError('Set POSTIZ_API_KEY. This desk is in live mode.');
    }
    const headers = new Headers(init.headers);
    headers.set('Authorization', options.apiKey);
    let res: Response;
    try {
      res = await fetchImpl(apiUrl(options.baseUrl, path), { ...init, headers });
    } catch {
      throw new DeskError(
        `Could not reach the PostiZar engine at ${options.baseUrl}. Check that it is running and POSTIZ_URL is right.`
      );
    }
    const body = await readJson(res);
    if (!res.ok) throw new DeskError(messageOf(body, res.status));
    return body;
  }

  return {
    mode: 'live',
    calls,
    async listIntegrations() {
      calls.push({ op: 'listIntegrations' });
      const body = await call('/integrations', { method: 'GET' });
      const rows = Array.isArray(body) ? body : [];
      return rows.map((row) => {
        const item = row as Record<string, unknown>;
        return {
          id: String(item.id || ''),
          name: String(item.name || ''),
          identifier: String(item.identifier || ''),
          disabled: Boolean(item.disabled),
        };
      });
    },
    async upload(file) {
      calls.push({ op: 'upload', detail: file.name });
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(file.bytes)]), file.name);
      const body = (await call('/upload', { method: 'POST', body: form })) as Record<
        string,
        unknown
      >;
      if (!body?.id || !body?.path) {
        throw new DeskError('The PostiZar engine did not return a file id for that upload.');
      }
      return { id: String(body.id), path: String(body.path), name: file.name };
    },
    async createDraft(input) {
      calls.push({ op: 'createDraft', detail: { provider: input.provider } });
      const body = await call('/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftRequestBody(input)),
      });
      const rows = Array.isArray(body) ? body : [];
      const first = rows[0] as Record<string, unknown> | undefined;
      const postId = first?.postId || first?.id;
      if (!postId) throw new DeskError('The PostiZar engine did not return a draft id.');
      return { postId: String(postId) };
    },
    async deletePost(id) {
      calls.push({ op: 'deletePost', detail: id });
      await call(`/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    async schedule(id) {
      calls.push({ op: 'schedule', detail: id });
      const body = (await call(`/posts/${encodeURIComponent(id)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'schedule' }),
      })) as Record<string, unknown>;
      return { id: String(body?.id || id), state: String(body?.state || '') };
    },
    async listPosts(startDate, endDate) {
      calls.push({ op: 'listPosts' });
      const query = new URLSearchParams({ startDate, endDate });
      const body = (await call(`/posts?${query.toString()}`, { method: 'GET' })) as Record<
        string,
        unknown
      >;
      const rows = Array.isArray(body?.posts) ? body.posts : [];
      return rows.map((row) => mapPost(row as Record<string, unknown>));
    },
    async analytics(integrationId, days) {
      calls.push({ op: 'analytics', detail: integrationId });
      const body = await call(
        `/analytics/${encodeURIComponent(integrationId)}?date=${encodeURIComponent(String(days))}`,
        { method: 'GET' }
      );
      const rows = Array.isArray(body) ? body : [];
      return rows.map((row) => {
        const item = row as Record<string, unknown>;
        const series = Array.isArray(item.data) ? item.data : [];
        const last = series[series.length - 1] as Record<string, unknown> | undefined;
        const change = item.percentageChange;
        return {
          label: String(item.label || 'Figure'),
          total: last ? String(last.total ?? '') : '',
          percentageChange: typeof change === 'number' ? change : null,
        };
      });
    },
    remember() {
      /* Live posts already live in Postiz. */
    },
  };
}

const MOCK_INTEGRATIONS: Integration[] = [
  { id: 'mock-youtube', name: 'View Buy It', identifier: 'youtube', disabled: false },
  { id: 'mock-telegram', name: 'View Buy It', identifier: 'telegram', disabled: false },
  { id: 'mock-bluesky', name: 'View Buy It', identifier: 'bluesky', disabled: false },
  { id: 'mock-x', name: 'View Buy It', identifier: 'x', disabled: false },
];

export function createMockPostiz(): PostizClient {
  const posts = new Map<string, RemotePost>();
  const calls: PostizCall[] = [];
  let mediaCount = 0;

  return {
    mode: 'mock',
    calls,
    async listIntegrations() {
      calls.push({ op: 'listIntegrations' });
      return MOCK_INTEGRATIONS.map((item) => ({ ...item }));
    },
    async upload(file) {
      calls.push({ op: 'upload', detail: file.name });
      mediaCount += 1;
      const id = `mock-media-${mediaCount}`;
      const dot = file.name.lastIndexOf('.');
      const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
      return {
        id,
        path: `https://mock.postizar.local/uploads/${id}${ext || ''}`,
        name: file.name,
      };
    },
    async createDraft(input) {
      calls.push({
        op: 'createDraft',
        detail: { provider: input.provider, integrationId: input.integrationId },
      });
      const postId = `mock-post-${posts.size + 1}-${Math.random().toString(16).slice(2, 8)}`;
      const integration = MOCK_INTEGRATIONS.find((item) => item.id === input.integrationId);
      posts.set(postId, {
        id: postId,
        content: input.content,
        publishDate: input.date,
        state: 'DRAFT',
        error: '',
        platform: integration?.identifier || input.provider,
        integrationId: input.integrationId,
        integrationName: integration?.name || '',
      });
      return { postId };
    },
    async deletePost(id) {
      calls.push({ op: 'deletePost', detail: id });
      if (!posts.delete(id)) throw new DeskError('Post not found in the mock engine.');
    },
    async schedule(id) {
      calls.push({ op: 'schedule', detail: id });
      const post = posts.get(id);
      if (!post) throw new DeskError('Post not found in the mock engine.');
      if (post.state === 'PUBLISHED') {
        throw new DeskError('That post is already published.');
      }
      post.state = 'QUEUE';
      return { id, state: 'QUEUE' };
    },
    async listPosts(startDate, endDate) {
      calls.push({ op: 'listPosts' });
      const start = new Date(startDate).getTime();
      const end = new Date(endDate).getTime();
      return [...posts.values()].filter((post) => {
        const time = new Date(post.publishDate).getTime();
        return time >= start && time <= end;
      });
    },
    async analytics(integrationId) {
      calls.push({ op: 'analytics', detail: integrationId });
      const integration = MOCK_INTEGRATIONS.find((item) => item.id === integrationId);
      const youtube = integration?.identifier === 'youtube';
      return [
        { label: 'Views', total: youtube ? '86' : '24', percentageChange: 0 },
        { label: 'Link clicks', total: youtube ? '4' : '1', percentageChange: 0 },
      ];
    },
    remember(post) {
      posts.set(post.id, { ...post });
    },
    peek(id) {
      const post = posts.get(id);
      return post ? { ...post } : undefined;
    },
  };
}
