import { test } from "node:test";
import assert from "node:assert/strict";
import { parseConnectionsCsv } from "../src/csv.js";

const SAMPLE = `Notes:
"When exporting your connection data, you may be missing some fields."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Ada,Lovelace,https://www.linkedin.com/in/ada,ada@example.com,Analytical Engines,Staff Engineer,01 Jan 2026
Grace,Hopper,https://www.linkedin.com/in/grace,,"Navy, Retired","Rear Admiral, Engineering",15 Feb 2026

Alan,Turing,https://www.linkedin.com/in/alan,,,Cryptanalyst,20 Mar 2026`;

test("skips the notes preamble and parses rows", () => {
  const rows = parseConnectionsCsv(SAMPLE);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    name: "Ada Lovelace",
    linkedin_url: "https://www.linkedin.com/in/ada",
    email: "ada@example.com",
    company: "Analytical Engines",
    title: "Staff Engineer",
    connected_on: "01 Jan 2026",
  });
});

test("handles quoted fields containing commas and missing email", () => {
  const rows = parseConnectionsCsv(SAMPLE);
  assert.equal(rows[1].company, "Navy, Retired");
  assert.equal(rows[1].title, "Rear Admiral, Engineering");
  assert.equal(rows[1].email, null);
});

test("skips blank lines and tolerates missing company", () => {
  const rows = parseConnectionsCsv(SAMPLE);
  assert.equal(rows[2].name, "Alan Turing");
  assert.equal(rows[2].company, null);
});

test("throws a clear error when the header row is absent", () => {
  assert.throws(() => parseConnectionsCsv("just,some,csv\n1,2,3"), /Connections\.csv/);
});
