# Rapport v1 — Design Spec

**Date:** 2026-07-02
**Status:** Approved (paste-in copilot + official CSV import; MCP server form factor; draft-only).

## What Rapport is

An MCP server that turns an AI client (Claude Desktop/Code now, Poke later) into
a networking copilot. The client supplies reasoning, web enrichment, and
drafting; Rapport supplies what the client can't: **permanent relationship
memory** and **mechanical quality enforcement** of the vision's authenticity
rules (see VISION.md).

Hard boundaries (from the vision + platform rules):
- **No LinkedIn automation of any kind** — no scraping, no auto-connect, no
  DM-sending. Prospects enter by the user pasting what they see, or via
  LinkedIn's official Connections-CSV export of the user's own network.
- **Draft-only.** Rapport never sends anything; every message is reviewed and
  sent by the user. The server instructions must state this.
- The relationship database contains real people's info → lives in a
  **gitignored local SQLite file**, never committed.

## Architecture

```
Claude / Poke (reasoning · web search · drafting voice)
        │  MCP tools
Rapport server (Node 22 ESM)
  src/db.js      SQLite (better-sqlite3): schema + data-access functions
  src/linter.js  pure: lintDraft(text) -> { pass, violations }
  src/csv.js     pure: parseConnectionsCsv(text) -> rows
  src/tools.js   createMcpServer(): 13 tools + instructions
  src/stdio.js   stdio entry (Claude Desktop/Code)  [primary]
  src/server.js  streamable-HTTP entry + auth.js    [ShopTalk pattern, for Poke later]
  test/          node --test, temp/:memory: DBs
  data/          rapport.db (gitignored)
```

DB path: `RAPPORT_DB` env var, default `./data/rapport.db` (dir auto-created).
Tests use `:memory:`.

## Schema (SQLite)

- `people(id, name, headline, company, title, location, linkedin_url UNIQUE,
  email, tags, source 'manual'|'import', connected_on, created_at, updated_at)`
- `facts(id, person_id→people ON DELETE CASCADE, kind
  'education'|'experience'|'interest'|'post'|'achievement'|'shared'|'note',
  fact, source_url, created_at)` — the dossier as atomic, sourced findings
- `interactions(id, person_id→people, direction 'out'|'in', channel
  'linkedin'|'email'|'irl'|'other', status 'draft'|'sent'|'received', angle,
  content, outcome NULL|'replied'|'no_reply'|'meeting'|'referral'|'opportunity',
  happened_at)`
- `followups(id, person_id→people, due_date 'YYYY-MM-DD', reason,
  status 'open'|'done'|'dropped', created_at)`
- `my_profile(key PRIMARY KEY, value)` — the USER's own story (school, skills,
  projects, interests, goals) so "shared context" reasoning has both sides

## The 13 tools

| Tool | Behavior |
|---|---|
| `set_my_profile(key, value)` / `get_my_profile()` | Upsert/read the user's background |
| `import_connections(csv_text)` | Parse LinkedIn Connections.csv (skip notes preamble; quoted fields); upsert by linkedin_url; returns {imported, skipped} |
| `add_person({name, headline?, company?, title?, location?, linkedin_url?, email?, tags?})` | Insert person (source manual); returns the row |
| `add_facts(person, facts:[{fact, kind?, source_url?}])` | Attach dossier facts |
| `get_dossier(person)` | Person + facts + interactions + open followups + my_profile (full reasoning context in one call) |
| `search_people({query?, company?, tag?, never_contacted?, dormant_days?, limit?})` | Filtered list (query matches name/company/title/headline) |
| `check_draft(text)` | **The linter** (below). Returns {pass, violations} |
| `log_interaction({person, direction, channel?, status?, angle?, content, happened_at?})` | Record a draft/sent/received message |
| `record_outcome(interaction_id, outcome)` | Mark replied/meeting/referral/… |
| `schedule_followup(person, due_date, reason?)` | Create follow-up |
| `get_followups({due_by?})` | Open follow-ups due (default: today or earlier), joined with names |
| `stats()` | Sent count, reply rate, outcome counts, per-angle breakdown — the honest v1 learning loop |

`person` params accept a numeric id or an exact name (helper `resolvePerson`;
ambiguous/missing names return a clear error listing candidates).

## The authenticity linter (signature feature)

Pure `lintDraft(text)`; deterministic; unit-tested. Violations carry
`{ level: 'error'|'warn', rule, match, hint }`; `pass` = zero errors.

- **Errors — banned phrases** (case-insensitive, from VISION "Avoid" +
  unambiguous slop): "i hope you're doing well" / "hope you are doing well",
  "i came across your profile" / "came across your profile", "would love to
  connect", "love to pick your brain", "touching base" / "touch base",
  "circle back", "synergy", "i'm reaching out" / "reaching out to you",
  "your journey resonated" / "resonated with me", "truly inspiring",
  "huge fan of your", "rockstar", "ninja", "guru", "value-add",
  "in today's fast-paced".
- **Errors — flattery/emptiness patterns:** ≥2 exclamation marks; >2 emoji.
- **Warnings:** length > 500 chars (LinkedIn first messages should be short;
  hint says tighten), generic opener "Hi <name>, I" followed by "wanted to".
- Exported `BANNED_PHRASES` array so the list is extendable in one place.

## Server instructions (encode the vision)

The `instructions` string requires the client to: gather/enrich before
drafting (get_dossier first; add_facts for anything learned from public
sources); think through the strategic-reasoning checklist (why them, why would
they reply, shared context, what value the user offers, least-transactional
angle); rank 2–3 angles before drafting; **always run check_draft and rewrite
until it passes**; apply the Human Authenticity Test verbatim; vary tone/
structure/length between messages; prefer 10 exceptional messages over 100
average ones; log every sent message with its angle and schedule a follow-up;
never claim to send anything — the user sends manually.

## Transports & auth

- `stdio.js` — primary (Claude Desktop/Code config points here).
- `server.js` + `auth.js` — streamable HTTP at /mcp + /api/health, MCP_TOKEN
  fail-closed-to-loopback, constant-time compare, UUID-strip + forceAccept —
  lifted from the proven ShopTalk pattern, so hosting for Poke later is a
  deploy, not a build.

## Testing

`node --test`: linter rules (each banned phrase, emoji/exclamation counting,
pass case); CSV parser (preamble skip, quoted commas, missing email); DB layer
on `:memory:` (upsert-by-url, cascade delete, dormant/never-contacted filters,
stats math); `resolvePerson` ambiguity. Tool layer smoke via `tools/list`
(13 tools) on a booted server.

## Stack

Node 22 ESM · @modelcontextprotocol/sdk · zod · better-sqlite3. Scripts:
`npm start` (stdio), `npm run http`, `npm test`. `.gitignore`: node_modules,
data/, .env*.

## Non-goals (v1)

Email sending, browser extension, any LinkedIn automation, web UI, embeddings/
ML (stats() is analytics), multi-user, hosting (pattern included, deploy later).
