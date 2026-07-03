// tools.js — Rapport's 13 MCP tools. The AI client does reasoning, web
// enrichment, and drafting; these tools own memory and quality enforcement.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { lintDraft } from "./linter.js";
import { parseConnectionsCsv } from "./csv.js";
import {
  addPerson, upsertPersonByUrl, resolvePerson, addFacts, getDossier,
  searchPeople, setMyProfile, getMyProfile, logInteraction, recordOutcome,
  scheduleFollowup, getFollowups, stats, addVoiceSample, getVoiceSamples,
} from "./db.js";

const text = (value) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
});
const errorText = (message) => ({ content: [{ type: "text", text: `Error: ${message}` }], isError: true });

const personParam = z.union([z.number().int(), z.string()]).describe("Person id (number) or exact name.");

export function createMcpServer({ db }) {
  const server = new McpServer(
    { name: "rapport", version: "0.1.0" },
    {
      instructions:
        "Rapport is a networking copilot: relationship memory + outreach quality " +
        "enforcement. THE VOICE RULE COMES FIRST: drafts must sound like THE USER " +
        "on their phone, not like an assistant. Call get_voice before drafting and " +
        "imitate the samples' rhythm, greeting style, capitalization, slang, and " +
        "sentence length. Recruiters and engineers skim hundreds of identical " +
        "polished messages a week — write like a busy student texting a smart " +
        "friend: contractions, plain words, short sentences, at most one idea plus " +
        "one question. If the samples are lowercase and casual, BE lowercase and " +
        "casual. When unsure, cut words. Workflow: (1) get_my_profile + get_voice; " +
        "(2) for a new prospect, add_person with what the user pasted, then enrich " +
        "from PUBLIC sources (their GitHub, personal site, talks, posts) and save " +
        "every finding via add_facts with source URLs; (3) before drafting, call " +
        "get_dossier and think: why this person, why would they reply, what shared " +
        "context exists, what value can the user offer, which angle is least " +
        "transactional — rank 2-3 angles; (4) draft IN THE USER'S VOICE and ALWAYS " +
        "run check_draft — if it fails or warns, rewrite until clean; then apply " +
        "two tests: 'would they believe a thoughtful human wrote this specifically " +
        "for them?' and 'would the user's friends believe the user typed this?'; " +
        "vary tone, structure, and length between messages — no two alike; ten " +
        "exceptional messages beat a hundred average ones; (5) Rapport NEVER sends " +
        "anything — the user sends manually; after they confirm, log_interaction " +
        "(status sent, with the angle) and schedule_followup; record_outcome when " +
        "they hear back. Use get_followups for 'who's due today', search_people " +
        "with dormant_days to revive old ties, and stats to see which angles get " +
        "replies. Never scrape or automate LinkedIn.",
    }
  );

  server.registerTool("set_my_profile", {
    title: "Set My Profile",
    description: "Save one fact about the USER (key + value): school, skills, projects, interests, goals, story. Shared-context reasoning needs this.",
    inputSchema: { key: z.string(), value: z.string() },
  }, async ({ key, value }) => {
    try { setMyProfile(db, key, value); return text({ saved: { [key]: value } }); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("get_my_profile", {
    title: "Get My Profile",
    description: "The user's own background (school, skills, projects, goals). Read before reasoning about shared context.",
    inputSchema: {},
  }, async () => {
    try { return text(getMyProfile(db)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("add_voice_sample", {
    title: "Add Voice Sample",
    description: "Save a REAL message the user has written (a text, a DM that got a reply, an email). These are the ground truth for imitating the user's voice — collect 5-10 early.",
    inputSchema: {
      text: z.string().describe("The user's actual message, verbatim — typos and all."),
      context: z.string().optional().describe("Where it's from, e.g. 'text to friend', 'DM that got a reply'"),
    },
  }, async ({ text: sample, context }) => {
    try { return text({ id: addVoiceSample(db, sample, context ?? null), saved: true }); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("get_voice", {
    title: "Get Voice Samples",
    description: "The user's real writing samples. READ BEFORE EVERY DRAFT and imitate: rhythm, greeting style, capitalization, slang, sentence length. Drafts must pass 'would the user's friends believe they typed this?'.",
    inputSchema: {},
  }, async () => {
    try { return text(getVoiceSamples(db)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("import_connections", {
    title: "Import LinkedIn Connections",
    description: "Bulk-import the user's own network from LinkedIn's OFFICIAL Connections.csv export (Settings → Data Privacy → Get a copy of your data). Upserts by profile URL.",
    inputSchema: { csv_text: z.string().describe("Full text of Connections.csv") },
  }, async ({ csv_text }) => {
    try {
      const rows = parseConnectionsCsv(csv_text);
      let imported = 0, updated = 0;
      for (const row of rows) {
        const r = upsertPersonByUrl(db, row);
        r.inserted ? imported++ : updated++;
      }
      return text({ parsed: rows.length, imported, updated });
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("add_person", {
    title: "Add Person",
    description: "Add a prospect from what the user pasted or described. Facts go in separately via add_facts.",
    inputSchema: {
      name: z.string(),
      headline: z.string().optional(),
      company: z.string().optional(),
      title: z.string().optional(),
      location: z.string().optional(),
      linkedin_url: z.string().optional(),
      email: z.string().optional(),
      tags: z.string().optional().describe("Comma-separated, e.g. 'recruiter,fintech'"),
    },
  }, async (fields) => {
    try { return text(addPerson(db, fields)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("add_facts", {
    title: "Add Facts",
    description: "Attach atomic research findings to a person's dossier. Cite source_url for anything from the public web.",
    inputSchema: {
      person: personParam,
      facts: z.array(z.object({
        fact: z.string(),
        kind: z.enum(["education", "experience", "interest", "post", "achievement", "shared", "note"]).optional(),
        source_url: z.string().optional(),
      })).min(1),
    },
  }, async ({ person, facts }) => {
    try {
      const p = resolvePerson(db, person);
      return text({ person: p.name, added: addFacts(db, p.id, facts) });
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("get_dossier", {
    title: "Get Dossier",
    description: "Everything known about one person — profile, facts, full interaction history, open follow-ups — plus the user's own profile. Call this BEFORE drafting.",
    inputSchema: { person: personParam },
  }, async ({ person }) => {
    try { return text(getDossier(db, person)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("search_people", {
    title: "Search People",
    description: "Filter the relationship database: free-text query, company, tag, never_contacted (true = fresh prospects), dormant_days (N = no contact in N+ days — revival candidates).",
    inputSchema: {
      query: z.string().optional(),
      company: z.string().optional(),
      tag: z.string().optional(),
      never_contacted: z.boolean().optional(),
      dormant_days: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
  }, async (opts) => {
    try { return text(searchPeople(db, opts)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("check_draft", {
    title: "Check Draft (Authenticity Linter)",
    description: "REQUIRED before presenting any outreach draft. Deterministically rejects canned networking phrases, flattery patterns, emoji/exclamation overload. Rewrite until pass=true with zero warnings.",
    inputSchema: { text: z.string() },
  }, async ({ text: draft }) => {
    try { return text(lintDraft(draft)); }
    catch (err) { return errorText(err.message); }
  });

  server.registerTool("log_interaction", {
    title: "Log Interaction",
    description: "Record a message: direction out|in, status draft|sent|received, the angle used, and the content. Rapport never sends — log AFTER the user sends manually.",
    inputSchema: {
      person: personParam,
      direction: z.enum(["out", "in"]),
      channel: z.enum(["linkedin", "email", "irl", "other"]).optional(),
      status: z.enum(["draft", "sent", "received"]).optional(),
      angle: z.string().optional().describe("e.g. shared-school, recent-post, technical-question"),
      content: z.string(),
      happened_at: z.string().optional().describe("SQLite datetime; defaults to now"),
    },
  }, async ({ person, ...rest }) => {
    try {
      const p = resolvePerson(db, person);
      const id = logInteraction(db, { personId: p.id, ...rest });
      return text({ id, person: p.name });
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("record_outcome", {
    title: "Record Outcome",
    description: "Mark what happened to a sent message: replied, no_reply, meeting, referral, opportunity. Feeds stats.",
    inputSchema: {
      interaction_id: z.number().int(),
      outcome: z.enum(["replied", "no_reply", "meeting", "referral", "opportunity"]),
    },
  }, async ({ interaction_id, outcome }) => {
    try {
      const found = recordOutcome(db, interaction_id, outcome);
      return found ? text({ interaction_id, outcome }) : errorText(`No interaction ${interaction_id}.`);
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("schedule_followup", {
    title: "Schedule Follow-up",
    description: "Create a follow-up reminder (YYYY-MM-DD). Do this after every sent message.",
    inputSchema: { person: personParam, due_date: z.string(), reason: z.string().optional() },
  }, async ({ person, due_date, reason }) => {
    try {
      const p = resolvePerson(db, person);
      const id = scheduleFollowup(db, p.id, due_date, reason ?? null);
      return text({ id, person: p.name, due_date });
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("get_followups", {
    title: "Get Follow-ups Due",
    description: "Open follow-ups due on/before a date (default today) — 'who should I talk to today?'.",
    inputSchema: { due_by: z.string().optional().describe("YYYY-MM-DD, default today") },
  }, async ({ due_by }) => {
    try {
      const dueBy = due_by ?? new Date().toISOString().slice(0, 10);
      return text(getFollowups(db, { dueBy }));
    } catch (err) { return errorText(err.message); }
  });

  server.registerTool("stats", {
    title: "Outreach Stats",
    description: "Honest numbers: people, contacted, sent, reply rate, outcomes, and per-angle reply rates — learn which approaches actually work.",
    inputSchema: {},
  }, async () => {
    try { return text(stats(db)); }
    catch (err) { return errorText(err.message); }
  });

  return server;
}
