import { createLocalVue, shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

import { useActivityStore } from '~/stores/activity';
import { useBucketsStore } from '~/stores/buckets';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import Today from '~/views/Today.vue';
import { flush, resetTelemetry } from '~/util/telemetry';

const mockClient = {
  getInfo: jest.fn(async () => ({ hostname: 'host', profile: 'slop' })),
  ensureBucket: jest.fn(),
  insertEvents: jest.fn(),
  getBuckets: jest.fn(async () => ({})),
  get_settings: jest.fn(async () => ({})),
  req: { post: jest.fn(), defaults: {} },
};
jest.mock('~/util/awclient', () => ({ getClient: () => mockClient }));

const ev = (duration: number, data: Record<string, unknown>) => ({
  timestamp: new Date().toISOString(),
  duration,
  data,
});

async function mountToday() {
  resetTelemetry();
  setActivePinia(createPinia());
  const settings = useSettingsStore();
  settings.ensureLoaded = jest.fn(async () => undefined);
  settings.loaded = true;
  const buckets = useBucketsStore();
  buckets.ensureLoaded = jest.fn(async () => undefined);
  buckets.buckets = [{ id: 'aw-watcher-window_other', hostname: 'other', data: {} }] as any;
  buckets.buckets.push({ id: 'aw-watcher-window_host', hostname: 'host', data: {} } as any);
  const server = useServerStore();
  server.getInfo = jest.fn(async () => undefined);
  server.info = { hostname: 'host' } as any;

  const activity = useActivityStore();
  activity.ensure_loaded = jest.fn(async () => {
    activity.active.duration = 3600;
    activity.window.top_apps = [ev(1800, { app: 'Firefox' })] as any;
    activity.window.top_titles = [ev(900, { title: 'Secret doc' })] as any;
    activity.browser.top_domains = [ev(600, { $domain: 'example.com' })] as any;
    activity.category.top = [ev(1200, { $category: ['Work', 'Programming'] })] as any;
  });

  const push = jest.fn();
  const wrapper = shallowMount(Today, {
    localVue: createLocalVue(),
    stubs: ['b-form-select', 'b-alert'],
    mocks: { $router: { push } },
    filters: { friendlyduration: (s: number) => `${s}s` },
  });
  await flush();
  await wrapper.vm.$nextTick();
  return { wrapper, push, activity };
}

test('Today loads this host with the Activity view defaults and shows the day', async () => {
  const { wrapper, activity } = await mountToday();

  const options = (activity.ensure_loaded as jest.Mock).mock.calls[0][0];
  expect(options.host).toBe('host');
  expect(options.filter_afk).toBe(true);
  expect(options.include_audible).toBe(true);
  expect(options.filter_categories).toBeNull();

  expect(wrapper.find('[data-testid="today-active"]').text()).toBe('3600s');
  expect(wrapper.find('[data-testid="today-apps"]').text()).toContain('Firefox');
  expect(wrapper.find('[data-testid="today-domains"]').text()).toContain('example.com');
  expect(wrapper.find('[data-testid="today-categories"]').text()).toContain('Work > Programming');
  wrapper.destroy();
});

test('a category row drills down to the filtered day and tracks only the section', async () => {
  const { wrapper, push } = await mountToday();
  mockClient.insertEvents.mockClear();

  await wrapper.find('[data-testid="today-categories"] .today-row').trigger('click');
  await wrapper.find('[data-testid="today-titles"] .today-row').trigger('click');
  await flush();

  const date = (wrapper.vm as any).date;
  expect(push).toHaveBeenNthCalledWith(1, {
    path: `/activity/host/day/${date}/view/`,
    query: { category: 'Work>Programming' },
  });
  expect(push).toHaveBeenNthCalledWith(2, {
    path: `/activity/host/day/${date}/view/`,
    query: undefined,
  });

  const events = mockClient.insertEvents.mock.calls.flatMap(c => c[1].map(e => e.data));
  const drills = events.filter(e => e.event === 'experiment_used');
  expect(drills.map(e => e.target)).toEqual(['categories', 'titles']);
  expect(drills.every(e => e.experiment === 'today' && e.kind === 'action')).toBe(true);
  expect(JSON.stringify(drills)).not.toMatch(/Secret doc|host|Programming/);
  wrapper.destroy();
});
