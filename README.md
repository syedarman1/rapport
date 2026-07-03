# Rapport

![CI](https://github.com/syedarman1/rapport/actions/workflows/ci.yml/badge.svg)

**An AI networking copilot: relationship memory + outreach quality enforcement, as an MCP server.**

Rapport turns an AI client (Claude Desktop, Claude Code — later Poke) into a
networking partner. The split is deliberate: the **AI client** does what LLMs do
well — research people from public sources, reason about why a connection
matters, draft in a human voice. **Rapport** does what LLMs can't: remember
every person, fact, message, and outcome permanently, and **mechanically reject
inauthentic outreach** — a draft containing "I hope you're doing well" or
"came across your profile" cannot pass its linter, ever.

**Hard boundaries, by design:**
- **No LinkedIn automation.** No scraping, no auto-connect, no bot-sent DMs.
  Prospects enter Rapport because *you* paste what you see, or via LinkedIn's
  **official** Connections.csv export of your own network.
- **Draft-only.** Rapport never sends anything. Every message is reviewed and
  sent by you — the point is 10 exceptional messages, not 100 average ones.
- **Your data stays local.** The relationship database is a gitignored SQLite
  file (`data/rapport.db`) on your machine.

See [VISION.md](VISION.md) for the full product vision.

## Quickstart

```bash
npm install
npm test          # 28 tests
```

**Claude Code:**
```bash
claude mcp add rapport -- node /path/to/rapport/src/stdio.js
```

**Claude Desktop** — add to `~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "rapport": {
      "command": "node",
      "args": ["/path/to/rapport/src/stdio.js"]
    }
  }
}
```

**First-run ritual (10 minutes):**
1. Tell it your story — *"save my profile: CS junior at …, building …, looking for SWE internships"* (→ `set_my_profile`)
2. **Teach it your voice** — paste 5–10 real messages you've actually sent (texts about career stuff, DMs that got replies) (→ `add_voice_sample`). This is what makes drafts sound like *you* instead of like every other AI-polished message in a recruiter's inbox.
3. Export your network — LinkedIn → Settings → Data Privacy → *Get a copy of your data* → **Connections** — and paste the CSV (→ `import_connections`)
4. Paste any interesting person's profile text and ask for a dossier + outreach angles + a draft

## The 15 tools

| Group | Tools |
|---|---|
| You | `set_my_profile` · `get_my_profile` · `add_voice_sample` · `get_voice` (your real messages — drafts must imitate them) |
| Ingest | `import_connections` (official CSV) · `add_person` · `add_facts` (sourced findings) |
| Recall | `get_dossier` (everything about one person) · `search_people` (incl. `never_contacted`, `dormant_days`) |
| Quality | **`check_draft`** — the authenticity linter: bans canned networking phrases AND AI-tell vocabulary ("passionate about", "delve", "leverage"…); warns on cover-letter formality (em-dashes, semicolons, "Dear", "Best regards") |
| Track | `log_interaction` · `record_outcome` · `schedule_followup` · `get_followups` · `stats` (reply rate per angle) |

## Use it from Poke (hosted)

Rapport's HTTP mode is built for this (same hardening as its sibling ShopTalk:
header-only token auth, fail-closed to loopback, constant-time compare, clean
JSON errors).

1. Deploy this repo to Railway/Render/Fly (Dockerfile included).
2. **Mount a persistent volume at `/data`** — the SQLite relationship DB lives
   there; without a volume your memory is wiped on every redeploy.
3. Set `MCP_TOKEN` to a long random string.
4. Connect Poke:
   ```bash
   npx poke@latest mcp add https://<your-host>/mcp -n Rapport -k <MCP_TOKEN>
   ```
5. Text Poke: *"add this person to rapport: <paste their profile>"*.

**One-DB rule:** the hosted DB and your local stdio DB are *separate memories*.
If Poke is your primary way in, treat the hosted DB as the real one and do the
one-time setup (voice samples, profile, CSV import) through Poke — or run
locally only. Don't split your memory across both.

Local HTTP for testing: `MCP_TOKEN=x npm run http` (`/mcp` + `/api/health` on :4600).

## Tests

```bash
npm test
```
Covers the linter rules, the Connections.csv parser, the SQLite layer
(dossiers, dormant/never-contacted filters, stats math), and auth.
