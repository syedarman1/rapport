import { test } from "node:test";
import assert from "node:assert/strict";
import { lintDraft, BANNED_PHRASES } from "../src/linter.js";

test("a thoughtful, specific message passes with zero violations", () => {
  const r = lintDraft(
    "hey Maya, your PyCon talk on flaky test quarantine changed how I set up CI at my campus job. did the quarantine list ever get gamed by teams? I'm a CS junior building similar tooling and hit exactly that."
  );
  assert.equal(r.pass, true);
  assert.deepEqual(r.violations, []);
});

test("AI-tell vocabulary is an error (passionate/delve/leverage/utilize/furthermore)", () => {
  for (const bad of [
    "I'm passionate about distributed systems.",
    "Let me delve into your post.",
    "I want to leverage my coursework.",
    "We could utilize this approach.",
    "Furthermore, your architecture is neat.",
  ]) {
    const r = lintDraft(bad);
    assert.equal(r.pass, false, `should fail: ${bad}`);
  }
});

test("stiff-formality markers are warnings (em-dash, semicolon, Dear, Best regards)", () => {
  const r = lintDraft("Dear Maya — your talk was useful; thanks. Best regards, Sam");
  assert.equal(r.violations.filter(v => v.level === "warn").length >= 3, true);
  assert.ok(r.violations.some(v => v.rule === "em-dash"));
  assert.ok(r.violations.some(v => v.rule === "semicolon"));
  assert.ok(r.violations.some(v => v.rule === "stiff-formality"));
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
