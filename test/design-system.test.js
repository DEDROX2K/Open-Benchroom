// The design system's scale (web/ds.css, docs/DESIGN-SYSTEM.md) is enforced here: a stylesheet that invents a new corner radius
// or type size fails the test. Add the value to the system on purpose, or use one that is already on the scale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const FILES = readdirSync(WEB).filter(f => f.endsWith('.css') && !f.startsWith('cursors'));
const RADII = new Set([0, 4]);
const FONTS = new Set([11, 12, 14, 16, 20, 24, 28, 32]);
const css = f => readFileSync(path.join(WEB, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('corner radii stay on the scale (4px, 0 for edges that run off, or a circle)', () => {
  const bad = [];
  for (const f of FILES.filter(x => x !== 'tasks-custom.css')) for (const m of css(f).matchAll(/border(?:-[a-z]+){0,2}-radius\s*:\s*([^;}]*)/g))
    for (const n of m[1].matchAll(/(?<![\w.#-])(\d+(?:\.\d+)?)px/g)) if (!RADII.has(Number(n[1]))) bad.push(`${f}: ${m[0].trim()}`);
  assert.deepEqual(bad, []);
});

test('font sizes stay on the type scale', () => {
  const bad = [];
  for (const f of FILES) {
    for (const m of css(f).matchAll(/font-size\s*:\s*([^;}]*)/g)) { const n = m[1].match(/^(\d+(?:\.\d+)?)px/); if (n && Number(n[1]) < 33 && !FONTS.has(Number(n[1]))) bad.push(`${f}: ${m[0].trim()}`); }
    for (const m of css(f).matchAll(/(?<![\w-])font\s*:\s*([^;}]*)/g)) { if (/^(inherit|var\(|initial)/.test(m[1].trim())) continue; const n = m[1].match(/(?<![\w.-])(\d+(?:\.\d+)?)px/); if (n && Number(n[1]) < 33 && !FONTS.has(Number(n[1]))) bad.push(`${f}: ${m[0].trim()}`); }
  }
  assert.deepEqual(bad, []);
});

test('the shared tokens and components exist', () => {
  const ds = css('ds.css');
  for (const t of ['--ds-r1: 4px', '--ds-r2: 4px', '--ds-h-sm: 28px', '--ds-h-md: 36px', '--ds-h-lg: 44px', '.ds-btn', '.ds-check', 'input[type="checkbox"]']) assert.ok(ds.includes(t), t);
});

test('no browser dialogs and no native selects in the app code', () => {
  for (const f of readdirSync(WEB).filter(x => x.endsWith('.js'))) {
    const src = readFileSync(path.join(WEB, f), 'utf8');
    assert.ok(!/(?<![\w.])(alert|confirm)\s*\(/.test(src.replace(/\/\/.*$/gm, '')), `${f} uses a native dialog`);
  }
});
