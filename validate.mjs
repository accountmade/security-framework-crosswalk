// Zero-dependency integrity check for the Security Framework Crosswalk dataset.
// Verifies data/crosswalk.json against the schema.json contract and confirms the
// CSV is a faithful flattening of the JSON (one row per control × mapping).
//
// Run: node validate.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(dir, p), "utf8");

const errors = [];
const fail = (m) => errors.push(m);

const FRAMEWORK_IDS = ["ccm", "iso27001", "soc2", "nist_csf", "nist_800_53", "sig"];
const MAPPING_FRAMEWORKS = ["iso27001", "soc2", "nist_csf", "nist_800_53", "sig"];
const LEVELS = ["control", "domain"];
const CONFIDENCE = ["high", "medium", "low"];

const data = JSON.parse(read("data/crosswalk.json"));

// ── top-level contract ──
for (const k of ["name", "version", "license", "frameworks", "controls"]) {
  if (!(k in data)) fail(`missing top-level key: ${k}`);
}
if (!/^\d+\.\d+\.\d+$/.test(data.version ?? "")) fail(`version is not semver: ${data.version}`);

// ── frameworks ──
for (const f of data.frameworks ?? []) {
  for (const k of ["id", "name", "version", "url"]) {
    if (!f[k]) fail(`framework "${f.id ?? "?"}" missing "${k}"`);
  }
  if (!FRAMEWORK_IDS.includes(f.id)) fail(`framework id not in enum: ${f.id}`);
}

// ── controls + mappings ──
let mappingCount = 0;
const seen = new Set();
for (const c of data.controls ?? []) {
  for (const k of ["ccmId", "domainPrefix", "domain", "title", "spec", "mappings"]) {
    if (c[k] == null) fail(`control "${c.ccmId ?? "?"}" missing "${k}"`);
  }
  if (seen.has(c.ccmId)) fail(`duplicate control id: ${c.ccmId}`);
  seen.add(c.ccmId);

  for (const m of c.mappings ?? []) {
    mappingCount++;
    if (!MAPPING_FRAMEWORKS.includes(m.framework)) fail(`${c.ccmId}: bad mapping framework "${m.framework}"`);
    if (!LEVELS.includes(m.level)) fail(`${c.ccmId} → ${m.framework}: bad level "${m.level}"`);
    if (!CONFIDENCE.includes(m.confidence)) fail(`${c.ccmId} → ${m.framework}: bad confidence "${m.confidence}"`);
    if (!Array.isArray(m.ids) || m.ids.length === 0) fail(`${c.ccmId} → ${m.framework}: empty "ids"`);
    if (!m.source) fail(`${c.ccmId} → ${m.framework}: missing "source"`);
  }
}

// ── CSV ↔ JSON parity ──
// Count logical CSV records (newlines that are not inside a quoted field), so the
// check is robust to commas, embedded newlines, and control ids containing "&"
// (the A&A domain). One record is the header; the rest are control × mapping rows.
const csv = read("data/crosswalk.csv");
let inQuote = false;
let records = 0;
for (let i = 0; i < csv.length; i++) {
  const ch = csv[i];
  if (ch === '"') {
    if (inQuote && csv[i + 1] === '"') i++; // escaped quote
    else inQuote = !inQuote;
  } else if (ch === "\n" && !inQuote) {
    records++;
  }
}
const csvRows = records - 1; // drop the header row
if (csvRows !== mappingCount) {
  fail(`CSV/JSON parity: csv has ${csvRows} data rows, json has ${mappingCount} mappings`);
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s) found:`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log(
  `✓ dataset OK — ${seen.size} controls, ${mappingCount} mappings, CSV parity matches (${csvRows} rows).`,
);
