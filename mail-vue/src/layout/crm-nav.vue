<template>
  <div class="crm-nav">
    <div class="crm-nav-label">Workspace</div>
    <button
      v-for="item in links"
      :key="item.id"
      class="crm-link"
      :class="{ 'is-active': isActive(item) }"
      type="button"
      :aria-current="isActive(item) ? 'page' : undefined"
      @click="open(item)"
    >
      <Icon :icon="item.icon" width="17" height="17" />
      <span class="crm-link-text">{{ item.label }}</span>
    </button>

  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import router from '@/router/index.js'
import { useUiStore } from '@/store/ui.js'
import { hasPerm } from '@/perm/perm.js'

const emit = defineEmits(['navigate'])
const route = useRoute()
const uiStore = useUiStore()
const links = computed(() => [
  { id: 'overview', label: 'Overview', icon: 'solar:widget-2-line-duotone', routeName: 'crm-overview' },
  { id: 'contacts', label: 'People', icon: 'fluent:people-community-20-regular', routeName: 'crm-contacts', permission: 'contacts:query' },
  { id: 'leads', label: 'Leads', icon: 'fluent:arrow-trending-20-regular', routeName: 'crm-leads', permission: 'leads:query' },
  { id: 'deals', label: 'Opportunities', icon: 'fluent:briefcase-20-regular', routeName: 'crm-deals', permission: 'deals:query' },
  { id: 'followups', label: 'Follow-ups', icon: 'fluent:calendar-checkmark-20-regular', routeName: 'crm-followups', permission: 'leads:query' },
  { id: 'social', label: 'Social Plan', icon: 'fluent:calendar-edit-20-regular', routeName: 'social-content', permission: 'social-content:query' },
  { id: 'activities', label: 'Logs', icon: 'fluent:history-20-regular', routeName: 'crm-activities', permission: 'activities:query' },
].filter(item => !item.permission || hasPerm(item.permission)))

function isActive(item) {
  return route.name === item.routeName
}

function open(item) {
  router.push({ name: item.routeName })
  if (window.innerWidth < 700) uiStore.asideShow = false
  emit('navigate')
}
</script>

<style scoped>
.crm-nav {
  display: grid;
  gap: 1px;
}

.crm-nav-label {
  padding: 6px 9px 4px;
  color: var(--hq-muted);
  font-size: 11px;
  font-weight: 600;
}

.crm-link {
  display: flex;
  min-width: 0;
  min-height: 32px;
  align-items: center;
  gap: 9px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--hq-text-secondary);
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.crm-link:hover {
  background: var(--hq-hover);
  color: var(--hq-text);
}

.crm-link.is-active {
  background: var(--hq-selected);
  color: var(--hq-accent-strong);
  font-weight: 600;
}

.crm-link-text {
  min-width: 0;
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crm-link:focus-visible {
  outline: 2px solid var(--hq-focus);
  outline-offset: 2px;
}
</style>
