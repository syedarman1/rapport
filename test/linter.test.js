import { test } from "node:test";
import assert from "node:assert/strict";
import { lintDraft, BANNED_PHRASES } from "../src/linter.js";

test("a thoughtful, specific message passes", () => {
  const r = lintDraft(
    "Hey Maya — your PyCon talk on flaky test quarantine changed how I structure my CI at my campus job. Curious whether the quarantine list ever got gamed by teams? I'm a CS junior building similar tooling."
  );
  assert.equal(r.pass, true);
  assert.deepEqual(r.violations.filter(v => v.level === "error"), []);
});

test("every banned phrase is an error, case-insensitively", () => {
  for (const phrase of BANNED_PHRASES) {
    const r = lintDraft(`Hello! ${phrase.toUpperCase()} and more text.`);
    assert.equal(r.pass, false, `should fail: ${phrase}`);
    assert.ok(r.violations.some(v => v.rule === "banned-phrase" && v.match === phrase));
  }
});

test("two or more exclamation marks is an error", () => {
  const r = lintDraft("So cool! Really cool! Absolutely.");
  assert.equal(r.pass, false);
  assert.ok(r.violations.some(v => v.rule === "exclamations"));
});

test("more than two emoji is an error", () => {
  const r = lintDraft("Great 🚀 stuff 🔥 here 🎉 wow");
  assert.equal(r.pass, false);
  assert.ok(r.violations.some(v => v.rule === "emoji"));
});

test("over-500-chars is a warning, not a failure", () => {
  const r = lintDraft("a".repeat(501));
  assert.equal(r.pass, true);
  assert.ok(r.violations.some(v => v.rule === "length" && v.level === "warn"));
});

test("generic 'Hi name, I wanted to' opener is a warning", () => {
  const r = lintDraft("Hi Sarah, I wanted to ask about your team.");
  assert.equal(r.pass, true);
  assert.ok(r.violations.some(v => v.rule === "generic-opener"));
});
