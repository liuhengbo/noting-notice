import { readFileSync } from 'node:fs';
import { deepEqual, ok } from 'node:assert/strict';

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
const spec = [...read('01_FULL_PRODUCT_REQUIREMENTS.md').matchAll(/^\| (FR-\d{3}) \|/gm)].map(
  (match) => match[1],
);
const trace = [...read('TRACEABILITY.md').matchAll(/^\| (FR-\d{3}) \|.*\bTC-/gm)].map(
  (match) => match[1],
);
deepEqual(trace, spec, 'Each Android requirement must have its own row and acceptance test');
ok(new Set(trace).size === trace.length, 'Requirement IDs must be unique');
console.log(`${trace.length} Android requirements mapped to acceptance test IDs`);
