// What each task shows and who it waits for. No network and no page access: plain tasks in, a board out.

import { AGE, CATEGORY, COLUMN, STATUS } from './kinds.js';

const AGING_DAYS = 1;
const ASLEEP_DAYS = 30;
const COLUMN_IDS = [COLUMN.TODO, COLUMN.DOING, COLUMN.REVIEW, COLUMN.DONE];
const DAYS_PER_MONTH = 30;
const DAY_MILLIS = 86_400_000;
const HOUR_MILLIS = 3_600_000;
const MINUTE_MILLIS = 60_000;
const MONTHS_PER_YEAR = 12;
const OVERDUE_DAYS = 7;
// Jira gives "In Review" the same category as "In Progress": only the name of the status tells them apart.
const REVIEW_NAME = /review|revisi/i;

/** The four columns with their cards. Those of To do that nobody has moved for a long time go apart, in asleep. */
export function boardOf(tasks, userId, { longestFirst = false, now, search = '', texts }) {
  const cards = tasks.map((task) => cardOf(task, userId, { now, texts })).filter((card) => matches(card, search));
  const direction = longestFirst ? 1 : -1;
  const byTime = (a, b) => Date.parse(a.since) - Date.parse(b.since);
  const byPriority = (a, b) => a.task.rank - b.task.rank || direction * byTime(a, b);

  return COLUMN_IDS.map((id) => {
    const own = cards
      .filter((card) => card.column === id)
      .sort(id === COLUMN.DONE ? (a, b) => -byTime(a, b) : byPriority);

    return {
      ...texts.columns[id],
      asleep: own.filter((card) => card.asleep),
      cards: own.filter((card) => !card.asleep),
      count: own.length,
      id,
    };
  });
}

/** What one task shows: its column, who it waits for and since when. */
export function cardOf(task, userId, { now, texts }) {
  const column = columnOf(task);
  const turn = column === COLUMN.DONE ? null : turnOf(task, userId, texts);
  const since = turn?.since ?? (column === COLUMN.TODO ? task.updatedOn : task.statusChangedOn);
  const isBlocked = column !== COLUMN.DONE && task.blockedBy.length > 0;
  const waiting = now.getTime() - Date.parse(since);

  return {
    age: column === COLUMN.DONE ? AGE.RECENT : ageOf(waiting),
    asleep: column === COLUMN.TODO && !turn && waiting > ASLEEP_DAYS * DAY_MILLIS,
    chips: chipsOf(task),
    column,
    own: task.reporter?.id === userId,
    showsCommits: column === COLUMN.TODO && task.hasCommits,
    since,
    state: turn?.state ?? (isBlocked ? texts.blockedBy(task.blockedBy) : ''),
    task,
    waiting: waitingText(since, now),
    waitsForUser: turn?.waitsForUser ?? false,
  };
}

/** First letter of the first and of the last word. */
export function initialsOf(name) {
  const words = name.split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;

  return ends.map((word) => [...word][0].toUpperCase()).join('') || '?';
}

/** "15 h", "12 d", "1 y 1 m 10 d": months of 30 days, and parts at zero are left out. */
export function waitingText(since, now) {
  const elapsed = Math.max(0, now.getTime() - Date.parse(since));
  const days = Math.floor(elapsed / DAY_MILLIS);
  const months = Math.floor(days / DAYS_PER_MONTH);

  if (elapsed < HOUR_MILLIS) {
    return `${Math.floor(elapsed / MINUTE_MILLIS)} min`;
  }
  if (elapsed < DAY_MILLIS) {
    return `${Math.floor(elapsed / HOUR_MILLIS)} h`;
  }

  return [[Math.floor(months / MONTHS_PER_YEAR), 'y'], [months % MONTHS_PER_YEAR, 'm'], [days % DAYS_PER_MONTH, 'd']]
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}`)
    .join(' ');
}

function ageOf(waitingMillis) {
  if (waitingMillis >= OVERDUE_DAYS * DAY_MILLIS) {
    return AGE.OVERDUE;
  }

  return waitingMillis >= AGING_DAYS * DAY_MILLIS ? AGE.AGING : AGE.RECENT;
}

/** The reporter, then who commented, then who was only mentioned. */
function chipsOf({ comments, reporter }) {
  const commented = new Set(comments.map(({ by }) => by.id));
  const people = [reporter, ...comments.map(({ by }) => by), ...comments.flatMap(({ mentions }) => mentions)].filter(Boolean);

  return uniquePeople(people).map(({ id, name }) => ({
    initials: initialsOf(name),
    name,
    status: commented.has(id) ? STATUS.COMMENTED : STATUS.NONE,
  }));
}

function columnOf({ category, statusName }) {
  if (category === CATEGORY.DOING) {
    return REVIEW_NAME.test(statusName) ? COLUMN.REVIEW : COLUMN.DOING;
  }

  return category === CATEGORY.DONE ? COLUMN.DONE : COLUMN.TODO;
}

/** Whether every word of the search is in what the card shows of its task and its people. */
function matches(card, search) {
  const { key, title } = card.task;
  const text = plain([key, title, ...card.chips.map(({ name }) => name)].join(' '));

  return plain(search).split(/\s+/).every((word) => text.includes(word));
}

/** Without capitals nor accents. */
function plain(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Who has to answer and since when, or null if nobody is waiting. The last comment decides. */
function turnOf({ comments, createdOn, isEpic, reporter }, userId, texts) {
  const last = comments.toSorted((a, b) => Date.parse(a.on) - Date.parse(b.on)).at(-1);
  const asker = reporter?.id === userId ? null : reporter;

  if (!last) {
    // An epic is a plan, not a request: nobody expects an answer to it.
    return asker && !isEpic ? { since: createdOn, state: texts.unanswered, waitsForUser: true } : null;
  }
  if (last.by.id !== userId) {
    return { since: last.on, state: texts.commented(last.by.name), waitsForUser: true };
  }

  const mentioned = uniquePeople(last.mentions).filter(({ id }) => id !== userId);
  const others = mentioned.length === 0 && asker ? [asker] : mentioned;

  return others.length > 0
    ? { since: last.on, state: texts.waitingFor(others.map(({ name }) => name)), waitsForUser: false }
    : null;
}

/** Each person once, in the order in which they appear first. */
function uniquePeople(people) {
  const personById = new Map();

  for (const person of people) {
    if (!personById.has(person.id)) {
      personById.set(person.id, person);
    }
  }

  return [...personById.values()];
}
