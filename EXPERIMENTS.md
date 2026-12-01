# Experiments

Status: `idea`, `wip`, `live` (in slop, being dogfooded), `upstreamed`,
`dropped`. Keep each entry short and link the commits.

## 0. Infrastructure (do first)

- **exp(telemetry): local product analytics.** AW today only knows which page
  was open and for how long, through window titles. The webui should log
  structured events (`page_view`, `action`, `experiment`, props) into a local
  `aw-slop-telemetry_<host>` bucket, along with an experiment registry and a
  **Lab** page: experiments, feature-flag toggles, and usage per experiment
  (opens, actions, last used). This is the signal for what to upstream.
  Self-hosted PostHog is heavy (ClickHouse and more) and overkill for a handful
  of users. Revisit if slop gets outside users or needs funnels and session
  replay. `idea`

## 1. AI

- **exp(autocat): auto-categorization.** Take the top uncategorized time, have
  an LLM propose regex rules, preview what each rule would match, and let the
  user accept or reject. Related: activitywatch#1439 and #1440. `idea`
- **exp(mcp): AW for agents.** An MCP server already exists (`aw-mcp`,
  Python, stdio; not yet published). Reuse it rather than writing a second one. A slop
  experiment here would only make sense as the server advertising or serving
  it, so agents need no extra setup. `idea`
- **exp(nlquery): natural-language queries** that compile to query2 and show a
  chart. Reached from the Cmd-K palette. `idea`
- **exp(sessions): session and project inference.** Cluster events into work
  sessions and infer the project from terminal titles, repo URLs and editor
  workspaces. Produces timesheets. `idea`
- **exp(narrative): daily and weekly narrative summaries.** `idea`
- **exp(nudges): LLM-written focus and drift nudges** via aw-notify. Behind a
  flag. `idea`

## 2. UI

- **exp(today): a one-page Today overview** with drill-down, replacing the
  Activity tab maze. Dense, with monospace accents. `idea`
- **exp(timeline): timeline performance and rewrite.** `idea`
- **exp(cmdk): a Cmd-K palette** for navigation and queries. `idea`
- **exp(cateditor): a category editor** with live match preview and switchable
  rule sets. `idea`
- **Postponed:** rewriting the webui in React/shadcn, driven by Lovable.
