import Vue from 'vue';
import VueRouter from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';

import { useSettingsStore } from '~/stores/settings';
import { isExperimentEnabled } from '~/util/experiments';
import { flush, installTelemetry, resetTelemetry, summarizeUsage, track } from '~/util/telemetry';

const mockClient = {
  getInfo: jest.fn(),
  ensureBucket: jest.fn(),
  insertEvents: jest.fn(),
  get_settings: jest.fn(),
  req: { post: jest.fn(), defaults: {} },
};
jest.mock('~/util/awclient', () => ({ getClient: () => mockClient }));

Vue.use(VueRouter);

const inserted = () => mockClient.insertEvents.mock.calls.flatMap(c => c[1].map(e => e.data));

describe('exp(telemetry)', () => {
  let server: Record<string, any>;

  beforeEach(() => {
    jest.clearAllMocks();
    resetTelemetry();
    setActivePinia(createPinia());
    localStorage.clear();
    server = {};
    mockClient.get_settings.mockImplementation(async () => ({ ...server }));
    mockClient.req.post.mockImplementation(async (url: string, value: any) => {
      server[url.replace('/0/settings/', '')] = JSON.parse(JSON.stringify(value));
    });
    mockClient.getInfo.mockResolvedValue({ hostname: 'host', profile: 'slop' });
    mockClient.ensureBucket.mockResolvedValue(undefined);
    mockClient.insertEvents.mockResolvedValue(undefined);
  });

  afterAll(() => resetTelemetry());

  test('writes a batch into the local telemetry bucket', async () => {
    track('page_view', { route: '/home' });
    track('action', { name: 'x' });
    await flush();

    expect(mockClient.ensureBucket).toHaveBeenCalledWith(
      'aw-slop-telemetry_host',
      'slop.telemetry',
      'unknown'
    );
    expect(mockClient.insertEvents).toHaveBeenCalledTimes(1);
    expect(inserted()).toEqual([
      { event: 'page_view', route: '/home' },
      { event: 'action', name: 'x' },
    ]);
  });

  test('never writes into a server that is not slop', async () => {
    mockClient.getInfo.mockResolvedValue({ hostname: 'host', profile: 'default' });
    track('page_view');
    await flush();
    expect(mockClient.ensureBucket).not.toHaveBeenCalled();
    expect(mockClient.insertEvents).not.toHaveBeenCalled();
  });

  test('drops events when switched off, including ones queued before settings loaded', async () => {
    server.experiments = { telemetry: false };
    track('page_view');
    await flush();
    track('page_view');
    await flush();
    expect(mockClient.insertEvents).not.toHaveBeenCalled();
  });

  test('keeps events when a write fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockClient.insertEvents.mockRejectedValueOnce(new Error('offline'));
    track('page_view', { route: '/a' });
    await flush();
    track('page_view', { route: '/b' });
    await flush();
    expect(mockClient.insertEvents.mock.calls[1][1].map(e => e.data.route)).toEqual(['/a', '/b']);
  });

  test('setExperiment persists only the flag map and applies on reload', async () => {
    const settings = useSettingsStore();
    await settings.setExperiment('telemetry', false);

    expect(mockClient.req.post).toHaveBeenCalledTimes(1);
    expect(server.experiments).toEqual({ telemetry: false });

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.ensureLoaded();
    expect(isExperimentEnabled(reloaded.experiments, 'telemetry')).toBe(false);
  });

  test('setExperiment rolls back when the server rejects it', async () => {
    mockClient.req.post.mockRejectedValue(new Error('nope'));
    const settings = useSettingsStore();
    await expect(settings.setExperiment('telemetry', false)).rejects.toThrow('nope');
    expect(isExperimentEnabled(settings.experiments, 'telemetry')).toBe(true);
  });

  test('routes give page_view with the pattern, and experiment routes an open', async () => {
    const component = { render: h => h('div') };
    const router = new VueRouter({
      mode: 'abstract',
      routes: [
        { path: '/buckets/:id', component },
        { path: '/lab', component, meta: { experiment: 'telemetry' } },
      ],
    });
    installTelemetry(router);

    await router.push('/buckets/aw-watcher-window_secret');
    await router.push('/lab');
    await router.push({ path: '/lab', query: { x: '1' } });
    await flush();

    expect(inserted()).toEqual([
      { event: 'page_view', route: '/buckets/:id' },
      { event: 'page_view', route: '/lab' },
      { event: 'experiment_used', experiment: 'telemetry', name: 'open', kind: 'open' },
    ]);
  });

  test('summarizes opens, actions, last use and a daily series', () => {
    const now = new Date(2026, 11, 1, 12);
    const at = (daysAgo: number, kind: 'open' | 'action') => ({
      timestamp: new Date(2026, 11, 1 - daysAgo, 11),
      duration: 0,
      data: { event: 'experiment_used' as const, experiment: 'x', kind },
    });
    const usage = summarizeUsage(
      [at(2, 'open'), at(0, 'action'), at(0, 'open'), at(45, 'open')],
      now,
      30
    );
    expect(usage.x.opens).toBe(2);
    expect(usage.x.actions).toBe(1);
    expect(usage.x.lastUsed).toEqual(new Date(2026, 11, 1, 11));
    expect(usage.x.daily.slice(-3)).toEqual([1, 0, 2]);
  });
});
