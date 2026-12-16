import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RejectedTokenError, UnavailableError, cloudIdOf, createClient } from '../src/jira.js';

const ANA = { accountId: 'ana', accountType: 'atlassian', displayName: 'Ana Ruiz' };
const BOT = { accountId: 'bot', accountType: 'app', displayName: 'Automation' };
const CLOUD_ID = '11111111-2222-4333-8444-555555555555';
const API = `https://api.atlassian.com/ex/jira/${CLOUD_ID}/rest/api/3`;
const COMMITS = 'assignee = currentUser() AND statusCategory = 2 '
  + 'AND (development[commits].all > 0 OR development[pullrequests].all > 0)';
const DONE = 'assignee = currentUser() AND statusCategory = 3 AND statusCategoryChangedDate >= -7d '
  + 'ORDER BY statusCategoryChangedDate DESC';
const HIGH = { id: '2', name: 'High' };
const LOW = { id: '4', name: 'Low' };
const ME = { accountId: 'me', accountType: 'atlassian', displayName: 'Sam Vidal' };
const MEDIUM = { id: '3', name: 'Medium' };
const OPEN = 'assignee = currentUser() AND statusCategory in (2, 4) ORDER BY priority DESC';
const TODO = { name: 'To Do', statusCategory: { key: 'new' } };

/** A comment as Jira gives it: a document with the text in nodes. */
function comment(id, author, created, ...content) {
  return { author, body: { content: [{ content, type: 'paragraph' }], type: 'doc', version: 1 }, created, id };
}

/** An issue as the search gives it. */
function issue(id, fields = {}) {
  return {
    fields: {
      comment: { comments: [], total: 0 },
      created: '2026-03-01T09:00:00.000+0100',
      issuelinks: [],
      issuetype: { hierarchyLevel: 0 },
      priority: MEDIUM,
      reporter: ME,
      status: TODO,
      statuscategorychangedate: '2026-03-02T09:00:00.000+0100',
      summary: `Title ${id}`,
      updated: '2026-03-03T09:00:00.000+0100',
      ...fields,
    },
    id: String(id),
    key: `SHOP-${id}`,
  };
}

/**
 * A fake Jira. searches maps each JQL to its pages, and only the fields asked for come back. Any answer can also be a number
 * to answer with that status, a text that is not JSON, or an error to fail with.
 */
function jira({ routes = {}, searches = {} } = {}) {
  const all = { '/myself': ME, '/serverInfo': { baseUrl: 'https://acme.atlassian.net' }, ...routes };
  const calls = [];
  const pagesByJql = { [COMMITS]: [[]], [DONE]: [[]], [OPEN]: [[]], ...searches };
  const answerTo = (path, parameters) => {
    const pages = pagesByJql[parameters.get('jql')];
    const index = Number(parameters.get('nextPageToken') ?? 0);

    if (path !== '/search/jql') {
      return all[path] ?? 404;
    }
    if (!Array.isArray(pages)) {
      return pages ?? 400;
    }

    const asked = parameters.get('fields').split(',');
    const issues = pages[index].map(({ fields = {}, ...rest }) => ({
      ...rest, fields: Object.fromEntries(Object.entries(fields).filter(([name]) => asked.includes(name))),
    }));

    return index + 1 < pages.length
      ? { isLast: false, issues, nextPageToken: String(index + 1) }
      : { isLast: true, issues };
  };
  const fetch = async (address, options) => {
    const url = new URL(address);
    const path = address.slice(API.length).split('?')[0];
    const answer = answerTo(path, url.searchParams);

    calls.push({ address, options, path, url });
    if (answer instanceof Error) {
      throw answer;
    }
    if (typeof answer === 'number') {
      return new Response('{}', { status: answer });
    }

    return typeof answer === 'string' ? new Response(answer) : Response.json(answer);
  };
  const client = createClient({
    cloudId: CLOUD_ID, deletedUser: 'Deleted user', email: 'sam@example.com', fetch, token: 'sécret',
  });

  return { calls, client };
}

function mention({ accountId, displayName }) {
  return { attrs: { id: accountId, text: `@${displayName}` }, type: 'mention' };
}

function text(value) {
  return { text: value, type: 'text' };
}

test('an issue becomes the task that the rules use', async () => {
  const comments = [comment('1', ANA, '2026-03-04T10:00:00.000+0100', text('please '), mention(ME))];
  const raw = issue(7, {
    comment: { comments, total: 1 }, issuetype: { hierarchyLevel: 1 }, reporter: ANA,
  });
  const { client } = jira({ searches: { [COMMITS]: [[{ id: '7' }]], [OPEN]: [[raw]] } });

  assert.deepEqual(await client.load(), {
    complete: true,
    tasks: [{
      blockedBy: [],
      category: 'todo',
      comments: [{
        by: { id: 'ana', name: 'Ana Ruiz' }, mentions: [{ id: 'me', name: 'Sam Vidal' }], on: '2026-03-04T09:00:00.000Z',
      }],
      createdOn: '2026-03-01T08:00:00.000Z',
      hasCommits: true,
      isEpic: true,
      key: 'SHOP-7',
      priority: { id: '3', name: 'Medium' },
      rank: 0,
      reporter: { id: 'ana', name: 'Ana Ruiz' },
      statusChangedOn: '2026-03-02T08:00:00.000Z',
      statusName: 'To Do',
      title: 'Title 7',
      updatedOn: '2026-03-03T08:00:00.000Z',
      url: 'https://acme.atlassian.net/browse/SHOP-7',
    }],
    user: { id: 'me', name: 'Sam Vidal' },
  });
});

test('it only reads, only from the API of that site, with the token only in the header', async () => {
  const { calls, client } = jira();

  await client.load();
  assert.equal(calls.length, 5);
  for (const { address, options } of calls) {
    assert.ok(address.startsWith(`${API}/`), address);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.headers.Authorization, `Basic ${Buffer.from('sam@example.com:sécret').toString('base64')}`);
    assert.ok(options.signal);
  }
});

test('the categories of Jira: to do, in progress and done', async () => {
  const status = (name, key) => ({ status: { name, statusCategory: { key } } });
  const { client } = jira({
    searches: {
      [DONE]: [[issue(3, status('Closed', 'done'))]],
      [OPEN]: [[issue(1), issue(2, status('In Review', 'indeterminate'))]],
    },
  });
  const { tasks } = await client.load();

  assert.deepEqual(tasks.map(({ category, statusName }) => [category, statusName]), [
    ['todo', 'To Do'], ['doing', 'In Review'], ['done', 'Closed'],
  ]);
});

test('every page is read, and a task that moves meanwhile appears once, where it is at the end', async () => {
  const done = { status: { name: 'Done', statusCategory: { key: 'done' } } };
  const { client } = jira({ searches: { [DONE]: [[issue(2, done)]], [OPEN]: [[issue(1), issue(2)], [issue(3)]] } });
  const { tasks } = await client.load();

  assert.deepEqual(tasks.map(({ category, key }) => `${key} ${category}`).sort(), ['SHOP-1 todo', 'SHOP-2 done', 'SHOP-3 todo']);
});

test('the rank follows the order of Jira, and a task without priority goes last', async () => {
  const custom = { id: '10042', name: 'Blocker' };
  const { client } = jira({
    searches: {
      [DONE]: [[issue(5, { priority: HIGH })]],
      [OPEN]: [[custom, LOW, LOW, null].map((priority, index) => issue(index + 1, { priority }))],
    },
  });
  const { tasks } = await client.load();

  assert.deepEqual(tasks.map(({ priority, rank }) => [priority?.name, rank]), [
    ['Blocker', 0], ['Low', 1], ['Low', 1], [undefined, 3], ['High', 2],
  ]);
});

test('mentions are found at any depth, and the comments of applications are left out', async () => {
  const item = { content: [{ content: [mention(ANA)], type: 'paragraph' }], type: 'listItem' };
  const nested = { content: [item], type: 'bulletList' };
  const comments = [
    comment('1', ME, '2026-03-04T10:00:00.000+0100', nested),
    comment('2', BOT, '2026-03-05T10:00:00.000+0100', mention(ME)),
  ];
  const { client } = jira({ searches: { [OPEN]: [[issue(1, { comment: { comments, total: 2 } })]] } });
  const { tasks: [task] } = await client.load();

  assert.deepEqual(task.comments, [{
    by: { id: 'me', name: 'Sam Vidal' }, mentions: [{ id: 'ana', name: 'Ana Ruiz' }], on: '2026-03-04T09:00:00.000Z',
  }]);
});

test('a mention that comes without the name does not break the list', async () => {
  for (const attrs of [{ id: 'ana' }, { id: 'ana', text: '' }]) {
    const comments = [comment('1', ME, '2026-03-04T10:00:00.000+0100', { attrs, type: 'mention' })];
    const { client } = jira({ searches: { [OPEN]: [[issue(1, { comment: { comments, total: 1 } })]] } });
    const { tasks: [task] } = await client.load();

    assert.deepEqual(task.comments[0].mentions, [{ id: 'ana', name: '?' }]);
  }
});

test('when the search cuts the comments, it asks for the newest ones of that task', async () => {
  const first = comment('1', ANA, '2026-03-04T10:00:00.000+0100');
  const last = comment('3', ME, '2026-03-06T10:00:00.000+0100');
  const middle = comment('2', ANA, '2026-03-05T10:00:00.000+0100');
  const { calls, client } = jira({
    routes: { '/issue/SHOP-1/comment': { comments: [last, middle], total: 3 } },
    searches: { [OPEN]: [[issue(1, { comment: { comments: [first, middle], total: 3 } }), issue(2)]] },
  });
  const { tasks: [task] } = await client.load();

  assert.deepEqual(task.comments.map(({ on }) => on.slice(0, 10)).sort(), ['2026-03-04', '2026-03-05', '2026-03-06']);
  assert.deepEqual(
    calls.filter(({ path }) => path.startsWith('/issue/')).map(({ path, url }) => [path, url.searchParams.get('orderBy')]),
    [['/issue/SHOP-1/comment', '-created']],
  );
});

test('only open tasks that block this one count', async () => {
  const link = (name, direction, key, category) => ({
    [direction]: { fields: { status: { statusCategory: { key: category } } }, key }, type: { name },
  });
  const issuelinks = [
    link('Blocks', 'inwardIssue', 'OPS-1', 'indeterminate'),
    link('Blocks', 'inwardIssue', 'OPS-2', 'done'),
    link('Blocks', 'outwardIssue', 'OPS-3', 'new'),
    link('Relates', 'inwardIssue', 'OPS-4', 'new'),
  ];
  const { client } = jira({ searches: { [OPEN]: [[issue(1, { issuelinks })]] } });
  const { tasks: [task] } = await client.load();

  assert.deepEqual(task.blockedBy, ['OPS-1']);
});

test('without the search of the commits the tasks are still there, and it says so', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});

  for (const answer of [400, 403, 429, 503, new TypeError('Load failed'), '<html>']) {
    const { client } = jira({ searches: { [COMMITS]: answer, [OPEN]: [[issue(1)]] } });
    const { complete, tasks } = await client.load();

    assert.equal(complete, false);
    assert.deepEqual(tasks.map(({ hasCommits, key }) => [key, hasCommits]), [['SHOP-1', false]]);
  }
  assert.equal(warn.mock.callCount(), 6);
});

test('a task without reporter, and a task that never changed of category', async () => {
  const { client } = jira({ searches: { [OPEN]: [[issue(1, { reporter: null, statuscategorychangedate: null })]] } });
  const { tasks: [task] } = await client.load();

  assert.equal(task.reporter, null);
  assert.equal(task.statusChangedOn, task.createdOn);
});

test('what the comments say is not kept', async () => {
  const comments = [comment('1', ANA, '2026-03-04T10:00:00.000+0100', text('the password is swordfish'))];
  const { client } = jira({ searches: { [OPEN]: [[issue(1, { comment: { comments, total: 1 } })]] } });

  assert.ok(!JSON.stringify(await client.load()).includes('swordfish'));
});

test('a rejected token is told apart from an outage, and from an answer that is not understood', async () => {
  const load = (options) => jira(options).client.load();
  const isOther = (error) => !(error instanceof RejectedTokenError || error instanceof UnavailableError);

  await assert.rejects(load({ routes: { '/myself': 401 } }), RejectedTokenError);
  await assert.rejects(load({ searches: { [COMMITS]: 401 } }), RejectedTokenError);
  for (const answer of [429, 500, new TypeError('Load failed')]) {
    await assert.rejects(load({ routes: { '/myself': answer } }), UnavailableError);
    await assert.rejects(load({ searches: { [OPEN]: answer } }), UnavailableError);
  }
  // A company network may forbid the access without anything wrong in the token.
  await assert.rejects(load({ routes: { '/myself': 403 } }), isOther);
  await assert.rejects(load({ routes: { '/myself': '<html>' } }), isOther);
  for (const status of [400, 403]) {
    await assert.rejects(load({ searches: { [OPEN]: status } }), isOther);
  }
  await assert.rejects(load({ searches: { [OPEN]: '[]' } }), isOther);
});

test('the cloud ID can be pasted alone or with the text around it', () => {
  for (const pasted of [CLOUD_ID, ` ${CLOUD_ID}\n`, `{"cloudId":"${CLOUD_ID}"}`, CLOUD_ID.toUpperCase()]) {
    assert.equal(cloudIdOf(pasted), CLOUD_ID);
  }
  for (const pasted of ['', 'acme', 'https://acme.atlassian.net', CLOUD_ID.slice(1), `${CLOUD_ID}0`]) {
    assert.equal(cloudIdOf(pasted), null);
  }
});
