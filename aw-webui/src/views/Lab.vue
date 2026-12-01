<template lang="pug">
div
  h3.mb-1 Lab
  p.text-muted.mb-3
    | Slop experiments. Usage covers the last {{ days }} days and comes from the local telemetry bucket
    |  #[router-link(v-if="bucketId" :to="'/buckets/' + bucketId") {{ bucketId }}].

  b-alert(v-if="notSlop" show variant="warning")
    | This server is not a slop server, so no telemetry is recorded.
  b-alert(v-if="error" show variant="danger") {{ error }}

  div.table-responsive
    table.table.table-sm.table-hover.mb-0
      thead
        tr
          th Experiment
          th Status
          th On
          th.text-right Opens
          th.text-right Actions
          th Last used
          th Per day
      tbody
        tr(v-for="row in rows" :key="row.id" :data-testid="'lab-' + row.id")
          td
            div.font-weight-bold {{ row.name }}
            small.text-muted {{ row.description }}
          td
            b-badge(:variant="row.status === 'live' ? 'success' : 'secondary'") {{ row.status }}
          td
            b-form-checkbox(
              switch
              :checked="row.enabled"
              :disabled="saving"
              :aria-label="'Enable ' + row.name"
              :data-testid="'lab-toggle-' + row.id"
              @change="toggle(row.id, $event)"
            )
          td.text-right {{ row.usage.opens }}
          td.text-right {{ row.usage.actions }}
          td.text-nowrap
            span(v-if="row.usage.lastUsed" :title="row.usage.lastUsed.toLocaleString()") {{ ago(row.usage.lastUsed) }}
            span.text-muted(v-else) never
          td
            svg(:width="days * 4" height="24" role="img" :aria-label="'Uses per day for ' + row.name")
              rect(
                v-for="(bar, i) in row.bars"
                :key="i"
                :x="i * 4"
                :y="24 - bar"
                width="3"
                :height="bar"
                fill="currentColor"
              )
</template>

<script lang="ts">
import moment from 'moment';

import { useSettingsStore } from '~/stores/settings';
import { getClient } from '~/util/awclient';
import { EXPERIMENTS, isExperimentEnabled } from '~/util/experiments';
import {
  emptyUsage,
  flush,
  getTelemetryBucketId,
  summarizeUsage,
  trackExperiment,
} from '~/util/telemetry';

const DAYS = 30;

export default {
  name: 'Lab',
  data() {
    return {
      days: DAYS,
      usage: {},
      bucketId: null,
      notSlop: false,
      error: null,
      saving: false,
    };
  },
  computed: {
    rows() {
      const flags = useSettingsStore().experiments;
      return EXPERIMENTS.map(experiment => {
        const usage = this.usage[experiment.id] || emptyUsage(DAYS);
        const max = Math.max(1, ...usage.daily);
        return {
          ...experiment,
          enabled: isExperimentEnabled(flags, experiment.id),
          usage,
          // A day with any use stays visible next to a much busier one.
          bars: usage.daily.map(n => (n ? Math.max(2, Math.round((n / max) * 24)) : 0)),
        };
      });
    },
  },
  async mounted() {
    await useSettingsStore().ensureLoaded();
    await this.loadUsage();
  },
  methods: {
    ago(date: Date) {
      return moment(date).fromNow();
    },
    async loadUsage() {
      try {
        this.error = null;
        const id = await getTelemetryBucketId();
        if (id === null) {
          this.notSlop = true;
          return;
        }
        // Include what was just tracked, such as this page being opened.
        await flush();
        const buckets = await getClient().getBuckets();
        if (!(id in buckets)) return;
        this.bucketId = id;
        const events = await getClient().getEvents(id, {
          start: moment()
            .startOf('day')
            .subtract(DAYS - 1, 'days')
            .toDate(),
          limit: -1,
        });
        this.usage = summarizeUsage(events as any, new Date(), DAYS);
      } catch (e) {
        console.error(e);
        this.error = 'Unable to load experiment usage from the server.';
      }
    },
    async toggle(id: string, enabled: boolean) {
      this.saving = true;
      try {
        // Switching telemetry itself off must be recorded before it takes effect,
        // and switching it on only after: events are dropped while it is off.
        const record = () => trackExperiment('telemetry', 'toggle', { target: id, enabled });
        if (!enabled) {
          record();
          await flush();
        }
        await useSettingsStore().setExperiment(id, enabled);
        if (enabled) record();
        await this.loadUsage();
      } catch (e) {
        console.error(e);
        this.error = 'Unable to save the setting. Please retry.';
      } finally {
        this.saving = false;
      }
    },
  },
};
</script>
