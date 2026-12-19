// The slop experiment registry. To add an experiment: add an entry here, gate the
// feature on `isExperimentEnabled`, set `meta: { experiment: id }` on its route
// (opens are then counted automatically) and call `trackExperiment` for actions.

export type ExperimentStatus = 'idea' | 'wip' | 'live';

export interface Experiment {
  id: string;
  name: string;
  description: string;
  status: ExperimentStatus;
  defaultEnabled: boolean;
}

export const EXPERIMENTS: Experiment[] = [
  {
    id: 'telemetry',
    name: 'Local telemetry',
    description:
      'Logs page views and experiment use into a local aw-slop-telemetry bucket. ' +
      'It stays on this machine. Turning it off stops recording and keeps what was recorded.',
    status: 'live',
    defaultEnabled: true,
  },
  {
    id: 'today',
    name: 'Today',
    description:
      'One dense page for the current day: active time, top apps, titles, domains and ' +
      'categories, and a timeline strip. Every row opens the Activity view for that day.',
    status: 'live',
    defaultEnabled: true,
  },
];

/** Stored flags only hold explicit choices, so a changed default still applies. */
export function isExperimentEnabled(flags: Record<string, boolean>, id: string): boolean {
  const stored = flags?.[id];
  if (typeof stored === 'boolean') return stored;
  return EXPERIMENTS.find(e => e.id === id)?.defaultEnabled ?? false;
}
