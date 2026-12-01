// exp(telemetry): local product analytics. Events are written as AW events into a
// bucket on the slop server this webui is served by. Nothing here talks to any
// other host, and aw-sync skips buckets of this type.

import moment from 'moment';
import type VueRouter from 'vue-router';

import { useSettingsStore } from '~/stores/settings';
import { getClient } from '~/util/awclient';
import { isExperimentEnabled } from '~/util/experiments';

export const TELEMETRY_BUCKET_PREFIX = 'aw-slop-telemetry_';
export const TELEMETRY_BUCKET_TYPE = 'slop.telemetry';
const FLUSH_DELAY_MS = 5000;
const MAX_QUEUED = 500;

export type TelemetryEventType = 'page_view' | 'action' | 'experiment_used';

export interface TelemetryEvent {
  timestamp: Date | string;
  duration: number;
  data: {
    event: TelemetryEventType;
    experiment?: string;
    kind?: 'open' | 'action';
    [prop: string]: unknown;
  };
}

let queue: TelemetryEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;
let bucket: Promise<string | null> | null = null;

function enabled(): boolean {
  return isExperimentEnabled(useSettingsStore().experiments, 'telemetry');
}

function schedule(): void {
  if (timer !== null) return;
  timer = setTimeout(() => {
    timer = null;
    flush();
  }, FLUSH_DELAY_MS);
}

/** Queue an event. Never throws and never blocks the UI. */
export function track(event: TelemetryEventType, props: Record<string, unknown> = {}): void {
  try {
    // Before settings have loaded we don't know the choice: queue, decide on flush.
    if (useSettingsStore().loaded && !enabled()) return;
    queue.push({ timestamp: new Date(), duration: 0, data: { ...props, event } });
    if (queue.length > MAX_QUEUED) queue = queue.slice(-MAX_QUEUED);
    schedule();
  } catch (e) {
    console.warn('telemetry: could not track event', e);
  }
}

export function trackExperiment(
  experiment: string,
  name: string,
  props: Record<string, unknown> = {},
  kind: 'open' | 'action' = 'action'
): void {
  track('experiment_used', { ...props, experiment, name, kind });
}

/**
 * The telemetry bucket for this server, or null when the server is not a slop
 * server: telemetry must never be written into a standard install's data.
 */
export async function getTelemetryBucketId(): Promise<string | null> {
  const info = (await getClient().getInfo()) as { hostname: string; profile?: string };
  if (info.profile !== 'slop') return null;
  return TELEMETRY_BUCKET_PREFIX + info.hostname;
}

async function ensureBucket(): Promise<string | null> {
  const id = await getTelemetryBucketId();
  if (id === null) return null;
  // Hostname 'unknown', like the stopwatch bucket: this is not a tracked device,
  // so it must not show up in the device menus and host pickers.
  await getClient().ensureBucket(id, TELEMETRY_BUCKET_TYPE, 'unknown');
  return id;
}

async function write(): Promise<void> {
  let batch: TelemetryEvent[] = [];
  try {
    await useSettingsStore().ensureLoaded();
    if (!enabled()) {
      queue = [];
      return;
    }
    bucket = bucket || ensureBucket();
    const id = await bucket;
    if (id === null) {
      queue = [];
      return;
    }
    batch = queue.splice(0);
    await getClient().insertEvents(id, batch as any);
  } catch (e) {
    // Keep the events; the next track() schedules another attempt. Re-ensure the
    // bucket then, in case it was deleted.
    console.warn('telemetry: flush failed', e);
    queue = batch.concat(queue).slice(-MAX_QUEUED);
    bucket = null;
  }
}

/** Write queued events now. Resolves once they are written (or dropped). */
export async function flush(): Promise<void> {
  while (inflight) await inflight;
  if (queue.length === 0) return;
  inflight = write().finally(() => {
    inflight = null;
  });
  await inflight;
}

/** Test hook: drop all module state. */
export function resetTelemetry(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  queue = [];
  inflight = null;
  bucket = null;
}

/** Automatic page_view events, plus an `open` for routes tagged with an experiment. */
export function installTelemetry(router: VueRouter): void {
  router.afterEach((to, from) => {
    // Query-string changes (filters, options) are not a new page.
    if (to.path === from.path && from.matched.length > 0) return;
    // The route pattern, not the path: no hostnames, dates or bucket ids.
    const route = to.matched.length ? to.matched[to.matched.length - 1].path || '/' : '/';
    track('page_view', { route });

    const experiment = to.matched.map(r => r.meta?.experiment).find(Boolean);
    if (experiment && !from.matched.some(r => r.meta?.experiment === experiment)) {
      trackExperiment(experiment, 'open', {}, 'open');
    }
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
}

export interface ExperimentUsage {
  opens: number;
  actions: number;
  lastUsed: Date | null;
  /** Uses per day, oldest first; the last entry is today. */
  daily: number[];
}

export function emptyUsage(days: number): ExperimentUsage {
  return { opens: 0, actions: 0, lastUsed: null, daily: new Array(days).fill(0) };
}

export function summarizeUsage(
  events: TelemetryEvent[],
  now: Date = new Date(),
  days = 30
): Record<string, ExperimentUsage> {
  const today = moment(now).startOf('day');
  const result: Record<string, ExperimentUsage> = {};
  for (const e of events) {
    const { event, experiment, kind } = e.data;
    if (event !== 'experiment_used' || !experiment) continue;
    const when = new Date(e.timestamp);
    const age = today.diff(moment(when).startOf('day'), 'days');
    if (age < 0 || age >= days) continue;
    const usage = (result[experiment] = result[experiment] || emptyUsage(days));
    if (kind === 'open') usage.opens += 1;
    else usage.actions += 1;
    usage.daily[days - 1 - age] += 1;
    if (usage.lastUsed === null || when > usage.lastUsed) usage.lastUsed = when;
  }
  return result;
}
