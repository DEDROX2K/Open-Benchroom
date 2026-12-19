import { resolveCue, toEmphasis, createBus, renderCue } from './chunk-KQ75HDSY.js';
export { attach, attrs, bind, getTheme, getVolume, isEnabled, listThemes, play, registerTheme, setEnabled, setTheme, setVolume, start, stopAll, unlock } from './chunk-KQ75HDSY.js';
export { glass } from './chunk-KALRGVMO.js';
import { cueTail, activeSpace, cueLength } from './chunk-6DPI7X7L.js';
export { cueLength, defineCue, defineTheme, isCue, isTheme } from './chunk-6DPI7X7L.js';
import './chunk-3XSYB6ID.js';
import './chunk-BTYJRZQM.js';
import './chunk-C374666D.js';
import './chunk-IEXQWTRC.js';
export { defineEffect } from './chunk-47Q2M7PZ.js';
import './chunk-URQFJV5P.js';
export { buildChain, defineLayer } from './chunk-PPDV3LDS.js';

// src/core/offline.ts
async function renderToBuffer(cue, options = {}) {
  const resolved = resolveCue(cue, options.theme);
  if (!resolved) throw new Error(`ruido: unknown cue "${String(cue)}"`);
  const Offline = globalThis.OfflineAudioContext;
  if (!Offline) throw new Error("ruido: OfflineAudioContext is not available here");
  const sampleRate = options.sampleRate ?? 48e3;
  const stretch = Math.max(0.1, options.stretch ?? 1) * (1 + (resolved.cue.vary?.time ?? 0));
  const emphasis = toEmphasis(options.emphasis);
  const tail = options.tail === false ? 0 : cueTail(resolved.cue, emphasis, activeSpace(resolved.cue, resolved.theme));
  const delay = Math.max(0, options.delay ?? 0);
  const seconds = delay + cueLength(resolved.cue, emphasis, stretch) + tail + 0.05;
  const context = new Offline(2, Math.max(1, Math.ceil(seconds * sampleRate)), sampleRate);
  const bus = createBus(context);
  renderCue(context, bus, resolved.cue, resolved.theme, options, false, delay);
  return context.startRendering();
}

// src/index.ts
var cues = [
  "tap",
  "type",
  "select",
  "toggle",
  "open",
  "close",
  "success",
  "warning",
  "error",
  "notify",
  "loading"
];

export { cues, renderToBuffer };
