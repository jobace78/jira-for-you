import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_USER_ID, demoTasks } from '../src/demo.js';
import { boardOf } from '../src/rules.js';
import { TEXTS } from '../src/texts.js';

const NOW = new Date('2026-03-31T12:00:00Z');

test('the demo shows every case of the board', () => {
  const board = boardOf(demoTasks(NOW), DEMO_USER_ID, { now: NOW, texts: TEXTS.es });
  const cards = board.flatMap((column) => [...column.cards, ...column.asleep]);
  const states = cards.map((card) => card.state).join('\n');

  assert.deepEqual(board.map((column) => [column.id, column.count]), [['todo', 11], ['doing', 5], ['review', 3], ['done', 5]]);
  assert.equal(board[0].asleep.length, 3);
  assert.deepEqual([...new Set(cards.map((card) => card.task.priority.id))].sort(), ['1', '2', '3', '4', '5']);
  assert.deepEqual([...new Set(cards.map((card) => card.age))].sort(), ['aging', 'overdue', 'recent']);
  assert.ok(cards.some((card) => card.task.isEpic));
  assert.ok(cards.some((card) => card.showsCommits && !card.asleep));
  assert.ok(cards.some((card) => card.showsCommits && card.waitsForUser));
  for (const text of ['Bloqueada por', 'Esperando a', 'Sin respuesta', 'ha comentado']) {
    assert.ok(states.includes(text), text);
  }
});

test('the keys of the demo are not repeated, and a blocker is one of its open tasks', () => {
  const tasks = demoTasks(NOW);
  const openKeys = tasks.filter((task) => task.category !== 'done').map((task) => task.key);

  assert.equal(new Set(tasks.map((task) => task.key)).size, tasks.length);
  assert.deepEqual(tasks.flatMap((task) => task.blockedBy).filter((key) => !openKeys.includes(key)), []);
});
