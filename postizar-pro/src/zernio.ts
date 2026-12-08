import { DeskError } from './errors.ts';
import { zernioPlatform } from './platforms.ts';

export type ZernioDraft = {
  platform: string;
  accountId: string;
  content: string;
  scheduledFor: string;
  mediaUrl?: string;
  idempotencyKey: string;
};

export type ZernioClient = {
  enabled: boolean;
  calls: { op: string; body?: unknown; url?: string }[];
  createPending(input: ZernioDraft): Promise<{ id: string }>;
  approve(postId: string): Promise<void>;
  remove(postId: string): Promise<void>;
};

type FetchLike = typeof fetch;

function idOf(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const record = body as Record<string, unknown>;
  if (typeof record.id === 'string') return record.id;
  if (typeof record._id === 'string') return record._id;
  const post = record.post;
  if (post && typeof post === 'object') {
    const inner = post as Record<string, unknown>;
    if (typeof inner.id === 'string') return inner.id;
    if (typeof inner._id === 'string') return inner._id;
  }
  return '';
}

/**
 * Zernio API v2, checked against docs.zernio.com (8 Dec 2026).
 * Create with requiresApproval so the post stays pending_approval.
 * Approve with POST /posts/{id}/reviews and { decision: "approve" }.
 * Do not send publishNow. v1 is still up but new behaviour is v2 only.
 * X is sent as platform "twitter", which is the name Zernio's API uses.
 */
export function zernioCreateBody(input: ZernioDraft): Record<string, unknown> {
  const platform = zernioPlatform(input.platform);
  const body: Record<string, unknown> = {
    content: input.content,
    requiresApproval: true,
    scheduledFor: input.scheduledFor,
    platforms: [
      {
        platform,
        accountId: input.accountId,
        customContent: input.content,
      },
    ],
  };
  if (input.mediaUrl) {
    body.mediaItems = [{ type: 'video', url: input.mediaUrl }];
  }
  return body;
}

export function createZernio(options: {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  fetchImpl?: FetchLike;
}): ZernioClient {
  const fetchImpl = options.fetchImpl || fetch;
  const calls: ZernioClient['calls'] = [];
  const root = options.baseUrl.replace(/\/$/, '');

  async function call(path: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
    if (!options.enabled) throw new DeskError('The Zernio bridge is off.');
    if (!options.apiKey) throw new DeskError('Set ZERNIO_API_KEY before using the bridge.');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${options.apiKey}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    let res: Response;
    try {
      res = await fetchImpl(root + path, { ...init, headers });
    } catch {
      throw new DeskError('Could not reach Zernio. Check ZERNIO_BASE_URL.');
    }
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = text;
      }
    }
    if (res.status === 409) {
      throw new DeskError('Zernio says this post is not waiting for approval.');
    }
    if (!res.ok && res.status !== 202) {
      throw new DeskError(`Zernio answered ${res.status}. Nothing was changed.`);
    }
    return { status: res.status, body };
  }

  return {
    enabled: options.enabled,
    calls,
    async createPending(input) {
      const payload = zernioCreateBody(input);
      calls.push({ op: 'createPending', body: payload });
      const { body } = await call('/posts', {
        method: 'POST',
        headers: { 'Idempotency-Key': input.idempotencyKey },
        body: JSON.stringify(payload),
      });
      const id = idOf(body);
      if (!id) throw new DeskError('Zernio did not return a post id.');
      return { id };
    },
    async approve(postId) {
      const payload = { decision: 'approve' };
      calls.push({ op: 'approve', body: payload, url: `/posts/${postId}/reviews` });
      await call(`/posts/${encodeURIComponent(postId)}/reviews`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    async remove(postId) {
      calls.push({ op: 'remove', url: `/posts/${postId}` });
      await call(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
    },
  };
}
