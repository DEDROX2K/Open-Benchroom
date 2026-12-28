import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createToolbox, toolDefs } from '../web/ai-tools.js';
import { pick } from '../server/core/pick.js';
import { intent, timesIn } from '../web/ai-intent.js';
import { ADD_TOOLS, proposal } from '../web/ai-actions.js';
import { dateIn } from '../web/ai-dates.js';
import { planDay } from '../web/ai-day.js';
import { Gateway } from '../server/core/gateway.js';

const now = () => new Date('2026-12-28T10:00:00');
const tasks = { groups: [{ name: 'Now', items: [{ name: 'Send invoice', date: '2026-12-20' }, { name: 'Call Dana', date: '2026-12-28' }, { name: 'Old thing', date: '2026-12-01', status: 'st_done' }] }] };
const box = () => createToolbox({
  listFiles: async () => [{ id: 'drive-long-id-1', name: 'Pricing notes.md', modifiedTime: '2026-12-27' }, { id: 'w', name: 'Launch.workbench', modifiedTime: '2026-12-26' }, { id: 'x', name: 'secret.json', modifiedTime: '2026-12-28' }],
  readText: async () => 'Charge nine dollars a month.', readJson: async () => tasks,
  events: async () => [{ id: 'e', title: 'Demo day', start: '2026-12-29T10:00', end: '2026-12-29T11:00', repeat: 'none' }],
}, now);
const run = async (b, name, args) => JSON.parse(await b.run(name, JSON.stringify(args)));

test('search gives short ids that read_file understands, and only the user’s documents', async () => {
  const b = box(), found = await run(b, 'search_files', { query: 'pricing' });
  assert.deepEqual(found.files.map(f => [f.id, f.title]), [['f1', 'Pricing notes']]);
  assert.match((await run(b, 'read_file', { id: 'f1' })).text, /nine dollars/);
  assert.equal((await run(b, 'search_files', {})).files.length, 2);
});

test('tasks and events are filtered by day', async () => {
  const b = box();
  assert.deepEqual((await run(b, 'list_tasks', { when: 'overdue' })).tasks.map(t => t.task), ['Send invoice']);
  assert.deepEqual((await run(b, 'list_tasks', { when: 'today' })).tasks.map(t => t.task), ['Call Dana']);
  assert.equal((await run(b, 'list_events', { from: '2026-12-29' })).events[0].title, 'Demo day');
});

test('a garbled call answers with an error instead of failing', async () => {
  assert.ok((await run(box(), 'delete_file', {})).error);
  assert.ok(JSON.parse(await box().run('list_tasks', '{oops')).error);
  assert.ok(!toolDefs(now()).some(t => /delete|write|create|add/.test(t.function.name)));
});

test('plain rules decide what a message asks for', () => {
  assert.equal(intent('What is overdue?', now()).args.when, 'overdue');
  assert.equal(intent('What did I write about pricing?', now()).args.query, 'pricing');
  assert.deepEqual(intent('Am I free on Friday?', now()).args, { from: '2027-01-01', to: '2027-01-01' });
  assert.equal(intent('Add a task to call the bank', now()).add, 'add_task');
  assert.equal(intent('Block 3 to 4pm tomorrow for the review', now()).add, 'add_event');
  assert.equal(intent('Add a card to the onboarding board: sample first', now()).add, 'add_card');
  for (const q of ['hello', 'What is 17 times 4?', 'How do I add a task?', 'Rewrite this to be shorter', 'Make this sentence friendlier', 'Give me ten ideas for a podcast name']) assert.equal(intent(q, now()), null, q);
});

test('a proposal takes days and times from the message, and survives a model that words nothing', () => {
  assert.deepEqual(timesIn('3 to 4pm'), { start: '15:00', end: '16:00' });
  assert.deepEqual(proposal('add_event', '', 'Schedule a dentist visit on Friday at 10', now()), { kind: 'event', title: 'Dentist visit', date: '2027-01-01', start: '10:00', end: '11:00' });
  assert.equal(proposal('add_card', null, 'Add a card to the board: show a sample first', now()).text, 'Show a sample first');
  assert.deepEqual(proposal('add_task', '{"name":"x"}', 'Put "send invoice" and "book flights" on my plan', now()).names, ['Send invoice', 'Book flights']);
});

test('wording the model made up is replaced by the user’s own', () => {
  assert.equal(proposal('add_event', '{"title":"Assess and review"}', 'Block 3 to 4pm tomorrow for the design review', now()).title, 'Design review');
  assert.equal(proposal('add_task', '{"name":"call Dana"}', 'add that as a task', now()).names[0], 'Call Dana');
});

test('search by meaning finds a note that shares no words, and a casual question only takes a close one', async () => {
  const notes = { a: 'Charge nine dollars a month.', b: 'Book flights to Lisbon.' };
  const b = createToolbox({
    listFiles: async () => [{ id: 'a', name: 'Pricing.md', modifiedTime: '1' }, { id: 'b', name: 'Trip.md', modifiedTime: '1' }],
    readText: async id => notes[id], readJson: async () => ({}), events: async () => [],
    embed: async texts => texts.map(t => (/money|charge/i.test(t) ? [1, 0] : /holiday|flights/i.test(t) ? [0, 1] : [1, 1])),
  }, now);
  const found = await run(b, 'search_files', { query: 'money', meaning: 'What about money?' });
  assert.equal(found.files[0].title, 'Pricing');
  assert.equal((await run(b, 'search_files', { meaning: 'money?', sure: true })).files.length, 1);
  assert.equal(intent('Why am I so tired?', now()).args.sure, true);
});

test('the model is made to fill the one tool it is given', async () => {
  let body;
  const gateway = new Gateway({ settings: () => ({ lmStudio: { baseUrl: 'http://x', model: 'm' } }), fetchImpl: async (_, init) => { body = JSON.parse(init.body); return { ok: true, status: 200, headers: new Map(), json: async () => ({ choices: [{ message: { tool_calls: [{ function: { name: 'add_task', arguments: '{"name":"a"}' } }] } }] }) }; } });
  assert.equal((await pick(gateway, { question: 'Add a task a', tool: ADD_TOOLS.add_task })).args, '{"name":"a"}');
  assert.equal(body.tool_choice, 'required');
  assert.equal(body.tools.length, 1);
});

test('written dates and repeats are read, and left out of the name', () => {
  for (const [said, day] of [['on January 5', '2027-01-05'], ['on the 5th of Jan', '2027-01-05'], ['in two weeks', '2027-01-11'], ['on Friday', '2027-01-01'], ['on Feb 30', null]]) assert.equal(dateIn(said, now()), day, said);
  assert.deepEqual(proposal('add_task', '', 'Add a task to pay rent on Jan 1', now()), { kind: 'task', names: ['Pay rent'], list: undefined, date: '2027-01-01', time: undefined });
  const every = proposal('add_task', '{"name":"Every"}', 'Add a task every Monday to review numbers', now());
  assert.deepEqual([every.kind, every.title, every.repeat, every.date], ['event', 'Review numbers', 'weekly', '2027-01-04']);
  assert.equal(proposal('add_task', '', 'Add a task to prepare the weekly review slides', now()).names[0], 'Prepare the weekly review slides');
});

test('a day is planned around meetings, overdue first', () => {
  const p = planDay([{ task: 'Today one', due: '2026-12-28' }, { task: 'Late one', due: '2026-12-20' }], [{ title: 'Demo', start: '2026-12-28 10:30', end: '2026-12-28 12:00' }], now());
  assert.deepEqual(p.blocks.map(b => [b.title, b.start]), [['Late one', '12:00'], ['Today one', '13:00']]);
  assert.match(p.text, /Overdue[\s\S]*Late one[\s\S]*Demo/);
  assert.equal(planDay([], [], new Date('2026-12-28T20:00')).date, '2026-12-29');
});

test('plans, questions about itself and changes are not left to the model', () => {
  assert.deepEqual(intent('Plan my day', now()), { day: 'plan' });
  assert.deepEqual(intent('How is my week looking?', now()), { day: 'week' });
  assert.deepEqual(intent('What can you do?', now()), { say: 'about' });
  assert.deepEqual(intent('Mark call the bank as done', now()), { say: 'cannot' });
  assert.equal(intent('Add five tasks for a podcast launch', now()), null);
  assert.equal(intent('Change the tone to be warmer', now()), null);
});
