import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.ts';
import { DEFAULT_LINK_PLATFORMS } from './platforms.ts';

export type QueueStatus = 'awaiting' | 'approved' | 'skipped';
export type ItemRoute = 'postiz' | 'zernio';

export type QueueItem = {
  id: string;
  packId: string;
  packTitle: string;
  campaign: string;
  platform: string;
  provider: string;
  integrationId: string;
  integrationName: string;
  caption: string;
  taggedCaption: string;
  scheduledAt: string;
  mediaId: string;
  mediaPath: string;
  mediaName: string;
  srtName: string;
  remoteId: string;
  route: ItemRoute;
  status: QueueStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type LinkCode = {
  platform: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  codeParam: string;
  codeValue: string;
};

export type DeskEvent = {
  id: number;
  itemId: string;
  action: string;
  detail: string;
  createdAt: string;
};

type ItemRow = Record<string, string | number | null>;

function text(row: ItemRow, key: string): string {
  const value = row[key];
  return value === null || value === undefined ? '' : String(value);
}

function toItem(row: ItemRow): QueueItem {
  return {
    id: text(row, 'id'),
    packId: text(row, 'pack_id'),
    packTitle: text(row, 'pack_title'),
    campaign: text(row, 'campaign'),
    platform: text(row, 'platform'),
    provider: text(row, 'provider'),
    integrationId: text(row, 'integration_id'),
    integrationName: text(row, 'integration_name'),
    caption: text(row, 'caption'),
    taggedCaption: text(row, 'tagged_caption'),
    scheduledAt: text(row, 'scheduled_at'),
    mediaId: text(row, 'media_id'),
    mediaPath: text(row, 'media_path'),
    mediaName: text(row, 'media_name'),
    srtName: text(row, 'srt_name'),
    remoteId: text(row, 'remote_id'),
    route: text(row, 'route') === 'zernio' ? 'zernio' : 'postiz',
    status: (['awaiting', 'approved', 'skipped'].includes(text(row, 'status'))
      ? text(row, 'status')
      : 'awaiting') as QueueStatus,
    note: text(row, 'note'),
    createdAt: text(row, 'created_at'),
    updatedAt: text(row, 'updated_at'),
  };
}

export class DeskDb {
  private db: DatabaseSync;

  constructor(file: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY,
        pack_id TEXT NOT NULL DEFAULT '',
        pack_title TEXT NOT NULL DEFAULT '',
        campaign TEXT NOT NULL DEFAULT '',
        platform TEXT NOT NULL,
        provider TEXT NOT NULL,
        integration_id TEXT NOT NULL DEFAULT '',
        integration_name TEXT NOT NULL DEFAULT '',
        caption TEXT NOT NULL,
        tagged_caption TEXT NOT NULL,
        scheduled_at TEXT NOT NULL,
        media_id TEXT NOT NULL DEFAULT '',
        media_path TEXT NOT NULL DEFAULT '',
        media_name TEXT NOT NULL DEFAULT '',
        srt_name TEXT NOT NULL DEFAULT '',
        remote_id TEXT NOT NULL DEFAULT '',
        route TEXT NOT NULL,
        status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS link_codes (
        platform TEXT PRIMARY KEY,
        utm_source TEXT NOT NULL,
        utm_medium TEXT NOT NULL,
        utm_campaign TEXT NOT NULL DEFAULT '',
        code_param TEXT NOT NULL DEFAULT '',
        code_value TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  seedCodes(config: Config): void {
    const count = this.db.prepare('SELECT COUNT(*) AS n FROM link_codes').get() as
      | { n: number }
      | undefined;
    if (!count || Number(count.n) === 0) {
      const insert = this.db.prepare(
        `INSERT INTO link_codes (platform, utm_source, utm_medium, utm_campaign, code_param, code_value)
         VALUES (?, ?, 'social', '', 'coupon', '')`
      );
      for (const platform of DEFAULT_LINK_PLATFORMS) {
        insert.run(platform, platform);
      }
    }
    const hosts = this.db.prepare(`SELECT value FROM settings WHERE key = 'link_hosts'`).get() as
      | { value: string }
      | undefined;
    if (!hosts) {
      this.db
        .prepare(`INSERT INTO settings (key, value) VALUES ('link_hosts', ?)`)
        .run(config.linkHosts.join(', '));
    }
  }

  setting(key: string): string {
    const row = this.db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as
      | { value: string }
      | undefined;
    return row?.value || '';
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }

  hosts(): string[] {
    const row = this.db.prepare(`SELECT value FROM settings WHERE key = 'link_hosts'`).get() as
      | { value: string }
      | undefined;
    const raw = row?.value || '';
    return raw
      .split(',')
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
  }

  setHosts(hosts: string[]): void {
    const value = hosts.join(', ');
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES ('link_hosts', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(value);
  }

  codes(): LinkCode[] {
    const rows = this.db
      .prepare(
        `SELECT platform, utm_source, utm_medium, utm_campaign, code_param, code_value
         FROM link_codes ORDER BY platform`
      )
      .all() as ItemRow[];
    return rows.map((row) => ({
      platform: text(row, 'platform'),
      utmSource: text(row, 'utm_source'),
      utmMedium: text(row, 'utm_medium'),
      utmCampaign: text(row, 'utm_campaign'),
      codeParam: text(row, 'code_param'),
      codeValue: text(row, 'code_value'),
    }));
  }

  codeFor(platform: string): LinkCode | undefined {
    return this.codes().find((code) => code.platform === platform);
  }

  saveCodes(codes: LinkCode[]): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM link_codes').run();
      const insert = this.db.prepare(
        `INSERT INTO link_codes (platform, utm_source, utm_medium, utm_campaign, code_param, code_value)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const code of codes) {
        insert.run(
          code.platform,
          code.utmSource,
          code.utmMedium || 'social',
          code.utmCampaign,
          code.codeParam,
          code.codeValue
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  insertItem(item: QueueItem): QueueItem {
    this.db
      .prepare(
        `INSERT INTO items (
          id, pack_id, pack_title, campaign, platform, provider, integration_id, integration_name,
          caption, tagged_caption, scheduled_at, media_id, media_path, media_name, srt_name,
          remote_id, route, status, note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        item.packId,
        item.packTitle,
        item.campaign,
        item.platform,
        item.provider,
        item.integrationId,
        item.integrationName,
        item.caption,
        item.taggedCaption,
        item.scheduledAt,
        item.mediaId,
        item.mediaPath,
        item.mediaName,
        item.srtName,
        item.remoteId,
        item.route,
        item.status,
        item.note,
        item.createdAt,
        item.updatedAt
      );
    return item;
  }

  updateItem(item: QueueItem): void {
    this.db
      .prepare(
        `UPDATE items SET
          caption = ?, tagged_caption = ?, scheduled_at = ?, media_id = ?, media_path = ?,
          media_name = ?, remote_id = ?, route = ?, status = ?, note = ?, integration_id = ?,
          integration_name = ?, provider = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        item.caption,
        item.taggedCaption,
        item.scheduledAt,
        item.mediaId,
        item.mediaPath,
        item.mediaName,
        item.remoteId,
        item.route,
        item.status,
        item.note,
        item.integrationId,
        item.integrationName,
        item.provider,
        item.updatedAt,
        item.id
      );
  }

  item(id: string): QueueItem | undefined {
    const row = this.db.prepare('SELECT * FROM items WHERE id = ?').get(id) as ItemRow | undefined;
    return row ? toItem(row) : undefined;
  }

  items(status?: QueueStatus): QueueItem[] {
    const rows = (
      status
        ? this.db
            .prepare('SELECT * FROM items WHERE status = ? ORDER BY scheduled_at ASC, platform ASC')
            .all(status)
        : this.db.prepare('SELECT * FROM items ORDER BY scheduled_at ASC, platform ASC').all()
    ) as ItemRow[];
    return rows.map(toItem);
  }

  count(status: QueueStatus): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM items WHERE status = ?')
      .get(status) as { n: number } | undefined;
    return Number(row?.n || 0);
  }

  log(itemId: string, action: string, detail: string, at: string): void {
    this.db
      .prepare(
        `INSERT INTO events (item_id, action, detail, created_at) VALUES (?, ?, ?, ?)`
      )
      .run(itemId, action, detail, at);
  }

  recentEvents(limit = 8): DeskEvent[] {
    const rows = this.db
      .prepare(
        `SELECT id, item_id, action, detail, created_at FROM events
         ORDER BY id DESC LIMIT ?`
      )
      .all(limit) as ItemRow[];
    return rows.map((row) => ({
      id: Number(row.id),
      itemId: text(row, 'item_id'),
      action: text(row, 'action'),
      detail: text(row, 'detail'),
      createdAt: text(row, 'created_at'),
    }));
  }
}

export function openDb(config: Config): DeskDb {
  return new DeskDb(path.join(config.dataDir, 'postizar-pro.sqlite'));
}
