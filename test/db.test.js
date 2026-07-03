import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openDb, addPerson, upsertPersonByUrl, resolvePerson, addFacts, getDossier,
  searchPeople, setMyProfile, getMyProfile, logInteraction, recordOutcome,
  scheduleFollowup, getFollowups, stats, addVoiceSample, getVoiceSamples,
} from "../src/db.js";

const fresh = () => openDb(":memory:");

test("addPerson + resolvePerson by id and exact name (case-insensitive)", () => {
  const db = fresh();
  const p = addPerson(db, { name: "Ada Lovelace", company: "AE" });
  assert.equal(resolvePerson(db, p.id).id, p.id);
  assert.equal(resolvePerson(db, "ada lovelace").id, p.id);
});

test("resolvePerson: helpful errors on missing and ambiguous names", () => {
  const db = fresh();
  addPerson(db, { name: "Sam Chen", company: "A" });
  addPerson(db, { name: "Sam Chen", company: "B" });
  assert.throws(() => resolvePerson(db, "Nobody Here"), /No person named/);
  assert.throws(() => resolvePerson(db, "Sam Chen"), /Multiple people/);
});

test("upsertPersonByUrl inserts once and updates on re-import", () => {
  const db = fresh();
  const a = upsertPersonByUrl(db, { name: "Ada", linkedin_url: "https://l/in/ada", company: "Old" });
  assert.equal(a.inserted, true);
  const b = upsertPersonByUrl(db, { name: "Ada", linkedin_url: "https://l/in/ada", company: "New" });
  assert.equal(b.inserted, false);
  assert.equal(resolvePerson(db, a.id).company, "New");
});

test("facts attach to a person and cascade on delete", () => {
  const db = fresh();
  const p = addPerson(db, { name: "Grace" });
  addFacts(db, p.id, [{ fact: "Spoke at PyCon 2025", kind: "achievement", source_url: "https://x" }]);
  assert.equal(getDossier(db, p.id).facts.length, 1);
  db.prepare("DELETE FROM people WHERE id = ?").run(p.id);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM facts").get().c, 0);
});

test("getDossier bundles person, facts, interactions, open followups, my profile", () => {
  const db = fresh();
  setMyProfile(db, "school", "CUNY");
  const p = addPerson(db, { name: "Grace" });
  addFacts(db, p.id, [{ fact: "Alum of CUNY", kind: "shared" }]);
  logInteraction(db, { personId: p.id, direction: "out", status: "sent", content: "hey", angle: "shared-school" });
  scheduleFollowup(db, p.id, "2026-07-09", "check in");
  const d = getDossier(db, "Grace");
  assert.equal(d.person.name, "Grace");
  assert.equal(d.facts.length, 1);
  assert.equal(d.interactions.length, 1);
  assert.equal(d.followups.length, 1);
  assert.equal(d.my_profile.school, "CUNY");
});

test("searchPeople: query, company, never_contacted, dormant_days", () => {
  const db = fresh();
  const a = addPerson(db, { name: "Ada Lovelace", company: "Stripe", title: "SWE" });
  const b = addPerson(db, { name: "Bob Fresh", company: "Vercel" });
  logInteraction(db, {
    personId: a.id, direction: "out", status: "sent", content: "hi",
    happened_at: "2026-01-01 00:00:00",
  });
  assert.equal(searchPeople(db, { query: "lovelace" })[0].id, a.id);
  assert.equal(searchPeople(db, { company: "vercel" })[0].id, b.id);
  assert.equal(searchPeople(db, { never_contacted: true })[0].id, b.id);
  const dormant = searchPeople(db, { dormant_days: 30 });
  assert.equal(dormant.length, 1);
  assert.equal(dormant[0].id, a.id);
});

test("my_profile upserts", () => {
  const db = fresh();
  setMyProfile(db, "school", "CUNY");
  setMyProfile(db, "school", "CCNY");
  assert.deepEqual(getMyProfile(db), { school: "CCNY" });
});

test("outcomes update interactions; unknown id reports false", () => {
  const db = fresh();
  const p = addPerson(db, { name: "Grace" });
  const id = logInteraction(db, { personId: p.id, direction: "out", status: "sent", content: "hi" });
  assert.equal(recordOutcome(db, id, "replied"), true);
  assert.equal(recordOutcome(db, 999, "replied"), false);
});

test("followups: due filter and joined names", () => {
  const db = fresh();
  const p = addPerson(db, { name: "Grace" });
  scheduleFollowup(db, p.id, "2026-07-01", "soon");
  scheduleFollowup(db, p.id, "2026-12-25", "later");
  const due = getFollowups(db, { dueBy: "2026-07-02" });
  assert.equal(due.length, 1);
  assert.equal(due[0].name, "Grace");
  assert.equal(due[0].reason, "soon");
});

test("voice samples: add, list newest-first, and appear in dossiers", () => {
  const db = fresh();
  addVoiceSample(db, "yo did u see the new grad postings at stripe lol", "text to friend");
  addVoiceSample(db, "hey! quick q about ur talk", null);
  const samples = getVoiceSamples(db);
  assert.equal(samples.length, 2);
  assert.equal(samples[0].text, "hey! quick q about ur talk");
  const p = addPerson(db, { name: "Grace" });
  assert.equal(getDossier(db, p.id).voice_samples.length, 2);
});

test("stats: reply rate and per-angle breakdown", () => {
  const db = fresh();
  const p = addPerson(db, { name: "Grace" });
  const i1 = logInteraction(db, { personId: p.id, direction: "out", status: "sent", content: "a", angle: "shared-school" });
  logInteraction(db, { personId: p.id, direction: "out", status: "sent", content: "b", angle: "shared-school" });
  logInteraction(db, { personId: p.id, direction: "out", status: "draft", content: "c", angle: "post" });
  recordOutcome(db, i1, "replied");
  const s = stats(db);
  assert.equal(s.sent, 2);
  assert.equal(s.replies, 1);
  assert.equal(s.replyRate, 0.5);
  const angle = s.byAngle.find((x) => x.angle === "shared-school");
  assert.deepEqual({ sent: angle.sent, replies: angle.replies }, { sent: 2, replies: 1 });
});
