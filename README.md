# Jira for you

Your Jira tasks by priority, and which ones are waiting for you.

Jira does not tell you that somebody answered you and is waiting, nor that a task in "To Do" already has commits. This page
reads your tasks and puts them in four columns:

| Column | What it holds |
|---|---|
| To do | Not started yet |
| In progress | You have started them |
| In review | Somebody is reviewing them |
| Done | Finished in the last 7 days |

The ones with a blue border are waiting for you. The ones with a violet bar are epics.

![The page with invented tasks](preview.png)

## Use it

Open <https://jobace78.github.io/jira-for-you/>, or [the demo](https://jobace78.github.io/jira-for-you/?demo) with invented
tasks, which needs no account.

The page asks for three things:

- Your Atlassian email.
- An API token. [Create it](https://id.atlassian.com/manage-profile/security/api-tokens) with "Create API token with scopes",
  choose Jira and select only these scopes
  ([documentation](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/)):
  - `read:jira-user`
  - `read:jira-work`
- The cloud ID of your Jira, which these tokens need. Open `https://your-site.atlassian.net/_edge/tenant_info` with the name of
  your site and copy what it shows. A web page is not allowed to look it up for you.

The page is in English or Spanish, following your browser. It asks Jira again every 5 minutes while you are looking at it.
The search box looks in what is on the page: key, title and people.

To have it as an application with its own window, install it: in Chrome, with the icon at the right of the address bar; in Safari,
with File, Add to Dock.

## Your token

- There is no server. The page runs in your browser and talks only to `api.atlassian.com`, and it only reads.
- The token and the last list of tasks are kept in the local storage of your browser, not encrypted. The link at the bottom of the
  page deletes both. What the comments say is never kept, only who wrote them, when, and who they mention.
- Every page under `jobace78.github.io` shares that storage, [Bitbucket for you](https://github.com/jobace78/bitbucket-for-you)
  among them, so another page published there could read the token. If you do not want to trust that, fork the repository and
  publish your own copy.

## How it decides

- It shows the tasks assigned to you, the highest priority first.
- The last comment decides who is waiting. If somebody else wrote it, they are waiting for you. If you wrote it, you are waiting
  for the people it mentions or, in a task of somebody else, for its reporter.
- A task that somebody else created and nobody has commented on is waiting for you too, unless it is an epic.
- It does not read what a comment says: after a "thanks", the task is still waiting for you until you answer or close it.
- "In review" is any status in progress with "review" or "revisión" in its name.
- Tasks to do without changes for more than 30 days are folded at the end of their column, under "No activity", unless somebody
  is waiting.

## Work on it

There is nothing to build or install. With [mise](https://mise.jdx.dev):

```shell
mise run serve # http://127.0.0.1:8000
mise run test
```

Without it, run `python3 -m http.server --bind 127.0.0.1` and `node --test`, with Node.js 26.

`index.html`, `page.js` and `index.css` are the page; `index.js` only loads it. `src/` has everything that does not need a
browser, with its tests in `tests/`. To add a language, copy a block of `src/texts.js` and translate it.

## License

MIT, see [LICENSE](LICENSE). The colours are the design tokens of Atlassian (`@atlaskit/tokens`, Apache-2.0). The title
uses Nunito, under the [SIL Open Font License](fonts/LICENSE). This project is not affiliated with Atlassian.
