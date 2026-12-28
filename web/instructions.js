// The standing instructions sent ahead of your messages in a chat (a "system prompt"), yours to rewrite in
// Settings → Instructions. Kept in this browser. Only the instructions are kept: never what you or the model say.
export const KINDS = [
  { id: 'all', name: 'Everywhere', help: 'Tone and manner. Sent with every chat message.',
    text: 'Be concrete and specific to what I wrote. Answer plainly, in short sentences, with no preamble.' },
  { id: 'tasks', name: 'Task lists', help: 'Added when a task list is open. Keep the line about TASKS: and the "- Title :: description" shape, so the reply can be dragged into your sections.',
    text: 'Answer with nothing but tasks. Write a line that says only TASKS: and then one bullet per task in the form "- Title :: description". The title is a short one-liner of 2 to 7 words. The description is one plain sentence on what it covers and why. No introduction, no closing words, no numbering, no headings, no bold. Only if I ask a question that is not asking for tasks, answer it in one or two sentences.' },
  { id: 'page', name: 'Pages', help: 'Added when a page is open.', text: '' },
  { id: 'board', name: 'Boards', help: 'Added when a board is open.', text: '' },
];
const KEY = 'benchroom.instructions';
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const builtIn = id => KINDS.find(k => k.id === id)?.text || '';

export const instruction = id => kept()[id] ?? builtIn(id);
export const isChanged = id => kept()[id] != null;
/** null puts the built-in words back. */
export function setInstruction(id, text) {
  const all = kept();
  if (text == null || text.trim() === builtIn(id)) delete all[id]; else all[id] = text.trim();
  localStorage.setItem(KEY, JSON.stringify(all));
}
/** What goes ahead of a message sent with a file of this kind open ('tasks', 'page', 'board' or nothing). */
export const instructionsFor = kind => [instruction('all'), kind ? instruction(kind) : ''].filter(s => s.trim()).join('\n\n');
