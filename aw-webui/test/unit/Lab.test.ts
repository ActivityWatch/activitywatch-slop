import { createLocalVue, shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

import Lab from '~/views/Lab.vue';
import { flush, resetTelemetry } from '~/util/telemetry';

const server: Record<string, any> = {};
const mockClient = {
  getInfo: jest.fn(async () => ({ hostname: 'host', profile: 'slop' })),
  ensureBucket: jest.fn(),
  insertEvents: jest.fn(),
  getBuckets: jest.fn(async () => ({})),
  get_settings: jest.fn(async () => ({ ...server })),
  req: {
    post: jest.fn(async (url: string, value: any) => {
      server[url.replace('/0/settings/', '')] = JSON.parse(JSON.stringify(value));
    }),
    defaults: {},
  },
};
jest.mock('~/util/awclient', () => ({ getClient: () => mockClient }));

test('Lab records switching telemetry off and back on', async () => {
  resetTelemetry();
  setActivePinia(createPinia());
  const wrapper = shallowMount(Lab, { localVue: createLocalVue(), stubs: ['router-link'] });
  const toggle = (enabled: boolean) => (wrapper.vm as any).toggle('telemetry', enabled);

  await toggle(false);
  await toggle(true);
  await flush();

  const recorded = mockClient.insertEvents.mock.calls.flatMap(c => c[1].map(e => e.data.enabled));
  expect(recorded).toEqual([false, true]);
  expect(server.experiments).toEqual({ telemetry: true });
  wrapper.destroy();
});
