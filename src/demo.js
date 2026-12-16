// Invented tasks, to look at the page without an account.

import { CATEGORY } from './kinds.js';

export const DEMO_USER_ID = 'alex';

const CATEGORIES = {
  Done: CATEGORY.DONE, 'In Progress': CATEGORY.DOING, 'In Review': CATEGORY.DOING, 'To Do': CATEGORY.TODO,
};
const HOUR_MILLIS = 3_600_000;
const PEOPLE = {
  alex: 'Alex Serra',
  bruno: 'Bruno Lima',
  carla: 'Carla Montes de Oca Rivas',
  dario: 'Darío Puig',
  elena: 'Elena Fuster Vidal',
  farid: 'Farid Haddad',
  greta: 'Greta Lindqvist',
};
const PRIORITIES = { 1: 'Highest', 2: 'High', 3: 'Medium', 4: 'Low', 5: 'Lowest' };
// key, title, priority, reporter, status, hours since it was created and since it was moved or changed, comments
// ("<who> <hours ago> <mentions>"), and the rest
const TASKS = [
  ['SHOP-231', 'Customers are charged twice when the payment page is reloaded', 1, 'elena', 'To Do', 5, 5, ''],
  ['SHOP-218', 'Show the delivery date before paying', 2, 'alex', 'To Do', 200, 30, '', { hasCommits: true }],
  ['OPS-97', 'Move the nightly jobs to the new cluster', 3, 'alex', 'To Do', 400, 20, '', { blockedBy: ['OPS-91'] }],
  ['SHOP-190', 'New account page', 3, 'alex', 'To Do', 1500, 70, '', { isEpic: true }],
  ['SHOP-205', 'Show the orders to the support team', 3, 'carla', 'To Do', 700, 100, 'alex 120, carla 100', { hasCommits: true }],
  ['OPS-88', 'Keep the logs for 90 days', 4, 'dario', 'To Do', 900, 210, 'dario 300 greta, alex 210 greta'],
  ['APP-64', 'Choose a library for the maps', 4, 'alex', 'To Do', 600, 260, 'bruno 280 alex, alex 260 bruno farid'],
  ['APP-70', 'Remember the last search', 5, 'alex', 'To Do', 300, 8, ''],
  ['OPS-41', 'Delete the images that nobody uses', 4, 'alex', 'To Do', 4000, 1100, 'alex 1200', { hasCommits: true }],
  ['SHOP-77', 'Try a dark theme', 5, 'alex', 'To Do', 9600, 9500, ''],
  ['OPS-30', 'Write down how to restore a backup', 4, 'alex', 'To Do', 6000, 2200, ''],

  ['OPS-91', 'Create the new cluster', 2, 'alex', 'In Progress', 500, 130, 'alex 60, farid 26 alex'],
  ['SHOP-226', 'Search results ignore the accents', 2, 'greta', 'In Progress', 60, 6, 'greta 50, alex 6'],
  ['APP-58', 'Notifications', 3, 'alex', 'In Progress', 2000, 900, '', { isEpic: true }],
  ['APP-66', 'Ask for permission before the first notification', 3, 'alex', 'In Progress', 340, 40, ''],
  ['SHOP-160', 'Download the invoices of a year in one file', 4, 'bruno', 'In Progress', 1300, 1000, 'bruno 1200, alex 1000'],

  ['SHOP-222', 'Fix the rounding of the taxes in the summary', 2, 'alex', 'In Review', 90, 3, ''],
  ['APP-61', 'Sign in with the fingerprint', 3, 'dario', 'In Review', 420, 50, 'dario 400, alex 50 dario elena'],
  ['OPS-85', 'Scan the images and publish the report', 4, 'alex', 'In Review', 800, 230, 'carla 150'],

  ['SHOP-224', 'The cart is empty after signing in', 1, 'elena', 'Done', 40, 2, 'alex 20, elena 2'],
  ['OPS-94', 'Renew the certificates', 3, 'alex', 'Done', 100, 21, ''],
  ['APP-63', 'Update the texts of the help page', 5, 'greta', 'Done', 300, 52, 'alex 52'],
  ['SHOP-209', 'Send the receipt in the language of the customer', 3, 'alex', 'Done', 600, 98, 'bruno 110, alex 98'],
  ['OPS-90', 'Alert when a nightly job does not run', 4, 'farid', 'Done', 350, 140, ''],
];

/** The invented tasks, with their dates counted back from now. */
export function demoTasks(now) {
  const timeAt = (hoursAgo) => new Date(now.getTime() - Number(hoursAgo) * HOUR_MILLIS).toISOString();
  const commentOf = (text) => {
    const [who, hoursAgo, ...mentions] = text.split(' ');

    return { by: personOf(who), mentions: mentions.map(personOf), on: timeAt(hoursAgo) };
  };

  return TASKS.map(([
    key, title, priority, reporter, statusName, createdHoursAgo, changedHoursAgo, comments, rest,
  ]) => ({
    blockedBy: [],
    category: CATEGORIES[statusName],
    comments: comments.split(', ').filter(Boolean).map(commentOf),
    createdOn: timeAt(createdHoursAgo),
    hasCommits: false,
    isEpic: false,
    key,
    priority: { id: String(priority), name: PRIORITIES[priority] },
    rank: priority - 1,
    reporter: personOf(reporter),
    statusChangedOn: timeAt(changedHoursAgo),
    statusName,
    title,
    updatedOn: timeAt(changedHoursAgo),
    url: `https://example.com/browse/${key}`,
    ...rest,
  }));
}

function personOf(id) {
  return { id, name: PEOPLE[id] };
}
