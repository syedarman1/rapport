# Rapport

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
claude mcp add rapport -- node /Users/syedarman/Desktop/rapport/src/stdio.js
```

**Claude Desktop** — add to `~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "rapport": {
      "command": "node",
      "args": ["/Users/syedarman/Desktop/rapport/src/stdio.js"]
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

## HTTP mode (for hosting later)

```bash
MCP_TOKEN=some-long-random-string npm run http   # /mcp + /api/health on :4600
```
Same hardening as its sibling project ShopTalk: token required via header
(Bearer / X-API-Key / X-Rapport-Token), fail-closed to loopback when unset,
constant-time compare, clean JSON errors. Local Claude should use stdio instead.

## Tests

```bash
npm test
```
Covers the linter rules, the Connections.csv parser, the SQLite layer
(dossiers, dormant/never-contacted filters, stats math), and auth.
