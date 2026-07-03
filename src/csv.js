// csv.js — parser for LinkedIn's official Connections.csv export
// (Settings → Data Privacy → "Get a copy of your data" → Connections).
// Pure: text in, rows out. Handles the notes preamble and quoted commas.
// Limitation: does not support newlines inside quoted fields.

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function parseConnectionsCsv(text) {
  const lines = String(text).split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => l.startsWith("First Name,"));
  if (headerIdx === -1) {
    throw new Error('Not a LinkedIn Connections.csv (no "First Name,…" header row found).');
  }
  const header = splitCsvLine(lines[headerIdx]).map((h) => h.trim());
  const col = Object.fromEntries(header.map((h, i) => [h, i]));
  const rows = [];
  for (const line of lines.slice(headerIdx + 1)) {
    if (!line.trim()) continue;
    const cells = splitCsvLine(line);
    const get = (name) => (cells[col[name]] ?? "").trim();
    const name = `${get("First Name")} ${get("Last Name")}`.trim();
    if (!name) continue;
    rows.push({
      name,
      linkedin_url: get("URL") || null,
      email: get("Email Address") || null,
      company: get("Company") || null,
      title: get("Position") || null,
      connected_on: get("Connected On") || null,
    });
  }
  return rows;
}
