# Security

How the local server and the extension are protected. The rest of the design is in
[architecture.md](architecture.md).

- `/api/` routes are the only ones that skip the CSRF token and Origin check: they need the bearer
  token (no cookies are involved), and POSTs there accept only `application/json`, which a web
  page cannot send cross-origin without a preflight the server never answers. `POST
  /api/fill/log` can only move a known new or saved job to "Applying" and add form question
  wordings (length-checked, at most 40 a report and 200 kept).
- The fill API (`GET /api/fill?url=`) answers only with `Authorization: Bearer <pairing token>`,
  compared in constant time. The token is random, stored in the database's meta table, shown in
  Settings (Resume and answers) and replaceable there. The API sends no CORS headers, so web pages cannot read it;
  only the extension's background worker (with host permission for 127.0.0.1 and localhost) calls
  it, and its options accept only a loopback http address. The Host check still applies.
- The extension's content scripts run only on the Greenhouse, Lever and Ashby application hosts,
  fill only on a click, set values through the native setters with input and change events,
  and never submit. Dropdowns are driven with synthetic pointer events on the widget and its
  option; hidden validation inputs (`aria-hidden`, negative `tabIndex`) are skipped, and a toggle
  button is pressed only when it cannot submit a form (no form owner, or `type="button"`). Draft
  answers reach forms only when every evidence check passed and their basis is the resume or
  answer bank.
- Binds to 127.0.0.1. Requests whose Host is not `127.0.0.1:<port>` or `localhost:<port>` get
  421, which blocks DNS rebinding.
- POST needs the per-process CSRF token; one with an old token changes nothing, and goes back to its page when
  that is one of the app's own. A cross-origin Origin header gets 403. Redirect targets
  must be same-site paths.
- Content-Security-Policy: `default-src 'none'`, scripts and styles from self only (inline style
  attributes are allowed for bar widths), `form-action 'self'`, `frame-ancestors 'none'`; also
  `nosniff`, `no-store` and `Referrer-Policy: same-origin` (`no-referrer` would make the browser
  send `Origin: null` with the app's own forms, which the origin check refuses).
- Every interpolated value is HTML-escaped by the `html` template tag. Posting descriptions are
  stored and shown as plain text. Links render only for http(s) URLs, with
  `rel="noopener noreferrer"`.
- The second copy (`backup.folder`, set only in `config.json`) holds what the user recorded, so the
  app refuses a folder inside the repository. Putting it in a synced folder is the user's choice.
- Exports are attachments built from stored data: calendar URLs only for http(s) postings, and
  CSV cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading quote.
- Request bodies are capped at 1 MB (12 MB for the people pages, which move whole note files). Board tokens are limited to `[A-Za-z0-9._-]` (Recruitee: a
  lowercase DNS label), checked again before any URL is built.
- **People pages (`/people/`).** They hold private contacts, so nothing there is answered on trust.
  Other sites get 403: a request must be same-origin by its fetch metadata, except opening the page
  itself, and a POST also needs this app's Origin, JSON and an `X-People` header, which a web page
  elsewhere cannot add without a preflight that is never answered. The Host check applies too. The
  folder's server gets the key it wrote for itself; the browser never sees that key, and the
  browser's cookies and Origin are not passed on. Nothing that passes is logged or stored, and paths
  cannot leave the mount. The only change made to a page is this app's own menu, put in marked places
  of the opening page; it holds no text from that folder.
- **Claude's tools** (`mcp`, `/ask`). No tool sends, applies, deletes or reaches the internet. The only
  changes are saving a job, moving its stage and adding a note, each checked again by the app and kept so it
  can be undone (the last ten). In the panel a change is only suggested: the app makes the checked one when the
  user presses **Do it**. Its Claude process gets these tools alone (`--tools ""`, `--strict-mcp-config`, no
  settings). From Claude Code, changes are made at once and listed on the Ask Claude page. Text from postings is
  marked as written by others and never as instructions; if some got through, those three undoable changes are
  the most it could cause. The connection is a child process over standard input and output, with no port open.
- **Postings that address AI tools:** such a line is shown to the user as a warning, and invisible characters are
  removed before any posting text reaches Claude. It is a help, not a guarantee, so drafts are still reviewed.
- **The guide's files** are read only from the paths in `config.json`, which no page can change. Their text is
  escaped and drawn from a small set of Markdown, with links only to http(s). The one write is ticking a one-time
  item in the first file, which changes that checkbox and nothing else.
- **Stages from the people pages** (`/people/stages`) pass the same checks as the rest of `/people/`
  and accept only a job id with a known stage, or an undo.
- The people folder's path is read only from the Git-ignored `config.json` and no page can change it,
  because the app starts `bridge.py` from it (Python in isolated mode, hidden window).
