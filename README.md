# Paperwork

A personal inbox for paper mail and PDFs. Scan a letter with the iPhone, or drop a PDF in the
browser, and a few seconds later it is in the inbox with a title, sender, date, amount, category
and what you have to do about it. Every page is stored as text, so everything is searchable.

Single user, self-hosted, one container. Reading is done by a model through
[OpenRouter](https://openrouter.ai); which model is a setting. That means the pages of every
document you add are sent to OpenRouter and the model provider behind it.

## Run it

```bash
cp .env.example .env      # set OPENROUTER_KEY_FILE to the file holding your OpenRouter key
make up                   # builds and starts; open http://localhost:16669
```

**Open it straight away and choose a password.** Until you do, whoever opens the page first sets
it, and by default the port is reachable from your whole network.

Then, in **Settings**:

1. Add your **categories** (the folders you would file paper into) with a short description each.
   The description is what the model goes by, so "the rented flat: lease, rent changes, utility
   bills" works better than a bare name.
2. Write two or three sentences under **About you** (on the *Reading* tab): who lives in the
   household, who your employer is. This is how a letter about your child ends up in the right
   category.
3. Create a **phone token** on the *iPhone* tab and follow the Shortcut steps shown there.

Language, light or dark, changing the password and signing out are in the bar at the top right.

Without an API key the app still starts and stores what you add; documents wait as "failed" with
the reason and can be retried once the key is there.

### Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `OPENROUTER_KEY_FILE` | none | File containing the OpenRouter API key; mounted read-only |
| `OPENROUTER_API_KEY` | none | The key itself, instead of a file |
| `PORT` | `16669` | Port on the host |
| `BIND` | `0.0.0.0` | `127.0.0.1` keeps it to this machine, for example behind a reverse proxy or `tailscale serve` |
| `DATA_PATH` | `./data` | Where the database and documents live |
| `READING_MODEL`, `REREAD_MODEL` | see below | Used on the very first start only; afterwards the models are settings in the app |
| `EXCHANGE_RATE_URL` | the ECB's daily rate file | Where the euro rate for the Status page comes from; `off` means no lookup, and costs stay in US dollars |

## Adding documents

- **Browser:** drop PDFs or photos anywhere on the page, or click *Add documents*. Each PDF is
  one document. Photos added together become the pages of one document. JPEG, PNG, HEIC, WebP
  and TIFF work. Add as many at once as you like: the browser sends them one document at a
  time and shows how far along it is, each one is read as soon as it has arrived, and if the
  connection drops, *Try again* sends only what is still missing. Keep the tab open meanwhile.
- **iPhone:** an iOS Shortcut sends the scan to `POST /api/ingest` (multipart field `file`,
  header `Authorization: Bearer <token>`). A phone token can add documents and nothing else, so
  a lost phone cannot read the archive.

```bash
curl -H "Authorization: Bearer pwk_..." -F file=@letter.pdf http://localhost:16669/api/ingest
```

The phone has to reach the machine: same Wi-Fi, or a VPN such as Tailscale when away.
A file that was already added is recognised and not stored twice.

## How a document is read

1. Photos are straightened and turned into a PDF; every page is rendered as an image.
2. If the PDF carries its own text **and that text is sound**, the text is stored exactly as it is
   and the model only describes the document. This is cheap and cannot misread a digit. Such pages
   are shown as plain text rather than formatted Markdown.
3. Otherwise (scans, photos, and PDFs whose text layer is broken, which many bank statements are)
   the model reads the page images and writes each page as Markdown.
4. Checkable facts become **flags** in the inbox: an IBAN whose check digits do not add up,
   unreadable or handwritten passages, a sender not seen before, a missing or future date, no
   category.

**Read again** on a document sends its page images to the second, stronger model. Use it when a
flag or your own eye says the first reading is off, or when you want a digital PDF as formatted
Markdown. It replaces what the first reading found; your notes stay.

A page that lies on its side or upside down can be **rotated**: with the two buttons at the page, or
with the keys L and R for the page in view. The turn is kept for each page, and *Read again* sees the
page as you turned it. Rotating reads nothing and costs nothing by itself, the PDF stays exactly as
it arrived (so *Download PDF* gives the page unturned), and it has to wait while a document is being
read.

Both models are settings (Settings → Reading, with current prices). The defaults are
`google/gemini-4-hydrogen` for reading and `openai/gpt-6.2-sol` for reading again; measured on a
set of 28 real documents that is about 1.3 cents per scanned page. Changing a model there is all
it takes to move to a newer one.

A document of more than 80 pages that would have to be read from images is refused, so that a
manual added by accident is not billed. Split it, or add the part you need.

## Your data

Everything is under `DATA_PATH` (default `./data`): `paperwork.sqlite` and one folder per document
with the original PDF and its page images. Back up that folder; restoring it restores the app.

The API key is read from a file or an environment variable and is never stored in the database.

## Two-step sign-in

One password protects the archive. If the app can be reached from the internet, add a second step:
in the account menu (top right) choose **Two-step sign-in**, scan the QR code with an authenticator
app (Aegis, Google Authenticator, 1Password and the like) and confirm with a code from it. From
then on signing in takes the password and the app's current six-digit code.

- You get ten **recovery codes** when you switch it on. Each signs you in once in place of the
  app's code. Keep them away from the phone; the account menu makes new ones.
- Phone tokens and assistant tokens are not affected: each can do only its one thing.
- Eight wrong passwords or codes within ten minutes pause all sign-in attempts for a while.
- Phone gone and no recovery code left? On the server, with `sqlite3` installed, this switches it
  off again (the password stays):

```bash
sqlite3 data/paperwork.sqlite "UPDATE account SET totp_secret = NULL, totp_pending = NULL, \
  totp_enabled_at = NULL, totp_last_step = 0; DELETE FROM recovery_codes;"
```

## Status

The Status page answers three questions:

- **What has reading cost?** Every paid model request is written to a ledger, so the sums stay
  right when a document is read again or deleted: this month, last month, this year, in total,
  month by month and model by model. OpenRouter bills in US dollars; the page shows euros, using
  the European Central Bank's reference rate of the day each document was read (the server
  fetches that one public file twice a day; nothing about you or your documents is sent). It also
  shows the credit left on the OpenRouter account behind your key.
- **How much disk does it take?** The data folder by original PDFs, page images, thumbnails and
  database, the free space on its disk, and the largest documents.
- **What happened?** A log of documents arriving, being read (model, pages, seconds, cost),
  failing and being deleted, plus sign-ins, token and model changes and restarts. It keeps the
  latest 5,000 entries.

## Asking an assistant

An AI assistant can look things up in the archive: "what do I still have to pay this month",
"what did the electricity invoices come to in 2026", "what does the letter from the tax office
say". Paperwork offers this over [MCP](https://modelcontextprotocol.io) at `/mcp` (Streamable
HTTP). The assistant can only read; documents still arrive by upload or from the phone, and only
you file, edit or delete them.

1. On the *Assistant* tab in Settings, create a token (it starts with `pwr_`).
2. In the assistant, add an MCP server with the address `http://<this machine>:16669/mcp` and the
   token as bearer token.

- **Open WebUI:** Admin settings → External Tools → add a server of the type *MCP (Streamable
  HTTP)*, authentication *Bearer*. If Open WebUI runs in Docker on the same machine, `localhost`
  is its own container: use the machine's network address.
- **Claude** (web, desktop, phone): add a custom connector with the address and a request header
  `Authorization: Bearer pwr_...`. Claude connects from Anthropic's servers, not from your device,
  so it needs a public `https://` address on port 443 that leads to `/mcp`, for example through a
  tunnel or a reverse proxy. Publish only the `/mcp` path, not the whole app.

The assistant gets four tools: `search_documents` (words, sender, category, kind, date and due-date
ranges), `get_document` (the facts and the full text), `get_overview` (categories, senders, kinds,
years) and `sum_amounts` (totals by sender, category, kind, year or month).

Two things to know. Whatever the assistant reads goes to the model behind it, so a cloud
assistant means a second company besides OpenRouter sees those documents. And a read token opens
`/mcp` and nothing else: it cannot add, change or delete, and it does not work on `/api`.

```bash
curl -X POST http://localhost:16669/mcp -H "Authorization: Bearer pwr_..." \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## API

Everything the web app does goes through `/api`. Requests carry the session cookie set at sign-in;
only `/api/ingest` also accepts a phone token. `/mcp` is separate and accepts only a read token.
Errors are `{ "error": code, "message": text }`.

| Route | Purpose |
|---|---|
| `POST /api/ingest` | Add documents (multipart, field `file`, repeatable) |
| `GET /api/documents` | List and search: `state`, `q`, `categoryId`, `correspondentId`, `kind`, `year`, `sort`, `limit`, `offset` |
| `GET` · `PATCH` · `DELETE /api/documents/{id}` | One document with its page text; edit its details; delete it |
| `POST /api/documents/{id}/reread` · `/retry` | Read again with the second model; retry a failed reading |
| `POST /api/documents/state` | File or un-file several documents |
| `GET /api/documents/{id}/file` · `/pages/{n}/image` · `/pages/{n}/thumb` | The PDF and the page images |
| `POST /api/documents/{id}/pages/{n}/turn` | Rotate one page by a quarter: `{"direction": "left"}` or `"right"`. The turns are in `pageTurns` (degrees clockwise by page number); add `?turn=90` to the image address of a turned page, so caches keep it apart |
| `/api/categories`, `/api/correspondents` | The categories and senders, each with `count` (all its documents) and `filed` (those in the archive) |
| `GET /api/facets` | Counts for the navigation, and the kinds and years in use |
| `GET /api/documents/facets` | The filter choices for a list (years, kinds, categories, senders), each with the number of documents it leads to. Takes the same filters as `GET /api/documents` |
| `GET` · `PATCH /api/settings`, `GET /api/models` | Models, household profile, language; models on offer |
| `/api/tokens` | Phone tokens (`scope: "ingest"`, the default) and assistant tokens (`scope: "read"`) |
| `GET /api/status`, `GET /api/status/balance` | Costs (`tz` = minutes east of UTC, for month boundaries), storage and counts; OpenRouter credit left |
| `GET /api/log` | The activity log, newest first: `limit`, `before` (an entry id), `level=problems` |
| `/api/auth/*` | First-run setup, sign in (`password`, and `code` with two-step sign-in on) and out, change password |
| `/api/auth/totp`, `/totp/setup` · `/enable` · `/disable` · `/recovery-codes` | Two-step sign-in: state, start (new secret), confirm with a code, switch off, new recovery codes |

## Development

```bash
make api     # API alone in a container on http://127.0.0.1:5080
make web     # web app with hot reload on http://localhost:5173 (proxies /api to the API)
```

The API is built inside the .NET SDK image, so no local .NET install is needed. In `web/`,
`npm run build` type-checks and builds, and `npm run check-locales` verifies that English, German
and Croatian have the same keys.

```
api/         .NET 10 minimal API: SQLite (Dapper, FTS5), the reading pipeline, auth
  Reading/   PDF tools, text-layer check, model client, prompt and parser, fact checks
  Pipeline/  ingest, queue, background worker
  Endpoints/ the routes above
web/         React + Vite + Tailwind; English, German, Croatian
Dockerfile   builds both into one image with poppler and ImageMagick
```

## License

MIT, see [LICENSE](LICENSE).
