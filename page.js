// The page: asks for the token, keeps the list up to date and draws it. What it shows is decided in src/rules.js.

import { DEMO_USER_ID, demoTasks } from './src/demo.js';
import { RejectedTokenError, UnavailableError, cloudIdOf, createClient } from './src/jira.js';
import { boardOf } from './src/rules.js';
import { textsFor } from './src/texts.js';

const CHECK_EVERY_MILLIS = 60_000;
const CREDENTIALS_KEY = 'jira-for-you.credentials';
const IS_DEMO = new URLSearchParams(location.search).has('demo');
const LIST_KEY = 'jira-for-you.list';
const LONGEST_FIRST_KEY = 'jira-for-you.longest-first';
const PRIORITY_ICONS = new Set(['1', '2', '3', '4', '5']);
const REFRESH_EVERY_MILLIS = 5 * 60_000;
const SVG = 'http://www.w3.org/2000/svg';
const TEXTS = textsFor(navigator.languages);

const boardElement = document.getElementById('board');
const leaveButton = document.getElementById('leave');
const loginForm = document.getElementById('login');
const messageElement = document.getElementById('message');
const overviewElement = document.getElementById('overview');
const searchInput = document.getElementById('search');
const sortButton = document.getElementById('sort');
const titleElement = document.querySelector('h1');
let client = null;
let list = null;
let longestFirst = localStorage.getItem(LONGEST_FIRST_KEY) === 'true';
let openColumns = new Set();
let refreshing = null;
let searched = '';
let triedAt = 0;

function asleepElement(column, isOpen) {
  const details = element('details', { open: isOpen }, [
    element('summary', { textContent: TEXTS.stale, title: TEXTS.staleTooltip }),
    ...column.asleep.map(cardElement),
  ]);

  details.dataset.column = column.id;

  return details;
}

function cardElement(card) {
  const { isEpic, key, priority, reporter, title, url } = card.task;
  const link = element('a', { href: url, rel: 'noopener noreferrer', target: '_blank', textContent: key });
  const who = card.own ? element('span', { className: 'own', textContent: TEXTS.yours }) : reporter?.name;
  const since = element('time', { className: card.age, dateTime: card.since, textContent: card.waiting });
  const turn = card.waitsForUser ? [element('span', { className: 'turn', textContent: TEXTS.yourTurn })] : [];
  const classes = ['card', ...(isEpic ? ['epic'] : []), ...(card.waitsForUser ? ['waits-for-user'] : [])];

  return element('article', { className: classes.join(' ') }, [
    element('div', { className: 'top' }, [
      element('span', {}, [priorityElement(priority), link, ...(who ? [' · ', who] : [])]),
      since,
    ]),
    element('h3', { textContent: title }),
    ...(card.state ? [element('div', { className: 'state' }, [...turn, card.state])] : []),
    ...(card.showsCommits ? [commitsElement()] : []),
    element('div', { className: 'chips' }, card.chips.map(chipElement)),
  ]);
}

function chipElement({ initials, name, status }) {
  return element('i', { className: `chip ${status}`, textContent: initials, title: `${name}: ${TEXTS.page[status]}` });
}

function columnElement(column, isOpen) {
  return element('section', { className: 'column' }, [
    element('h2', { title: column.tooltip }, [
      element('span', { textContent: column.name }),
      element('span', { textContent: column.count }),
    ]),
    ...column.cards.map(cardElement),
    ...(column.asleep.length > 0 ? [asleepElement(column, isOpen)] : []),
  ]);
}

function commitsElement() {
  return element('div', { className: 'state' }, [
    element('span', { className: 'turn commits', textContent: TEXTS.hasCommits }),
  ]);
}

/** Draw the board again, keeping open the folded groups that were open. A search opens all of them while it lasts. */
function draw() {
  const search = searchInput.value.trim();
  const board = boardOf(list.tasks, list.user.id, { longestFirst, now: new Date(), search, texts: TEXTS });

  if (searched === '') {
    openColumns = new Set([...boardElement.querySelectorAll('details[open]')].map((details) => details.dataset.column));
  }
  searched = search;
  sortButton.textContent = `${TEXTS.waitingTime} ${longestFirst ? '↓' : '↑'}`;
  boardElement.replaceChildren(...board.map((column) => columnElement(column, search !== '' || openColumns.has(column.id))));
  loginForm.hidden = true;
  overviewElement.hidden = false;
  searchInput.hidden = false;
  sortButton.hidden = false;
}

/** Text only enters the page as text, never as HTML. */
function element(tag, properties = {}, children = []) {
  const node = Object.assign(document.createElement(tag), properties);

  node.append(...children);

  return node;
}

function leave() {
  const { cloudId = '', email = '' } = JSON.parse(localStorage.getItem(CREDENTIALS_KEY)) ?? {};

  client = null;
  list = null;
  localStorage.removeItem(CREDENTIALS_KEY);
  localStorage.removeItem(LIST_KEY);
  showLogin({ cloudId, email });
}

/** The icon of a priority of Jira, or a dot for those that a site has added. */
function priorityElement(priority) {
  const id = PRIORITY_ICONS.has(priority?.id) ? priority.id : 'other';
  const icon = document.createElementNS(SVG, 'svg');
  const title = document.createElementNS(SVG, 'title');
  const use = document.createElementNS(SVG, 'use');

  icon.setAttribute('class', `priority priority-${id}`);
  title.textContent = priority?.name ?? '';
  use.setAttribute('href', `#priority-${id}`);
  icon.append(title, use);

  return icon;
}

/** Ask Jira again. An answer that arrives after leaving, or after changing the token, is ignored. */
async function refresh() {
  const asked = client;

  if (!asked || refreshing === asked) {
    return;
  }
  refreshing = asked;
  titleElement.className = 'refreshing';
  triedAt = Date.now();
  if (!list) {
    say(TEXTS.loading);
  }

  try {
    const loaded = await asked.load();

    if (asked === client) {
      list = { ...loaded, loadedAt: Date.now() };
      localStorage.setItem(LIST_KEY, JSON.stringify(list));
      say(list.complete ? '' : TEXTS.incomplete);
      draw();
    }
  } catch (error) {
    if (asked === client) {
      sayError(error);
    }
  } finally {
    if (refreshing === asked) {
      refreshing = null;
      titleElement.className = '';
    }
  }
}

function refreshIfOld() {
  if (document.visibilityState === 'visible' && Date.now() - triedAt >= REFRESH_EVERY_MILLIS) {
    refresh();
  }
}

function say(text) {
  messageElement.hidden = text === '';
  messageElement.textContent = text;
}

function sayError(error) {
  console.error(error);
  if (error instanceof RejectedTokenError) {
    leave();
    say(TEXTS.rejected);

    return;
  }
  if (list) {
    draw();
  } else if (loginForm.hidden) {
    // The cloud ID may be wrong. A form that is already there stays as it is: the user may be writing in it.
    showLogin(JSON.parse(localStorage.getItem(CREDENTIALS_KEY)));
    leaveButton.hidden = false;
  }
  if (error instanceof UnavailableError) {
    say(list ? TEXTS.noAnswerSince(timeText(list.loadedAt)) : TEXTS.noAnswer);
  } else {
    say(TEXTS.unexpected(error.message));
  }
}

/** Show the form, with what is already known. */
function showLogin({ cloudId = '', email = '', token = '' } = {}) {
  const fields = loginForm.elements;

  fields.cloudId.setCustomValidity('');
  fields.cloudId.value = cloudId;
  fields.email.value = email;
  fields.token.value = token;
  leaveButton.hidden = true;
  loginForm.hidden = false;
  overviewElement.hidden = true;
  searchInput.hidden = true;
  searchInput.value = '';
  say('');
  sortButton.hidden = true;
  titleElement.className = '';
}

function start(credentials) {
  client = createClient({ ...credentials, deletedUser: TEXTS.deletedUser });
  leaveButton.hidden = false;
  loginForm.hidden = true;
  if (list) {
    draw();
  }
  refresh();
}

function timeText(time) {
  const date = new Date(time);
  const isToday = date.toDateString() === new Date().toDateString();
  const day = isToday ? {} : { day: 'numeric', month: 'long' };

  return date.toLocaleString(TEXTS.language, { ...day, hour: '2-digit', minute: '2-digit' });
}

leaveButton.addEventListener('click', () => {
  if (IS_DEMO) {
    location.assign(location.pathname);
  } else {
    leave();
  }
});

loginForm.addEventListener('submit', (event) => {
  const { cloudId, email, token } = loginForm.elements;
  const credentials = { cloudId: cloudIdOf(cloudId.value), email: email.value.trim(), token: token.value.trim() };

  event.preventDefault();
  token.value = '';
  localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
  start(credentials);
});

// The browser shows this message in the field and does not send the form while there is one.
loginForm.elements.cloudId.addEventListener('input', ({ target }) => {
  target.setCustomValidity(target.value === '' || cloudIdOf(target.value) ? '' : TEXTS.invalidCloudId);
});

searchInput.addEventListener('input', draw);

sortButton.addEventListener('click', () => {
  longestFirst = !longestFirst;
  localStorage.setItem(LONGEST_FIRST_KEY, String(longestFirst));
  draw();
});

document.documentElement.lang = TEXTS.language;
searchInput.ariaLabel = TEXTS.search;
searchInput.placeholder = TEXTS.search;
for (const target of document.querySelectorAll('[data-text]')) {
  target.textContent = TEXTS.page[target.dataset.text];
}
if (IS_DEMO) {
  list = { tasks: demoTasks(new Date()), user: { id: DEMO_USER_ID } };
  leaveButton.hidden = false;
  leaveButton.textContent = TEXTS.leaveDemo;
  draw();
} else {
  const credentials = JSON.parse(localStorage.getItem(CREDENTIALS_KEY));

  leaveButton.textContent = TEXTS.leave;
  list = JSON.parse(localStorage.getItem(LIST_KEY));
  document.addEventListener('visibilitychange', refreshIfOld);
  // Another tab deleted or changed the token (the key is null when it cleared everything): do not go on with the old one.
  window.addEventListener('storage', ({ key }) => {
    if (key === CREDENTIALS_KEY || key === null) {
      location.reload();
    }
  });
  setInterval(refreshIfOld, CHECK_EVERY_MILLIS);
  if (credentials) {
    start(credentials);
  } else {
    showLogin();
  }
}
