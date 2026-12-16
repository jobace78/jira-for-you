// Loads the page. After a release the browser may mix files that it kept with new ones that do not fit them: then it asks for
// all of them again and reloads, once.

const RELOADED_KEY = 'jira-for-you.reloaded';

async function renewFiles() {
  const files = performance.getEntriesByType('resource')
    .map(({ name }) => name)
    .filter((url) => url.startsWith(`${location.origin}/`));

  await Promise.all([...new Set([location.href, ...files])].map((url) => fetch(url, { cache: 'reload' })));
}

try {
  await import('./page.js');
  sessionStorage.removeItem(RELOADED_KEY);
} catch (error) {
  if (sessionStorage.getItem(RELOADED_KEY)) {
    throw error;
  }
  console.warn(error);
  await renewFiles();
  sessionStorage.setItem(RELOADED_KEY, 'true');
  location.reload();
}
