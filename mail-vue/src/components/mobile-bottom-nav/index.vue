<template>
  <nav v-if="isMobile" class="mobile-bottom-nav" aria-label="Primary navigation">
    <button
      v-for="item in items"
      :key="item.routeName"
      type="button"
      class="mnav-item"
      :class="{ 'is-active': isActive(item) }"
      :aria-current="isActive(item) ? 'page' : undefined"
      @click="navigate(item)"
    >
      <Icon :icon="item.icon" width="20" height="20" />
      <span class="mnav-label">{{ item.label }}</span>
    </button>
    <button
      type="button"
      class="mnav-item mnav-more"
      :class="{ 'is-active': isMoreActive }"
      :aria-current="isMoreActive ? 'page' : undefined"
      :aria-expanded="uiStore.asideShow"
      aria-controls="workspace-sidebar"
      aria-label="Open all navigation"
      @click="toggleDrawer"
    >
      <Icon icon="fluent:apps-20-regular" width="20" height="20" />
      <span class="mnav-label">More</span>
    </button>
  </nav>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { hasPerm } from '@/perm/perm.js'
import { useUiStore } from '@/store/ui.js'

const route = useRoute()
const router = useRouter()
const uiStore = useUiStore()

const isMobile = ref(window.innerWidth <= 700)

// The phone bar follows the Blueprint's five destinations. Permission-gated
// destinations are omitted rather than exposing an action the member cannot
// open; the full workspace remains available through More.
const PRIMARY = [
  { label: 'Today', routeName: 'overview', icon: 'solar:widget-2-line-duotone', perm: null, match: ['overview'] },
  { label: 'Mail', routeName: 'email', icon: 'hugeicons:mailbox-01', perm: null, match: ['email', 'mail', 'mail-folder', 'content', 'message-detail', 'send', 'draft', 'star'] },
  { label: 'Shared', routeName: 'support-inbox', icon: 'fluent:chat-help-20-regular', perm: 'mailbox:query', match: ['support-inbox', 'mail-shared-inbox'] },
  { label: 'Requests', routeName: 'requests', icon: 'fluent:chat-add-20-regular', perm: 'requests:query', match: ['requests', 'request-detail', 'approvals'] },
]

const items = computed(() => PRIMARY.filter(item => !item.perm || hasPerm(item.perm)))
const isMoreActive = computed(() => !items.value.some(isActive))

function isActive(item) {
  const name = route.name
  if (item.match.includes(name)) return true
  // CRM sub-routes share the crm- prefix
  if (item.routeName === 'crm-overview' && String(name).startsWith('crm-')) return true
  return false
}

function navigate(item) {
  uiStore.asideShow = false
  if (route.name === item.routeName) return
  router.push({ name: item.routeName }).catch(() => {})
}

function toggleDrawer() {
  // Open the full sidebar drawer (the existing mobile aside) so the member
  // can reach everything else without a separate menu system.
  uiStore.asideShow = !uiStore.asideShow
}

function onResize() {
  isMobile.value = window.innerWidth <= 700
}

onMounted(() => window.addEventListener('resize', onResize))
onUnmounted(() => window.removeEventListener('resize', onResize))
</script>

<style scoped>
.mobile-bottom-nav {
  display: none;
}

@media (max-width: 700px) {
  .mobile-bottom-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 90;
    display: flex;
    align-items: stretch;
    justify-content: space-around;
    gap: 2px;
    height: calc(66px + env(safe-area-inset-bottom, 0px));
    padding: 7px 7px calc(7px + env(safe-area-inset-bottom, 0px));
    background: rgba(12, 10, 9, .94);
    border-top: 1px solid var(--hq-border);
    box-shadow: 0 -18px 50px rgba(0, 0, 0, .3);
    backdrop-filter: blur(18px) saturate(140%);
  }
}

.mnav-item {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 2px 0;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--hq-muted, #6b6b6b);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.mnav-item.is-active {
  background: rgba(255, 100, 34, .09);
  color: #ff9362;
}

.mnav-item.is-active .mnav-label {
  font-weight: 650;
}

.mnav-label {
  font-size: 9px;
  font-weight: 600;
  line-height: 1.1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.mnav-more {
  flex: 0 0 auto;
  min-width: 48px;
}
</style>
