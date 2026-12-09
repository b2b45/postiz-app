# PostiZar Pro

PostiZar Pro is a small desk that sits beside a stock self-hosted Postiz. It does not modify Postiz. It creates drafts, and it schedules one only when you press Approve, using Postiz's documented public API.

Nothing posts until you approve it.

Powered by open-source Postiz (AGPL-3.0).

## What it does

1. **Approval queue.** Agents or the pack importer create Postiz drafts. You see one list: preview, platform, scheduled time. Approve, Change, or Skip. Approve calls `PUT /public/v1/posts/{id}/status` with `schedule`. Skip leaves the draft unscheduled.
2. **VBI pack importer.** A folder or zip becomes one draft per platform.
3. **Tagged links.** Links on your own sites get a UTM tag per platform, plus a referral or discount code when the link sheet has one. Other links are left as written.
4. **This week.** Published against failed, per platform, plus whatever analytics Postiz returned, and link-click figures when they are in that payload. The page is always there. Email and Telegram are off until you turn them on.
5. **Zernio bridge.** Off by default. When it is on, the platforms you name are sent to Zernio's API v2 with `requiresApproval: true`, and Approve calls `POST /posts/{id}/reviews`. Bring your own key. Read Zernio's terms before anyone but you uses it.
6. **Content insight.** On the queue: platforms with nothing waiting, packs in the library that have not been imported, and which format to make next (slides, reel, clip, long-form).
7. **Zar launch** (PostiZar Web App). One approved post, or a pack whose drafts are all approved, fans out to every connected channel in one click. You see a preview and a format check per channel first. The launch board then shows each channel as queued, sent, or failed, with the reason and a retry. Basic covers 3 channels, Pro 15, Pro+ 40. A draft cannot launch.

The accent starts on **Royale** (royal purple). Gold, green, yellow, burnt orange, and pastel pink are the other accents. Day and Night are a separate switch. The choice is saved for the browser that set it. The full picker is on Settings. A button on the edge of the side menu switches day and night from any page.

The side menu groups the desk: Create, Schedule, Channels, Results, Account, and Guide. Guide holds How it works, What it does for me, and Use cases. On a narrow screen the menu is closed until you press Menu.

## Run it on this computer

Node.js 22 or newer. No install step.

```bat
cd postizar-pro
npm start
```

Or double-click `start-postizar-pro.bat`. A Desktop shortcut can point at that file. The first run writes `.env` from the example if you use the bat file. Mock mode is the default, so the queue opens with sample drafts and no keys.

Open http://127.0.0.1:4420

Port 4420 is used because 4410 may already be taken.

## Run it on the VPS

Postiz stays in `/opt/postiz` on 127.0.0.1:4007. Put this desk next to it, not inside it:

```bash
sudo mkdir -p /opt/postizar-pro
# copy this folder to /opt/postizar-pro
cd /opt/postizar-pro
cp .env.example .env
# POSTIZ_URL=http://127.0.0.1:4007
# POSTIZ_MODE=live and POSTIZ_API_KEY= when the key exists
# PRO_ACCESS_TOKEN= a long password before any public name points here
docker compose up -d --build
```

Docker publishes `127.0.0.1:4420` only. Inside the container the process listens on all interfaces so the port mapping can reach it. The host binding is what keeps it off the public internet.

### Reverse proxy (OpenLiteSpeed)

Give the desk its own hostname. Leave Postiz on https://postizar.multifidex.cloud.

```
extprocessor postizarpro {
  type                    proxy
  address                 127.0.0.1:4420
  maxConns                20
  initTimeout             60
  retryTimeout            0
  respBuffer              0
}

context / {
  type                    proxy
  handler                 postizarpro
  addDefaultCharset       off
}
```

Set `PRO_ACCESS_TOKEN` before that hostname is public. Set `PUBLIC_URL` to the https address if email or Telegram should name it.

## Pack format

```
my-pack/
  pack.json
  video.mp4          optional; .mp4 is what Postiz will attach
  demo.srt           optional; kept with the draft, not uploaded as the video
  captions/
    youtube.md
    telegram.txt
    bluesky.txt
    x.json
```

`pack.json`:

```json
{
  "id": "vbi-sample-reel",
  "title": "Sample reel",
  "campaign": "postizar-sample",
  "format": "reel",
  "scheduledAt": "2026-12-20T09:00:00+11:00",
  "link": "https://viewbuyit.com/postizar/",
  "video": "video.mp4",
  "srt": "demo.srt",
  "platforms": ["youtube", "telegram", "bluesky", "x"]
}
```

- `scheduledAt` is required. A time with `Z` or an offset is used as written. A time with no offset, such as `2026-12-20 09:00`, is read in `TIMEZONE`.
- `platforms` is optional. If you leave it out, every caption file is used.
- Caption files are `captions/<platform>.md`, `.txt`, or `.json`. A JSON file uses `caption`, `text`, or `content`. Names such as `yt`, `twitter`, and `ig` are accepted.
- `format` is `slides`, `reel`, `clip`, or `long-form`. If you leave it out, a pack with no video is slides, a file with "clip" in the name is a clip, a long caption with video is long-form, and anything else with video is a reel.
- `link` is added only to captions that do not already contain a URL.
- One video is uploaded once and attached to each Postiz draft. `.mov` is kept off the draft: Postiz accepts `.mp4` (and png, jpg, gif, webp) on a post.
- A zip of the folder works. A single top folder inside the zip is unwrapped.

Try the samples in `examples/sample-pack` and `examples/sample-slides`. On the import page, type that path, or choose a zip.

## Link sheet

Links whose host is on the sheet (default `viewbuyit.com`, including `www`) gain:

- `utm_source` from the platform row
- `utm_medium` (default `social`)
- `utm_campaign` from the row, or from the pack if the row is blank
- `coupon` or `ref`, when the row has a parameter and a code, for example `?coupon=CODE`

A parameter already on the link is kept. Links on other sites are not rewritten. The sheet is edited in the desk and stored in its own SQLite file.

Posts on X that include a link can cost more. Leave the link out of the X caption if you want to avoid that.

## Env vars

See `.env.example`. The ones that matter:

| Variable | Purpose |
|---|---|
| `HOST`, `PORT` | Bind address. Default `127.0.0.1:4420`. |
| `POSTIZ_MODE` | `mock` (default) or `live`. |
| `POSTIZ_URL` | Postiz origin, default `http://127.0.0.1:4007`. `/public/v1` is added if it is missing. |
| `POSTIZ_API_KEY` | The organisation API key. Sent as the raw `Authorization` value, which is what Postiz expects. |
| `PRO_ACCESS_TOKEN` | Password for this desk. Empty means the pages are open, which is fine on localhost. |
| `LINK_HOSTS` | Starting sites to tag. |
| `PACKS_DIR` | Pack library used by content insight. |
| `POSTIZAR_TIER` | `basic` (3 channels), `pro` (15), or `pro+` (40). Default `pro`. |
| `ZERNIO_ENABLED` | `false` by default. |
| `ZERNIO_API_KEY`, `ZERNIO_BASE_URL`, `ZERNIO_PLATFORMS`, `ZERNIO_ACCOUNT_*` | Used only when the bridge is on. X is sent as `twitter`, which is the name in Zernio's API. |
| `DIGEST_EMAIL_ENABLED`, `SMTP_*`, `DIGEST_EMAIL_TO` | Weekly email. Off by default. |
| `DIGEST_TELEGRAM_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Weekly Telegram note. Off by default. |
| `TIMEZONE` | Default `Australia/Sydney`. |
| `BASE_PATH` | Set if the proxy mounts the desk under a path. |

Secrets stay in `.env`. That file is gitignored.

## Tests

```bash
cd postizar-pro
npm test
```

## What needs live keys

Mock mode needs none. To post for real:

- `POSTIZ_API_KEY` from the Postiz organisation, and the channels connected in Postiz (YouTube, Telegram, Bluesky, X, and any other you approve from this desk).
- `ZERNIO_API_KEY` plus `ZERNIO_ACCOUNT_TIKTOK` and `ZERNIO_ACCOUNT_INSTAGRAM` only if you turn the bridge on.
- SMTP details, or a Telegram bot token and chat id, only if you want the week sent somewhere. The page itself needs neither.

Approve never publishes by itself. Postiz (or Zernio, if the bridge is on) publishes when the scheduled time arrives.

## Licence note

PostiZar Pro is a separate program. It is not a modification of Postiz. It talks to Postiz only over the documented public HTTP API, and it keeps its own SQLite file. That is the aggregate arrangement in AGPL-3.0 section 5: an independent program beside the covered work. Postiz itself stays AGPL-3.0. See the repository `LICENSE`. This note explains the layout. It is not legal advice.

Powered by open-source Postiz (AGPL-3.0). PostiZar does not use the Postiz logo, and Postiz does not endorse PostiZar.

Copyright View Buy It.
