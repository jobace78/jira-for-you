// Reads the tasks of a user from Jira. Read only: it sends GET requests and nothing else.

import { CATEGORY } from './kinds.js';

const API = 'https://api.atlassian.com/ex/jira';
const CATEGORIES = { done: CATEGORY.DONE, indeterminate: CATEGORY.DOING, new: CATEGORY.TODO };
const CLOUD_ID = /\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i;
const EPIC_LEVEL = 1;
const FIELDS = [
  'comment',
  'created',
  'issuelinks',
  'issuetype',
  'priority',
  'reporter',
  'status',
  'statuscategorychangedate',
  'summary',
  'updated',
].join(',');
// The numbers of the categories are the same in every site: 2 is To Do, 3 is Done and 4 is In Progress.
const JQL_COMMITS = 'assignee = currentUser() AND statusCategory = 2 '
  + 'AND (development[commits].all > 0 OR development[pullrequests].all > 0)';
const JQL_DONE = 'assignee = currentUser() AND statusCategory = 3 AND statusCategoryChangedDate >= -7d '
  + 'ORDER BY statusCategoryChangedDate DESC';
const JQL_OPEN = 'assignee = currentUser() AND statusCategory in (2, 4) ORDER BY priority DESC';
const PAGE_SIZE = 100;
const TIMEOUT_MILLIS = 30_000;

/** Jira does not accept the token. */
export class RejectedTokenError extends Error {}

/** Jira does not answer, or not as expected. It may work later. A wrong cloud ID looks the same from a browser. */
export class UnavailableError extends Error {}

/** Jira answers, but not what this module understands. */
class UnexpectedAnswerError extends Error {}

/** The cloud ID inside what the user pastes, or null. */
export function cloudIdOf(text) {
  return text.match(CLOUD_ID)?.[0].toLowerCase() ?? null;
}

export function createClient({ cloudId, deletedUser, email, fetch = globalThis.fetch.bind(globalThis), token }) {
  const headers = { Accept: 'application/json', Authorization: `Basic ${base64(`${email}:${token}`)}` };

  /** The comments of an issue that people wrote: who, when and who they mention, not what they say. */
  async function commentsOf({ fields, key }) {
    const { comments, total } = fields.comment;
    // The search may cut a long list: the newest comments say whose turn it is.
    const newest = total > comments.length
      ? (await get(`/issue/${key}/comment`, { maxResults: PAGE_SIZE, orderBy: '-created' })).comments
      : [];
    const commentById = new Map([...comments, ...newest].map((comment) => [comment.id, comment]));

    return [...commentById.values()]
      .filter(({ author }) => author?.accountType !== 'app')
      .map(({ author, body, created }) => ({ by: personOf(author), mentions: mentionsIn(body), on: isoOf(created) }));
  }

  async function get(path, parameters = {}) {
    let response;

    try {
      response = await fetch(`${API}/${cloudId}/rest/api/3${path}?${new URLSearchParams(parameters)}`, {
        cache: 'no-store', credentials: 'omit', headers, signal: AbortSignal.timeout(TIMEOUT_MILLIS),
      });
    } catch (error) {
      throw new UnavailableError('Jira does not answer', { cause: error });
    }
    if (response.status === 401) {
      throw new RejectedTokenError('Jira rejects the token');
    }
    if ([400, 403, 404, 410].includes(response.status)) {
      throw new UnexpectedAnswerError(`HTTP ${response.status}`);
    }
    if (!response.ok) {
      throw new UnavailableError(`HTTP ${response.status}`);
    }
    try {
      return await response.json();
    } catch (error) {
      throw error instanceof SyntaxError
        ? new UnexpectedAnswerError('not JSON', { cause: error })
        : new UnavailableError('The answer was cut', { cause: error });
    }
  }

  /** The ids of the tasks in To Do with commits or pull requests, or null if Jira cannot tell. */
  async function idsWithCommits() {
    try {
      return new Set((await search(JQL_COMMITS, 'id')).map(({ id }) => id));
    } catch (error) {
      if (error instanceof RejectedTokenError) {
        throw error;
      }
      console.warn(error);

      return null;
    }
  }

  /** The open tasks of the user and those done in the last 7 days. complete is false when the commits are not known. */
  async function load() {
    const [user, { baseUrl }] = await Promise.all([get('/myself'), get('/serverInfo')]);
    const [open, done, withCommits] = await Promise.all([
      search(JQL_OPEN, FIELDS), search(JQL_DONE, FIELDS), idsWithCommits(),
    ]);
    // A task that moves between two requests comes twice: the last one wins.
    const issues = [...new Map([...open, ...done].map((issue) => [issue.id, issue])).values()];
    const priorityIds = [...new Set(issues.map(({ fields }) => fields.priority?.id).filter(Boolean))];
    const rankOf = (priority) => (priority ? priorityIds.indexOf(priority.id) : priorityIds.length);

    return {
      complete: withCommits !== null,
      tasks: await Promise.all(issues.map(async (issue) => {
        const { fields, id, key } = issue;
        const { priority } = fields;

        return {
          blockedBy: blockersOf(fields.issuelinks),
          category: CATEGORIES[fields.status.statusCategory.key],
          comments: await commentsOf(issue),
          createdOn: isoOf(fields.created),
          hasCommits: withCommits?.has(id) ?? false,
          isEpic: fields.issuetype.hierarchyLevel === EPIC_LEVEL,
          key,
          priority: priority ? { id: priority.id, name: priority.name } : null,
          rank: rankOf(priority),
          reporter: fields.reporter ? personOf(fields.reporter) : null,
          statusChangedOn: isoOf(fields.statuscategorychangedate ?? fields.created),
          statusName: fields.status.name,
          title: fields.summary,
          updatedOn: isoOf(fields.updated),
          url: `${baseUrl}/browse/${key}`,
        };
      })),
      user: personOf(user),
    };
  }

  /** Deleted accounts may come without a user. */
  function personOf(user) {
    return { id: user?.accountId ?? '', name: user?.displayName ?? deletedUser };
  }

  async function search(jql, fields) {
    const issues = [];
    let nextPageToken;

    do {
      const page = await get('/search/jql', {
        fields, jql, maxResults: PAGE_SIZE, ...(nextPageToken ? { nextPageToken } : {}),
      });

      if (!Array.isArray(page?.issues)) {
        throw new UnexpectedAnswerError('no list of issues');
      }
      issues.push(...page.issues);
      nextPageToken = page.nextPageToken;
    } while (nextPageToken);

    return issues;
  }

  return { load };
}

/** btoa alone fails with anything outside Latin-1. */
function base64(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

/** The keys of the open tasks that block this one. */
function blockersOf(links) {
  return links
    .filter(({ inwardIssue, type }) => type.name === 'Blocks' && inwardIssue)
    .filter(({ inwardIssue }) => inwardIssue.fields.status.statusCategory.key !== 'done')
    .map(({ inwardIssue }) => inwardIssue.key);
}

function isoOf(date) {
  return new Date(date).toISOString();
}

/** The people mentioned anywhere in a document of Atlassian. */
function mentionsIn(node) {
  if (node?.type === 'mention') {
    return [{ id: node.attrs.id, name: node.attrs.text?.replace(/^@/, '') || '?' }];
  }

  return (node?.content ?? []).flatMap(mentionsIn);
}
