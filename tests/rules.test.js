import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boardOf, cardOf, initialsOf, waitingText } from '../src/rules.js';
import { TEXTS } from '../src/texts.js';

const ANA = { id: 'ana', name: 'Ana Ruiz' };
const BEN = { id: 'ben', name: 'Ben Costa' };
const CAI = { id: 'cai', name: 'Cai Moreno' };
const ME = { id: 'me', name: 'Sam Vidal' };
const MONTH_HOURS = 31 * 24;
const NOW = new Date('2026-03-31T12:00:00Z');
const OPTIONS = { now: NOW, texts: TEXTS.es };

/** A comment written the given hours before NOW. */
function comment(by, hoursAgo, ...mentions) {
  return { by, mentions, on: timeAt(hoursAgo) };
}

function read(values) {
  const { since, state, waitsForUser } = cardOf(task(values), ME.id, OPTIONS);

  return { since, state, waitsForUser };
}

/** A task of the user: created 100 hours ago, moved to its column 60 hours ago and changed 10 hours ago. */
function task(values = {}) {
  return {
    blockedBy: [],
    category: 'todo',
    comments: [],
    createdOn: timeAt(100),
    hasCommits: false,
    isEpic: false,
    key: 'SHOP-1',
    priority: { id: '3', name: 'Medium' },
    rank: 0,
    reporter: ME,
    statusChangedOn: timeAt(60),
    statusName: 'To Do',
    title: 'x',
    updatedOn: timeAt(10),
    url: 'x',
    ...values,
  };
}

function timeAt(hoursAgo) {
  return new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
}

test('somebody else commented last: waits for the user since that comment', () => {
  assert.deepEqual(read({ comments: [comment(ME, 50), comment(ANA, 30)] }), {
    since: timeAt(30), state: 'Ana Ruiz ha comentado', waitsForUser: true,
  });
});

test('the last comment is the newest one, in whatever order they come', () => {
  assert.equal(read({ comments: [comment(ANA, 30), comment(ME, 50)] }).state, 'Ana Ruiz ha comentado');
});

test('the user commented last and mentioned people: waits for them', () => {
  assert.deepEqual(read({ comments: [comment(ANA, 50), comment(ME, 20, ANA, BEN)] }), {
    since: timeAt(20), state: 'Esperando a Ana Ruiz y Ben Costa', waitsForUser: false,
  });
});

test('somebody mentioned twice is named once', () => {
  assert.equal(read({ comments: [comment(ME, 20, ANA, ANA)] }).state, 'Esperando a Ana Ruiz');
});

test('a mention of the user alone is not a wait', () => {
  assert.deepEqual(read({ comments: [comment(ME, 20, ME)] }), { since: timeAt(10), state: '', waitsForUser: false });
});

test('the user commented last in a task of somebody else: waits for the reporter', () => {
  assert.deepEqual(read({ comments: [comment(ME, 20)], reporter: ANA }), {
    since: timeAt(20), state: 'Esperando a Ana Ruiz', waitsForUser: false,
  });
});

test('nobody commented in a task of somebody else: waits for the user since it was created', () => {
  assert.deepEqual(read({ reporter: ANA }), { since: timeAt(100), state: 'Sin respuesta', waitsForUser: true });
});

test('an epic of somebody else without comments is not a request', () => {
  assert.deepEqual(read({ isEpic: true, reporter: ANA }), { since: timeAt(10), state: '', waitsForUser: false });
});

test('an epic with a comment of somebody else waits for the user', () => {
  assert.equal(read({ comments: [comment(ANA, 30)], isEpic: true, reporter: ANA }).waitsForUser, true);
});

test('a task without reporter: nobody waits, and the card has no name', () => {
  const { chips, own, state } = cardOf(task({ reporter: null }), ME.id, OPTIONS);

  assert.deepEqual({ chips, own, state }, { chips: [], own: false, state: '' });
  assert.deepEqual(read({ comments: [comment(ME, 20)], reporter: null }), { since: timeAt(10), state: '', waitsForUser: false });
});

test('blocked: says by what, when nobody waits', () => {
  assert.deepEqual(read({ blockedBy: ['OPS-1', 'OPS-2'] }), {
    since: timeAt(10), state: 'Bloqueada por OPS-1 y OPS-2', waitsForUser: false,
  });
  assert.equal(read({ blockedBy: ['OPS-1'], comments: [comment(ANA, 30)] }).state, 'Ana Ruiz ha comentado');
});

test('done: nobody waits, and the time is the one when it was done', () => {
  const done = task({
    blockedBy: ['OPS-1'], category: 'done', comments: [comment(ANA, 30)], reporter: ANA, statusChangedOn: timeAt(150),
  });
  const { age, since, state, waitsForUser } = cardOf(done, ME.id, OPTIONS);

  assert.deepEqual({ age, since, state, waitsForUser }, { age: 'recent', since: timeAt(150), state: '', waitsForUser: false });
});

test('in review is told apart by the name of the status', () => {
  const columnOf = (category, statusName) => cardOf(task({ category, statusName }), ME.id, OPTIONS).column;

  assert.deepEqual(
    ['In Review', 'Code review', 'En revisión', 'REVISIÓN', 'In Progress'].map((name) => columnOf('doing', name)),
    ['review', 'review', 'review', 'review', 'doing'],
  );
  assert.equal(columnOf('todo', 'Waiting for review'), 'todo');
  assert.equal(columnOf('done', 'Reviewed'), 'done');
});

test('without anybody waiting, the time is the last change in To do and the change of column in the others', () => {
  assert.equal(read({ category: 'todo' }).since, timeAt(10));
  assert.equal(read({ category: 'doing' }).since, timeAt(60));
});

test('the commits are only shown in To do', () => {
  const shown = (category) => cardOf(task({ category, hasCommits: true }), ME.id, OPTIONS).showsCommits;

  assert.deepEqual(['todo', 'doing', 'done'].map(shown), [true, false, false]);
  assert.equal(cardOf(task(), ME.id, OPTIONS).showsCommits, false);
});

test('folded after 30 days without changes, only in To do and only if nobody waits', () => {
  const old = { createdOn: timeAt(MONTH_HOURS), statusChangedOn: timeAt(MONTH_HOURS), updatedOn: timeAt(MONTH_HOURS) };
  const asleep = (values) => cardOf(task({ ...old, ...values }), ME.id, OPTIONS).asleep;

  assert.equal(asleep({}), true);
  assert.equal(asleep({ blockedBy: ['OPS-1'] }), true);
  assert.equal(asleep({ updatedOn: timeAt(29 * 24) }), false);
  assert.equal(asleep({ reporter: ANA }), false);
  assert.equal(asleep({ comments: [comment(ME, MONTH_HOURS, ANA)] }), false);
  assert.equal(asleep({ category: 'doing' }), false);
});

test('chips: the reporter, who commented and who was only mentioned', () => {
  const comments = [comment(BEN, 50, CAI), comment(ME, 40, ANA), comment(BEN, 30)];
  const { chips, own } = cardOf(task({ comments, reporter: ANA }), ME.id, OPTIONS);

  assert.equal(own, false);
  assert.deepEqual(chips, [
    { initials: 'AR', name: 'Ana Ruiz', status: 'none' },
    { initials: 'BC', name: 'Ben Costa', status: 'commented' },
    { initials: 'SV', name: 'Sam Vidal', status: 'commented' },
    { initials: 'CM', name: 'Cai Moreno', status: 'none' },
  ]);
});

test('chips: an own task without comments shows the user, empty', () => {
  const { chips, own } = cardOf(task(), ME.id, OPTIONS);

  assert.equal(own, true);
  assert.deepEqual(chips, [{ initials: 'SV', name: 'Sam Vidal', status: 'none' }]);
});

test('recent below 1 day, aging from 1 day and overdue from 7', () => {
  const ages = [23, 24, 167, 168].map((hours) => cardOf(task({ updatedOn: timeAt(hours) }), ME.id, OPTIONS).age);

  assert.deepEqual(ages, ['recent', 'aging', 'aging', 'overdue']);
});

test('board: by priority and then by time; the button reverses only the time', () => {
  const tasks = [
    task({ key: 'A', rank: 2, updatedOn: timeAt(5) }),
    task({ key: 'B', rank: 0, updatedOn: timeAt(90) }),
    task({ key: 'C', rank: 2, updatedOn: timeAt(1) }),
    task({ key: 'D', rank: 1, updatedOn: timeAt(2) }),
    task({ key: 'E', rank: 2, updatedOn: timeAt(MONTH_HOURS) }),
  ];
  const keysOf = (cards) => cards.map((card) => card.task.key).join('');
  const [newest] = boardOf(tasks, ME.id, OPTIONS);
  const [oldest] = boardOf(tasks, ME.id, { ...OPTIONS, longestFirst: true });

  assert.equal(keysOf(newest.cards), 'BDCA');
  assert.equal(keysOf(oldest.cards), 'BDAC');
  assert.equal(keysOf(newest.asleep), 'E');
  assert.equal(newest.count, 5);
  assert.equal(newest.name, 'Por hacer');
});

test('board: four columns, and Done always goes by date', () => {
  const tasks = [
    task({ category: 'done', key: 'A', rank: 0, statusChangedOn: timeAt(50) }),
    task({ category: 'done', key: 'B', rank: 3, statusChangedOn: timeAt(20) }),
  ];

  for (const longestFirst of [false, true]) {
    const board = boardOf(tasks, ME.id, { ...OPTIONS, longestFirst });

    assert.deepEqual(board.map((column) => [column.id, column.count]), [['todo', 0], ['doing', 0], ['review', 0], ['done', 2]]);
    assert.deepEqual(board[3].cards.map((card) => card.task.key), ['B', 'A']);
  }
});

test('search: by key, title and people, without accents or capitals, and every word has to be there', () => {
  const tasks = [
    task({ key: 'SHOP-12', title: 'Renovar la página' }),
    task({ comments: [comment(ANA, 30, CAI)], key: 'OPS-12', title: 'Copias' }),
    task({ key: 'OPS-7', title: 'Old', updatedOn: timeAt(MONTH_HOURS) }),
  ];
  const found = (search) => {
    const [{ asleep, cards, count }] = boardOf(tasks, ME.id, { ...OPTIONS, search });
    const keys = [...cards, ...asleep].map((card) => card.task.key).sort();

    assert.equal(count, keys.length);

    return keys.join(' ');
  };

  assert.equal(found(''), 'OPS-12 OPS-7 SHOP-12');
  assert.equal(found('  '), 'OPS-12 OPS-7 SHOP-12');
  assert.equal(found('12'), 'OPS-12 SHOP-12');
  assert.equal(found('PAGINA'), 'SHOP-12');
  assert.equal(found('ruíz'), 'OPS-12');
  assert.equal(found('cai'), 'OPS-12');
  assert.equal(found('ops old'), 'OPS-7');
  assert.equal(found('ops nothing'), '');
});

test('waiting time', () => {
  const hours = [0, 59 / 60, 1, 23.9, 24, 29 * 24, 30 * 24, 61 * 24, 360 * 24, 370 * 24, 400 * 24];
  const texts = hours.map((count) => waitingText(timeAt(count), NOW));

  assert.deepEqual(texts, [
    '0 min', '59 min', '1 h', '23 h', '1 d', '29 d', '1 m', '2 m 1 d', '1 y', '1 y 10 d', '1 y 1 m 10 d',
  ]);
});

test('initials: first and last word', () => {
  assert.deepEqual(['Ana', 'Ana Ruiz', 'Iñaki de la Élite', ' '].map(initialsOf), ['A', 'AR', 'IÉ', '?']);
});
