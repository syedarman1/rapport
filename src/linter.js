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
  // AI-tell vocabulary — words normal people don't type in a DM
  "passionate about",
  "furthermore",
  "moreover",
  "delve",
  "utilize",
  "leverage",
  "i would be honored",
  "align with your",
  "excited about the opportunity",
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

  // Stiff-formality tells — real people don't DM like a cover letter.
  if (str.includes("—")) {
    violations.push({
      level: "warn",
      rule: "em-dash",
      match: "—",
      hint: "Em-dashes read as AI/edited prose in a DM — use a comma or a period.",
    });
  }
  if (str.includes(";")) {
    violations.push({
      level: "warn",
      rule: "semicolon",
      match: ";",
      hint: "Nobody uses semicolons in messages — split the sentence.",
    });
  }
  const stiff = [];
  if (/^dear\s/i.test(str.trim())) stiff.push("Dear …");
  for (const closer of ["best regards", "warm regards", "kind regards", "sincerely"]) {
    if (lower.includes(closer)) stiff.push(closer);
  }
  for (const match of stiff) {
    violations.push({
      level: "warn",
      rule: "stiff-formality",
      match,
      hint: "Cover-letter formality — a first-name hey/thanks reads far more human.",
    });
  }

  return { pass: !violations.some((v) => v.level === "error"), violations };
}
