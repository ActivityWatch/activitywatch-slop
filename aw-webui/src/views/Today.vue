<template lang="pug">
div.today
  div.d-flex.align-items-baseline.flex-wrap.mb-2
    h3.mb-0.mr-3 Today
    span.text-monospace.text-muted.mr-3 {{ date }}
    b-form-select.w-auto(
      v-if="hosts.length > 1"
      v-model="host"
      :options="hosts"
      size="sm"
      data-testid="today-host"
    )
    span.text-monospace.text-muted(v-else) {{ host }}

  b-alert(v-if="error" show variant="danger") {{ error }}
  div.text-muted(v-else-if="!host") No devices with data yet.

  template(v-else)
    div.d-flex.align-items-baseline.mb-2
      a.today-active.text-monospace.mr-2(
        href="#"
        data-testid="today-active"
        @click.prevent="drill('active')"
      ) {{ activeDuration | friendlyduration }}
      span.text-muted active
      span.text-muted.ml-auto(v-if="loading") loading…

    svg.today-strip.mb-3(
      viewBox="0 0 1000 16"
      preserveAspectRatio="none"
      width="100%"
      height="16"
      role="img"
      aria-label="Active time across the day"
      data-testid="today-strip"
      @click="drill('timeline', '/timeline')"
    )
      rect(x="0" y="0" width="1000" height="16" class="today-strip-bg")
      rect(
        v-for="(seg, i) in strip"
        :key="i"
        :x="seg.x"
        y="0"
        :width="seg.w"
        height="16"
        fill="currentColor"
      )

    div.row
      div.col-md-6.col-xl-3(v-for="section in sections" :key="section.id")
        table.table.table-sm.table-hover.mb-3(:data-testid="'today-' + section.id")
          thead
            tr
              th {{ section.title }}
              th.text-right
          tbody
            tr(v-if="!section.rows.length")
              td.text-muted(colspan="2") none
            tr.today-row(
              v-for="row in section.rows"
              :key="row.key"
              @click="drill(section.id, row.query)"
            )
              td.text-truncate.today-name(:title="row.label") {{ row.label }}
              td.text-right.text-monospace.text-nowrap {{ row.duration | friendlyduration }}
</template>

<script lang="ts">
import moment from 'moment';

import { useActivityStore } from '~/stores/activity';
import { useBucketsStore } from '~/stores/buckets';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import { formatHostParam } from '~/util/multidevice';
import { trackExperiment } from '~/util/telemetry';
import { get_today_with_offset } from '~/util/time';
import { dateToTimeperiod, timeperiodEnd } from '~/util/timeperiod';

const TOP = 8;

interface Row {
  key: string;
  label: string;
  duration: number;
  query?: Record<string, string>;
}

function rows(events, label: (e) => string, query?: (e) => Record<string, string>): Row[] {
  return (events || []).slice(0, TOP).map((e, i) => ({
    key: `${i}-${label(e)}`,
    label: label(e),
    duration: e.duration,
    query: query ? query(e) : undefined,
  }));
}

export default {
  name: 'Today',
  data() {
    return {
      activityStore: useActivityStore(),
      bucketsStore: useBucketsStore(),
      serverStore: useServerStore(),
      settingsStore: useSettingsStore(),
      selectedHost: null as string | null,
      loading: false,
      error: null as string | null,
      generation: 0,
    };
  },
  computed: {
    date(): string {
      return get_today_with_offset(this.settingsStore.startOfDay);
    },
    hosts(): string[] {
      return this.bucketsStore.hosts;
    },
    host: {
      get(): string | null {
        if (this.selectedHost) return this.selectedHost;
        const own = this.serverStore.info?.hostname;
        if (own && this.hosts.includes(own)) return own;
        return this.hosts[0] || null;
      },
      set(value: string) {
        this.selectedHost = value;
      },
    },
    timeperiod() {
      return dateToTimeperiod(this.date, this.settingsStore.startOfDay);
    },
    activeDuration(): number {
      return this.activityStore.active.duration || 0;
    },
    strip(): { x: number; w: number }[] {
      const start = moment(this.timeperiod.start).valueOf();
      const span = timeperiodEnd(this.timeperiod).valueOf() - start;
      return (this.activityStore.active.events || []).map(e => {
        const from = moment(e.timestamp).valueOf() - start;
        return {
          x: Math.max(0, (from / span) * 1000),
          w: Math.max(0.5, ((e.duration * 1000) / span) * 1000),
        };
      });
    },
    sections() {
      const s = this.activityStore;
      return [
        { id: 'apps', title: 'Apps', rows: rows(s.window.top_apps, e => e.data.app) },
        { id: 'titles', title: 'Titles', rows: rows(s.window.top_titles, e => e.data.title) },
        { id: 'domains', title: 'Domains', rows: rows(s.browser.top_domains, e => e.data.$domain) },
        {
          id: 'categories',
          title: 'Categories',
          rows: rows(
            s.category.top,
            e => e.data.$category.join(' > '),
            e => ({ category: e.data.$category.join('>') })
          ),
        },
      ];
    },
  },
  watch: {
    host() {
      this.load();
    },
  },
  async mounted() {
    await Promise.all([
      this.settingsStore.ensureLoaded(),
      this.bucketsStore.ensureLoaded(),
      this.serverStore.getInfo(),
    ]);
    await this.load();
  },
  methods: {
    async load() {
      if (!this.host) return;
      const generation = ++this.generation;
      this.loading = true;
      this.error = null;
      try {
        // The Activity view's defaults, so "active" matches its "Time active".
        await this.activityStore.ensure_loaded({
          timeperiod: this.timeperiod,
          host: formatHostParam([this.host]),
          force: true,
          filter_afk: true,
          include_audible: true,
          include_stopwatch: true,
          include_category_history: false,
          filter_categories: null,
          always_active_pattern: this.settingsStore.always_active_pattern,
          skip_active_history: true,
        });
      } catch (e) {
        if (e.message !== 'canceled' && generation === this.generation) this.error = e.message;
      } finally {
        if (generation === this.generation) this.loading = false;
      }
    },
    // Opens the existing view for this host and day. Telemetry carries only the
    // section name, never hostnames, titles or URLs.
    drill(section: string, target?: string | Record<string, string>) {
      trackExperiment('today', 'drilldown', { target: section });
      const path =
        typeof target === 'string'
          ? target
          : `/activity/${formatHostParam([this.host])}/day/${this.date}/view/`;
      const query = typeof target === 'object' ? target : undefined;
      this.$router.push({ path, query });
    },
  },
};
</script>

<style scoped lang="scss">
.today-strip {
  cursor: pointer;
  color: #3d8bfd;
}
.today-strip-bg {
  fill: rgba(127, 127, 127, 0.12);
}
.today-active {
  font-size: 1.6rem;
  font-weight: bold;
}
.today-row {
  cursor: pointer;
}
.today-name {
  max-width: 14rem;
}
</style>
