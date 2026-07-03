// linter.js — deterministic authenticity checks from VISION.md's "Avoid" list.
// Pure: no I/O. Errors fail the draft; warnings inform the rewrite.

export const BANNED_PHRASES = [
  "i hope you're doing well",
  "i hope you are doing well",
  "hope you're doing well",
  "hope you are doing well",
  "i came across your profile",
  "came across your profile",
  "would love to connect",
  "pick your brain",
  "touching base",
  "touch base",
  "circle back",
  "synergy",
  "i'm reaching out",
  "i am reaching out",
  "reaching out to you",
  "resonated with me",
  "your journey resonated",
  "truly inspiring",
  "huge fan of your",
  "rockstar",
  "ninja",
  "guru",
  "value-add",
  "in today's fast-paced",
];

export function lintDraft(text) {
  const violations = [];
  const str = String(text);
  const lower = str.toLowerCase();

  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) {
      violations.push({
        level: "error",
        rule: "banned-phrase",
        match: phrase,
        hint: "Canned networking language — rewrite with something only this recipient could receive.",
      });
    }
  }

  const bangs = (str.match(/!/g) || []).length;
  if (bangs >= 2) {
    violations.push({
      level: "error",
      rule: "exclamations",
      match: `${bangs}× "!"`,
      hint: "At most one exclamation mark — enthusiasm reads better understated.",
    });
  }

  const emoji = (str.match(/\p{Extended_Pictographic}/gu) || []).length;
  if (emoji > 2) {
    violations.push({
      level: "error",
      rule: "emoji",
      match: `${emoji} emoji`,
      hint: "Two emoji max in professional outreach.",
    });
  }

  if (str.length > 500) {
    violations.push({
      level: "warn",
      rule: "length",
      match: `${str.length} chars`,
      hint: "First messages land better under ~500 characters — tighten it.",
    });
  }

  if (/^hi\s+\w+[,\s]+i\s+wanted\s+to/i.test(str.trim())) {
    violations.push({
      level: "warn",
      rule: "generic-opener",
      match: "Hi <name>, I wanted to…",
      hint: "Open with something specific to them, not with your intent.",
    });
  }

  return { pass: !violations.some((v) => v.level === "error"), violations };
}
