// db.js — SQLite persistence for Rapport. Functions take `db` as the first
// argument (no module state); tests pass ":memory:". The real DB defaults to
// ./data/rapport.db (gitignored — it contains real people's information).
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  headline TEXT, company TEXT, title TEXT, location TEXT,
  linkedin_url TEXT UNIQUE, email TEXT,
  tags TEXT DEFAULT '',
  source TEXT DEFAULT 'manual',
  connected_on TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  kind TEXT DEFAULT 'note',
  fact TEXT NOT NULL,
  source_url TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,
  channel TEXT DEFAULT 'linkedin',
  status TEXT DEFAULT 'sent',
  angle TEXT,
  content TEXT NOT NULL,
  outcome TEXT,
  happened_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  due_date TEXT NOT NULL,
  reason TEXT,
  status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS my_profile (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS voice_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  context TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`;

export function openDb(path = process.env.RAPPORT_DB || "./data/rapport.db") {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.exec(SCHEMA);
  return db;
}

const PERSON_FIELDS = ["name", "headline", "company", "title", "location", "linkedin_url", "email", "tags", "source", "connected_on"];

export function addPerson(db, fields) {
  if (!fields?.name) throw new Error("addPerson: `name` is required.");
  const cols = PERSON_FIELDS.filter((f) => fields[f] != null);
  const info = db
    .prepare(`INSERT INTO people (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .run(...cols.map((c) => fields[c]));
  return db.prepare("SELECT * FROM people WHERE id = ?").get(info.lastInsertRowid);
}

/** Insert or (matched on linkedin_url) refresh company/title/connected_on. */
export function upsertPersonByUrl(db, row) {
  const existing = row.linkedin_url
    ? db.prepare("SELECT id FROM people WHERE linkedin_url = ?").get(row.linkedin_url)
    : null;
  if (existing) {
    db.prepare(
      "UPDATE people SET company = COALESCE(?, company), title = COALESCE(?, title), " +
      "connected_on = COALESCE(?, connected_on), email = COALESCE(?, email), " +
      "updated_at = datetime('now') WHERE id = ?"
    ).run(row.company, row.title, row.connected_on, row.email, existing.id);
    return { id: existing.id, inserted: false };
  }
  const p = addPerson(db, { ...row, source: row.source ?? "import" });
  return { id: p.id, inserted: true };
}

/** ref = numeric id or exact (case-insensitive) name. Clear errors otherwise. */
export function resolvePerson(db, ref) {
  if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
    const p = db.prepare("SELECT * FROM people WHERE id = ?").get(Number(ref));
    if (!p) throw new Error(`No person with id ${ref}.`);
    return p;
  }
  const matches = db.prepare("SELECT * FROM people WHERE lower(name) = lower(?)").all(String(ref));
  if (matches.length === 0) throw new Error(`No person named "${ref}". Use search_people or add_person first.`);
  if (matches.length > 1) {
    const list = matches.map((m) => `${m.id}: ${m.name} (${m.company ?? "?"})`).join("; ");
    throw new Error(`Multiple people named "${ref}" — use an id. Candidates: ${list}`);
  }
  return matches[0];
}

export function addFacts(db, personId, facts) {
  const ins = db.prepare("INSERT INTO facts (person_id, kind, fact, source_url) VALUES (?, ?, ?, ?)");
  let n = 0;
  for (const f of facts) {
    if (!f?.fact) continue;
    ins.run(personId, f.kind ?? "note", f.fact, f.source_url ?? null);
    n++;
  }
  return n;
}

export function getDossier(db, ref) {
  const person = resolvePerson(db, ref);
  return {
    person,
    facts: db.prepare("SELECT * FROM facts WHERE person_id = ? ORDER BY id").all(person.id),
    interactions: db.prepare("SELECT * FROM interactions WHERE person_id = ? ORDER BY happened_at").all(person.id),
    followups: db.prepare("SELECT * FROM followups WHERE person_id = ? AND status = 'open' ORDER BY due_date").all(person.id),
    my_profile: getMyProfile(db),
    voice_samples: getVoiceSamples(db),
  };
}

/** Real messages the user has written — the ground truth for imitating their voice. */
export function addVoiceSample(db, text, context = null) {
  if (!text) throw new Error("addVoiceSample: `text` is required.");
  const info = db.prepare("INSERT INTO voice_samples (text, context) VALUES (?, ?)").run(text, context);
  return Number(info.lastInsertRowid);
}

export function getVoiceSamples(db) {
  return db.prepare("SELECT * FROM voice_samples ORDER BY id DESC").all();
}

export function searchPeople(db, { query, company, tag, never_contacted, dormant_days, limit = 20 } = {}) {
  const where = [];
  const args = [];
  if (query) {
    where.push("(lower(name) LIKE ? OR lower(company) LIKE ? OR lower(title) LIKE ? OR lower(headline) LIKE ?)");
    const like = `%${String(query).toLowerCase()}%`;
    args.push(like, like, like, like);
  }
  if (company) { where.push("lower(company) LIKE ?"); args.push(`%${String(company).toLowerCase()}%`); }
  if (tag) { where.push("lower(tags) LIKE ?"); args.push(`%${String(tag).toLowerCase()}%`); }
  if (never_contacted) where.push("id NOT IN (SELECT DISTINCT person_id FROM interactions)");
  if (dormant_days != null) {
    where.push(
      "id IN (SELECT person_id FROM interactions GROUP BY person_id " +
      "HAVING max(happened_at) < datetime('now', ?))"
    );
    args.push(`-${Number(dormant_days)} days`);
  }
  const sql = `SELECT * FROM people ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY updated_at DESC LIMIT ?`;
  return db.prepare(sql).all(...args, Number(limit));
}

export function setMyProfile(db, key, value) {
  db.prepare("INSERT INTO my_profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function getMyProfile(db) {
  return Object.fromEntries(db.prepare("SELECT key, value FROM my_profile").all().map((r) => [r.key, r.value]));
}

export function logInteraction(db, { personId, direction, channel = "linkedin", status = "sent", angle = null, content, happened_at = null }) {
  if (!content) throw new Error("logInteraction: `content` is required.");
  if (!["out", "in"].includes(direction)) throw new Error("direction must be 'out' or 'in'.");
  const info = db.prepare(
    "INSERT INTO interactions (person_id, direction, channel, status, angle, content, happened_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))"
  ).run(personId, direction, channel, status, angle, content, happened_at);
  return Number(info.lastInsertRowid);
}

export function recordOutcome(db, interactionId, outcome) {
  const info = db.prepare("UPDATE interactions SET outcome = ? WHERE id = ?").run(outcome, interactionId);
  return info.changes > 0;
}

export function scheduleFollowup(db, personId, dueDate, reason = null) {
  const info = db.prepare("INSERT INTO followups (person_id, due_date, reason) VALUES (?, ?, ?)").run(personId, dueDate, reason);
  return Number(info.lastInsertRowid);
}

export function getFollowups(db, { dueBy } = {}) {
  return db.prepare(
    "SELECT f.*, p.name, p.company FROM followups f JOIN people p ON p.id = f.person_id " +
    "WHERE f.status = 'open' AND f.due_date <= ? ORDER BY f.due_date"
  ).all(dueBy);
}

const REPLY_OUTCOMES = "('replied','meeting','referral','opportunity')";

export function stats(db) {
  const people = db.prepare("SELECT COUNT(*) c FROM people").get().c;
  const contacted = db.prepare("SELECT COUNT(DISTINCT person_id) c FROM interactions WHERE direction='out' AND status='sent'").get().c;
  const sent = db.prepare("SELECT COUNT(*) c FROM interactions WHERE direction='out' AND status='sent'").get().c;
  const replies = db.prepare(`SELECT COUNT(*) c FROM interactions WHERE direction='out' AND status='sent' AND outcome IN ${REPLY_OUTCOMES}`).get().c;
  const outcomes = Object.fromEntries(
    db.prepare("SELECT outcome, COUNT(*) c FROM interactions WHERE outcome IS NOT NULL GROUP BY outcome").all().map((r) => [r.outcome, r.c])
  );
  const byAngle = db.prepare(
    "SELECT angle, COUNT(*) sent, " +
    `SUM(CASE WHEN outcome IN ${REPLY_OUTCOMES} THEN 1 ELSE 0 END) replies ` +
    "FROM interactions WHERE direction='out' AND status='sent' AND angle IS NOT NULL GROUP BY angle ORDER BY sent DESC"
  ).all().map((r) => ({ ...r, replyRate: r.sent ? r.replies / r.sent : 0 }));
  return { people, contacted, sent, replies, replyRate: sent ? replies / sent : 0, outcomes, byAngle };
}
