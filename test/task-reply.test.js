import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTasks, answerOf, hasTaskMark, taskLines } from '../web/task-reply.js';

test('a task reply is read into names and notes', () => {
  const reply = 'TASKS:\n- Book the venue :: Before prices rise.\n2. **Send invites**';
  assert.ok(hasTaskMark(reply));
  assert.deepEqual(parseTasks(reply), [{ name: 'Book the venue', notes: 'Before prices rise.' }, { name: 'Send invites', notes: '' }]);
  assert.equal(answerOf(reply), '');
  assert.equal(answerOf('Two weeks.\nTASKS:\n- A'), 'Two weeks.');
  assert.equal(taskLines(parseTasks(reply)), '- Book the venue\n- Send invites');
});
