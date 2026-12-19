// The AI summary on Home: gathers what is due, what is coming, and where you left off (recent chats and documents),
// asks the model for a short briefing, and keeps today's result so reopening Home doesn't ask again.
import * as drive from './drive.js';
import { AiThread } from './aichat.js';
import { allDigests } from './notify.js';
import { dueItems, localDay, upcoming } from './due.js';
import { ago } from './ui.js';

const KEY = 'benchroom.briefing', AUTO = 'benchroom.briefingAuto';
export const briefingAuto = () => localStorage.getItem(AUTO) === 'on';
export const setBriefingAuto = on => localStorage.setItem(AUTO, on ? 'on' : 'off');
export const cachedBriefing = () => { try { const b = JSON.parse(sessionStorage.getItem(KEY)); return b?.day === localDay() ? b : null; } catch { return null; } };

const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** Plain-text notes for the model: tasks, then recent files, then the latest of the newest canvases and documents. */
export async function gather(files) {
  const today = localDay(), digests = allDigests(), due = dueItems(digests, today), soon = upcoming(digests, today);
  const task = i => `- ${i.name || 'Untitled'} (due ${i.date}, in “${i.wbTitle}”)`;
  const lines = [`Today is ${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`, ''];
  lines.push('OVERDUE TASKS:', ...(due.overdue.length ? due.overdue.slice(0, 12).map(task) : ['- none']), '');
  lines.push('DUE TODAY:', ...(due.today.length ? due.today.slice(0, 12).map(task) : ['- none']), '');
  lines.push('COMING UP (7 days):', ...(soon.length ? soon.slice(0, 10).map(task) : ['- none']), '');
  const recent = (files || []).filter(f => drive.kindOf(f.name)).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')).slice(0, 12);
  lines.push('RECENT FILES:', ...recent.map(f => `- ${drive.kindOf(f.name)}: ${drive.titleOf(f.name)} (${ago(f.modifiedTime)}${drive.tagsOf(f).length ? `, tags: ${drive.tagsOf(f).join(', ')}` : ''})`), '');
  for (const f of recent.filter(x => drive.kindOf(x.name) === 'canvas').slice(0, 3)) {
    try {
      const c = await drive.readFile(f.id);
      const nodes = (c.nodes || []).slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).slice(-6).filter(n => n.text);
      lines.push(`RECENT CHAT “${drive.titleOf(f.name)}” (latest messages):`, ...nodes.map(n => `- ${n.type === 'prompt' ? 'Me' : (n.voiceName || 'Model')}: ${clip(n.text, 260)}`), '');
    } catch { /* skip an unreadable canvas */ }
  }
  for (const f of recent.filter(x => drive.kindOf(x.name) === 'page' && x.name !== 'Memory.md').slice(0, 2)) {
    try { lines.push(`RECENT DOCUMENT “${drive.titleOf(f.name)}” (start):`, clip(await drive.readText(f.id), 500), ''); } catch { /* skip */ }
  }
  return lines.join('\n');
}

export const PROMPT = `You are my chief of staff. From the notes below, write a short briefing for me in Markdown, under 220 words, using the real names from the notes. Do not wrap the answer in a code block.
Sections, in this order, skipping any with nothing to say:
**Needs attention** (overdue and due-today tasks, most urgent first)
**Coming up** (the next few days)
**Where you left off** (one line each for the recent chats and documents: what it was about and the next obvious step)
**Suggested next step** (one concrete thing to do first)
No greeting and no filler.`;

/** Make the briefing. Resolves with { day, at, text } and remembers it for today. */
/** Small models often wrap the whole answer in a ```markdown fence, which would show as raw code. Take the fence off. */
export const unfence = t => String(t || '').replace(/^\s*```[a-z]*\r?\n([\s\S]*?)\r?\n?```\s*$/i, '$1').replace(/^\s*```[a-z]*\r?\n/i, '').trim();

export async function makeBriefing(host, files, { signal, onUpdate } = {}) {
  const notes = await gather(files);
  const text = unfence(await new AiThread(host, 'Briefing').ask(`${PROMPT}\n\n--- NOTES ---\n${notes}`, { signal, onUpdate: onUpdate && (t => onUpdate(unfence(t))) }));
  const b = { day: localDay(), at: Date.now(), text };
  sessionStorage.setItem(KEY, JSON.stringify(b));
  return b;
}
