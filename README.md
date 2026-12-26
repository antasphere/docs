# Antasphere Documentation

The unified docs site for the Antasphere tool ecosystem, served at
[docs.antasphere.com](https://docs.antasphere.com). Built with
[Mintlify](https://mintlify.com); one product selector, a few tabs per tool, one sidebar per tab.

## How it works

Content is **generated, not authored here**. Each tool repo owns a public
`docs/` folder (pages + a `nav.yml` sidebar contract); `sync/sync.mjs` pulls
them in:

- `antasphere/`, `slideless/` and `hackathon/` are wiped and rebuilt on every sync — edit the
  source repo, never these trees.
- `docs.json` branding is hand-owned; its `navigation` block (one tab per tool, plus the anchors) is
  generated from the tools' `nav.yml` files.
- Changelogs are seeded from each repo's release tags into editable entry files
  under `sync/changelog/<tool>/` (seeded once, never overwritten — polish the
  wording there), then assembled into `<tool>/changelog.mdx`.
- `llms.txt` is regenerated from the navigation.

Source manifest: `sync/tools.yml`. Adding a tool = one entry there + a
`docs/nav.yml` in its repo + adding the repo to the `antasphere-docs-sync`
GitHub App installation.

Since December 2026 (PRDCT-7135) the sync can read the tool repositories with a reader that
cannot write: the GitHub App `antasphere-docs-reader` (Contents: read, installed on the private
tool repositories, today `hub` and `hackathon`). The repository variable `DOCS_READER_APP_ID`
switches it on and the secret `DOCS_READER_APP_KEY`, held by this repository alone, is its key;
a public tool repository (Slideless) is then read with the run's own token. With the variable
empty the sync reads as before, with `antasphere-docs-sync`. Once the reader is on, adding a
private tool = one entry in `sync/tools.yml`, a checkout in `sync.yml`, and the repository added
to the installation of `antasphere-docs-reader` and to the list of « Mint the reader's token ».
`npm test` holds `sync.yml` to this.

## Local workflow

```bash
npm install
npm run sync     # pull from sibling checkouts (paths in sync/tools.yml)
npm run dev      # mint dev → http://localhost:3000
npm run check    # mint broken-links
```

Requires Node 22 and the tool repos checked out as siblings (see
`sync/tools.yml`).

## Deployment

Mintlify's GitHub App watches `prod` and deploys on push. The
`.github/workflows/sync.yml` workflow re-syncs every 15 minutes and on manual dispatch
(Actions, Sync docs, Run workflow); a tool repository that still sends `tool-release`
(`repository_dispatch`) wakes it too, until its variable `DOCS_NOTIFY` is `off`. A sync that
finds nothing new commits nothing.

GitHub switches a schedule off by itself: « In a public repository, scheduled workflows are
automatically disabled when no repository activity has occurred in 60 days. » (GitHub's page
on the `schedule` event, read on 26 December 2026). Sixty days without a commit here, and the
docs stop following the tools without any error. To read whether the schedule is on:
`gh api repos/antasphere/docs/actions/workflows/sync.yml --jq .state` answers `active`
(`disabled_inactivity` when GitHub switched it off), and the Actions tab shows a notice on the
workflow with a button to switch it back on.
