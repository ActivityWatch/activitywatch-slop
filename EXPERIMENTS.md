# Experiments

Status: `idea`, `wip`, `live` (in slop, being dogfooded), `upstreamed`,
`dropped`. Keep each entry short and link the commits.

## 0. Infrastructure (do first)

- **exp(telemetry): local product analytics.** The webui records `page_view`
  and `experiment_used` events into a local `aw-slop-telemetry_<host>` bucket
  (type `slop.telemetry`), and the **Lab** page (`#/lab`, under Tools) lists
  experiments with an on/off toggle and 30 days of usage per experiment. Code:
  `aw-webui/src/util/{experiments,telemetry}.ts`, `views/Lab.vue`; `aw-sync`
  never syncs this bucket type. New experiments: add a registry entry, set
  `meta: { experiment: id }` on the route, call `trackExperiment` for actions.
  Commits: [19721ca65](https://github.com/ActivityWatch/activitywatch-slop/commit/19721ca65d7fd822a3ee57d1ec41fbb3478660f1),
  [c986c9cac](https://github.com/ActivityWatch/activitywatch-slop/commit/c986c9cac7a474a8f4a7fb0e194aebe8da153984). `live`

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
  Activity tab maze. `#/today` (nav, next to Activity) shows the current day for
  this host: active time (same query as the Activity view's Time active), top
  apps, titles, domains and categories, and an active-time strip. Every row
  opens the Activity view for that day (categories pre-filtered) and counts as
  a Lab action, tagged only with the section name. Code:
  `aw-webui/src/views/Today.vue`. Metric: Today opens vs Activity page views, and
  drill-downs per open.
  Commit: [50c1185d3](https://github.com/ActivityWatch/activitywatch-slop/commit/50c1185d32f4c160b7fab832b20b4f20fb10839d). `live`
- **exp(timeline): timeline performance and rewrite.** `idea`
- **exp(cmdk): a Cmd-K palette** for navigation and queries. `idea`
- **exp(cateditor): a category editor** with live match preview and switchable
  rule sets. `idea`
- **Postponed:** rewriting the webui in React/shadcn, driven by Lovable.
