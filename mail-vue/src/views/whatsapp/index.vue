<template>
  <main class="wa-page">
    <header class="wa-header">
      <div>
        <span class="eyebrow">Company channel</span>
        <h1>WhatsApp</h1>
        <p>One XPass number, shared responsibly by the team.</p>
      </div>
      <div class="connection" :class="status.configured ? 'online' : 'offline'">
        <i />{{ status.configured ? 'Connected' : 'Setup required' }}
      </div>
    </header>

    <section v-if="!status.configured" class="setup-card">
      <Icon icon="fluent:plug-disconnected-20-regular" width="24" />
      <div>
        <strong>Connect the XPass WhatsApp Business number</strong>
        <p>The inbox is ready. Meta Cloud API credentials must be added to the deployment before messages can send or arrive.</p>
        <small v-if="status.webhookUrl">Webhook: {{ status.webhookUrl }}</small>
      </div>
    </section>

    <section class="inbox-shell" :class="{'has-active': active}">
      <aside class="conversation-pane">
        <div class="pane-title">
          <div><strong>Conversations</strong><span>{{ total }} matching</span></div>
          <el-button circle :loading="loading" aria-label="Refresh conversations" @click="load">
            <Icon icon="fluent:arrow-clockwise-20-regular" />
          </el-button>
        </div>

        <div class="conversation-filters">
          <el-input v-model="filters.q" clearable placeholder="Search name, number or message" @input="queueSearch">
            <template #prefix><Icon icon="fluent:search-20-regular" /></template>
          </el-input>
          <div class="filter-row" role="group" aria-label="Conversation filters">
            <button :class="{active: !filters.status}" @click="setFilter('status', '')">All</button>
            <button :class="{active: filters.status === 'open'}" @click="setFilter('status', 'open')">Open</button>
            <button :class="{active: filters.status === 'closed'}" @click="setFilter('status', 'closed')">Closed</button>
            <button :class="{active: filters.assigned === 'me'}" @click="setFilter('assigned', filters.assigned === 'me' ? '' : 'me')">Mine</button>
            <button :class="{active: filters.assigned === 'unassigned'}" @click="setFilter('assigned', filters.assigned === 'unassigned' ? '' : 'unassigned')">Unassigned</button>
          </div>
        </div>

        <div v-if="!loading && !conversations.length" class="empty">
          <Icon icon="fluent:chat-empty-20-regular" width="30" />
          <strong>No matching conversations</strong>
          <span>New incoming messages appear here for everyone with WhatsApp access.</span>
        </div>

        <button
          v-for="item in conversations"
          :key="item.id"
          class="conversation"
          :class="{active: active?.id === item.id}"
          @click="open(item)"
        >
          <span class="avatar">{{ initials(item.contact_name || item.contact_phone) }}</span>
          <span class="conversation-copy">
            <span class="conversation-name"><strong>{{ item.contact_name || item.contact_phone || 'Unknown contact' }}</strong><em v-if="item.status === 'closed'">Closed</em></span>
            <span>{{ item.last_message || 'No message preview' }}</span>
            <small v-if="item.assignee_name || item.crm_contact_name">
              {{ item.assignee_name ? `Assigned to ${item.assignee_name}` : 'Unassigned' }}
              <template v-if="item.crm_contact_name"> · CRM: {{ item.crm_contact_name }}</template>
            </small>
          </span>
          <span class="conversation-meta"><time>{{ shortTime(item.last_message_at) }}</time><b v-if="item.unread_count">{{ item.unread_count }}</b></span>
        </button>
      </aside>

      <article class="message-pane">
        <template v-if="active">
          <header class="thread-head">
            <el-button class="back" text aria-label="Back to conversations" @click="closeThread">
              <Icon icon="fluent:chevron-left-20-regular" />
            </el-button>
            <span class="avatar">{{ initials(active.contact_name || active.contact_phone) }}</span>
            <div class="thread-identity">
              <strong>{{ active.contact_name || active.contact_phone }}</strong>
              <span>+{{ String(active.contact_phone || '').replace(/^\+/, '') }}</span>
            </div>
            <div class="thread-actions">
              <el-button v-if="active.crm_contact_id && hasPerm('contacts:query')" text @click="openCrmContact">
                <Icon icon="fluent:person-link-20-regular" /> CRM
              </el-button>
              <el-select
                v-if="hasPerm('whatsapp:assign')"
                v-model="active.assigned_to"
                class="assignee-select"
                clearable
                filterable
                placeholder="Assign"
                :loading="assigneesLoading"
                @change="assignConversation"
              >
                <el-option v-for="member in assignees" :key="member.user_id" :label="member.display_name || member.email" :value="member.user_id" />
              </el-select>
              <el-button v-if="hasPerm('whatsapp:manage')" @click="toggleState">
                {{ active.status === 'closed' ? 'Reopen' : 'Close' }}
              </el-button>
            </div>
          </header>

          <div v-if="active.tags?.length" class="thread-tags">
            <span v-for="tag in active.tags" :key="tag">{{ tag }}</span>
          </div>

          <div ref="messageBox" class="messages">
            <div v-if="messageLoading" class="loading-copy">Loading conversation…</div>
            <div v-for="message in messages" :key="message.id" class="bubble-row" :class="message.direction">
              <div class="bubble">
                <p>{{ message.body }}</p>
                <span>{{ shortTime(message.create_time) }}<em v-if="message.direction === 'outbound'"> · {{ message.delivery_status }}</em></span>
              </div>
            </div>
          </div>

          <form v-if="hasPerm('whatsapp:send')" class="composer" @submit.prevent="send">
            <el-input
              v-model="draft"
              type="textarea"
              :autosize="{minRows: 1, maxRows: 5}"
              maxlength="4096"
              placeholder="Write a message…"
              @keydown.enter.exact.prevent="send"
            />
            <el-button type="primary" native-type="submit" :disabled="!status.configured || !draft.trim()" :loading="sending" aria-label="Send WhatsApp message">
              <Icon icon="fluent:send-20-filled" />
            </el-button>
          </form>
          <div v-else class="read-only-note">You can read this inbox. Sending requires the WhatsApp send permission.</div>
        </template>
        <div v-else class="thread-empty">
          <Icon icon="fluent:chat-20-regular" width="36" />
          <strong>Select a conversation</strong>
          <span>Messages are shared with every authorised XPass teammate.</span>
        </div>
      </article>
    </section>
  </main>
</template>

<script setup>
import {nextTick, onMounted, onUnmounted, reactive, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {Icon} from '@iconify/vue'
import {ElMessage} from 'element-plus'
import {hasPerm} from '@/perm/perm.js'
import {
  whatsappAssign,
  whatsappAssignees,
  whatsappConversations,
  whatsappMessages,
  whatsappSend,
  whatsappSetState,
  whatsappStatus
} from '@/request/whatsapp.js'

const route = useRoute()
const router = useRouter()
const status = ref({configured: false})
const conversations = ref([])
const total = ref(0)
const active = ref(null)
const messages = ref([])
const draft = ref('')
const loading = ref(false)
const messageLoading = ref(false)
const sending = ref(false)
const messageBox = ref(null)
const assignees = ref([])
const assigneesLoading = ref(false)
const filters = reactive({q: '', status: 'open', assigned: ''})
let searchTimer

const initials = value => String(value || '?').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
const shortTime = value => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString() === new Date().toLocaleDateString()
    ? date.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
    : date.toLocaleDateString([], {month: 'short', day: 'numeric'})
}

async function load() {
  loading.value = true
  try {
    const [connection, data] = await Promise.all([whatsappStatus(), whatsappConversations(filters)])
    status.value = connection
    conversations.value = data.list || []
    total.value = data.total || 0
    if (active.value) {
      const refreshed = conversations.value.find(item => item.id === active.value.id)
      if (refreshed) active.value = {...active.value, ...refreshed}
    }
  } catch (error) {
    ElMessage({type: 'error', message: error.message || 'Could not load WhatsApp.'})
  } finally {
    loading.value = false
  }
}

async function loadAssignees() {
  if (!hasPerm('whatsapp:assign') || assignees.value.length) return
  assigneesLoading.value = true
  try { assignees.value = await whatsappAssignees() || [] }
  finally { assigneesLoading.value = false }
}

async function open(item) {
  active.value = item
  messageLoading.value = true
  try {
    const data = await whatsappMessages(item.id)
    active.value = data.conversation || item
    messages.value = data.list || []
    const found = conversations.value.find(value => value.id === item.id)
    if (found) found.unread_count = 0
    router.replace({query: {...route.query, conversation: item.id}}).catch(() => {})
    await loadAssignees()
    await nextTick()
    messageBox.value?.scrollTo({top: messageBox.value.scrollHeight})
  } catch (error) {
    ElMessage({type: 'error', message: error.message || 'Could not open this conversation.'})
  } finally {
    messageLoading.value = false
  }
}

function closeThread() {
  active.value = null
  messages.value = []
  const query = {...route.query}
  delete query.conversation
  router.replace({query}).catch(() => {})
}

async function send() {
  const text = draft.value.trim()
  if (!text || sending.value || !active.value) return
  sending.value = true
  try {
    await whatsappSend({conversation_id: active.value.id, message: text, human_approved: true})
    draft.value = ''
    await open(active.value)
    await load()
  } catch (error) {
    ElMessage({type: 'error', message: error.message || 'Message could not be sent.'})
  } finally {
    sending.value = false
  }
}

async function assignConversation(value) {
  const previous = conversations.value.find(item => item.id === active.value.id)?.assigned_to ?? null
  try {
    active.value = await whatsappAssign(active.value.id, value ?? null)
    await load()
    ElMessage({type: 'success', message: value ? 'Conversation assigned.' : 'Conversation unassigned.'})
  } catch (error) {
    active.value.assigned_to = previous
    ElMessage({type: 'error', message: error.message || 'Could not change the assignee.'})
  }
}

async function toggleState() {
  const next = active.value.status === 'closed' ? 'open' : 'closed'
  try {
    active.value = await whatsappSetState(active.value.id, next)
    await load()
    ElMessage({type: 'success', message: next === 'closed' ? 'Conversation closed.' : 'Conversation reopened.'})
  } catch (error) {
    ElMessage({type: 'error', message: error.message || 'Could not change the conversation state.'})
  }
}

function openCrmContact() {
  if (active.value?.crm_contact_id) router.push({name: 'crm-contact', params: {id: active.value.crm_contact_id}})
}

function setFilter(key, value) {
  filters[key] = value
  closeThread()
  load()
}

function queueSearch() {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => load(), 280)
}

function onWhatsAppArrived(event) {
  load().then(() => {
    if (active.value && Number(event.detail?.conversationId) === Number(active.value.id)) open(active.value)
  })
}

onMounted(async () => {
  await load()
  const requested = Number(route.query.conversation)
  const target = requested ? (conversations.value.find(item => Number(item.id) === requested) || {id: requested}) : null
  if (target) await open(target)
  window.addEventListener('whatsapp:arrived', onWhatsAppArrived)
})

onUnmounted(() => {
  window.clearTimeout(searchTimer)
  window.removeEventListener('whatsapp:arrived', onWhatsAppArrived)
})
</script>

<style scoped>
.wa-page{height:100%;overflow:auto;padding:24px clamp(16px,3vw,38px) 32px;color:var(--hq-text);background:var(--hq-page)}
.wa-header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;max-width:1440px;margin:0 auto 16px}.eyebrow{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--hq-muted)}h1{margin:4px 0 3px;font-size:28px;letter-spacing:-.04em}.wa-header p{margin:0;color:var(--hq-muted);font-size:13px}.connection{display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--hq-border);border-radius:999px;font-size:11px}.connection i{width:7px;height:7px;border-radius:50%}.connection.online i{background:#24c875;box-shadow:0 0 12px #24c875}.connection.offline i{background:#e9a23b}.setup-card{display:flex;gap:12px;max-width:1440px;margin:0 auto 14px;padding:14px 16px;border:1px solid rgba(233,162,59,.3);border-radius:12px;background:rgba(233,162,59,.06)}.setup-card strong{display:block;font-size:13px}.setup-card p{margin:4px 0;color:var(--hq-muted);font-size:12px;line-height:1.5}.setup-card small{color:var(--hq-text-secondary);overflow-wrap:anywhere}
.inbox-shell{display:grid;grid-template-columns:minmax(300px,390px) minmax(0,1fr);height:min(760px,calc(100dvh - 180px));min-height:480px;max-width:1440px;margin:auto;overflow:hidden;border:1px solid var(--hq-border);border-radius:14px;background:var(--hq-surface)}.conversation-pane{min-width:0;overflow:auto;border-right:1px solid var(--hq-border)}.pane-title{position:sticky;top:0;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:13px 15px;border-bottom:1px solid var(--hq-border);background:rgba(18,15,13,.97)}.pane-title div{display:grid;gap:2px}.pane-title strong{font-size:13px}.pane-title span{font-size:10px;color:var(--hq-muted)}
.conversation-filters{position:sticky;top:58px;z-index:2;display:grid;gap:8px;padding:10px 12px;border-bottom:1px solid var(--hq-border);background:rgba(18,15,13,.97)}.filter-row{display:flex;gap:5px;overflow:auto;padding-bottom:1px}.filter-row button{min-height:30px;padding:0 9px;border:1px solid var(--hq-border);border-radius:999px;background:transparent;color:var(--hq-muted);font-size:10px;white-space:nowrap;cursor:pointer}.filter-row button.active{border-color:rgba(255,117,55,.45);background:rgba(255,117,55,.12);color:var(--hq-text)}
.conversation{display:grid;grid-template-columns:40px minmax(0,1fr) auto;width:100%;gap:10px;align-items:center;min-height:74px;padding:13px 14px;border:0;border-bottom:1px solid var(--hq-border);background:transparent;color:inherit;text-align:left;cursor:pointer}.conversation:hover,.conversation.active{background:var(--hq-hover)}.avatar{display:grid;place-items:center;width:40px;height:40px;flex:none;border:1px solid rgba(255,117,55,.2);border-radius:12px;background:rgba(255,100,34,.09);color:#ff8a55;font-size:12px;font-weight:700}.conversation-copy{min-width:0;display:grid;gap:3px}.conversation-copy>span,.conversation-copy>small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.conversation-copy strong{font-size:12.5px}.conversation-copy>span{color:var(--hq-muted);font-size:11px}.conversation-copy small{color:var(--hq-muted);font-size:9px}.conversation-name{display:flex;align-items:center;gap:6px;color:var(--hq-text)!important}.conversation-name em{padding:2px 5px;border-radius:999px;background:var(--hq-hover);color:var(--hq-muted);font-size:8px;font-style:normal;text-transform:uppercase}.conversation-meta{display:grid;justify-items:end;gap:6px}.conversation-meta time{color:var(--hq-muted);font-size:9px}.conversation-meta b{display:grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#25d366;color:#07170d;font-size:9px}
.message-pane{min-width:0;display:flex;flex-direction:column;background:radial-gradient(circle at 80% 0,rgba(37,211,102,.035),transparent 28rem)}.thread-head{display:flex;align-items:center;gap:10px;min-height:64px;padding:10px 16px;border-bottom:1px solid var(--hq-border)}.thread-identity{display:grid;min-width:0}.thread-identity strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}.thread-identity span{color:var(--hq-muted);font-size:10px}.thread-actions{display:flex;align-items:center;justify-content:flex-end;gap:7px;margin-left:auto}.thread-actions :deep(.el-button){margin:0;min-height:36px}.assignee-select{width:170px}.back{display:none}.thread-tags{display:flex;gap:5px;flex-wrap:wrap;padding:7px 16px;border-bottom:1px solid var(--hq-border)}.thread-tags span{padding:3px 7px;border-radius:999px;background:var(--hq-hover);color:var(--hq-muted);font-size:9px}.messages{flex:1;overflow:auto;padding:22px}.bubble-row{display:flex;margin:6px 0}.bubble-row.outbound{justify-content:flex-end}.bubble{max-width:min(620px,78%);padding:9px 11px;border:1px solid var(--hq-border);border-radius:5px 13px 13px;background:var(--hq-elevated)}.outbound .bubble{border-color:rgba(37,211,102,.16);border-radius:13px 5px 13px 13px;background:rgba(37,211,102,.09)}.bubble p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px;line-height:1.5}.bubble span{display:block;margin-top:5px;color:var(--hq-muted);font-size:9px;text-align:right}.bubble em{font-style:normal}.composer{display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:end;gap:9px;padding:12px 14px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--hq-border);background:var(--hq-surface)}.composer :deep(.el-button){width:44px;height:44px;margin:0}.read-only-note{padding:13px 16px calc(13px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--hq-border);color:var(--hq-muted);font-size:11px}.empty,.thread-empty{display:grid;place-items:center;align-content:center;gap:8px;min-height:260px;padding:30px;text-align:center;color:var(--hq-muted)}.empty strong,.thread-empty strong{color:var(--hq-text);font-size:13px}.empty span,.thread-empty span{max-width:260px;font-size:11px;line-height:1.5}.thread-empty{height:100%}.loading-copy{text-align:center;color:var(--hq-muted);font-size:11px}
@media(max-width:700px){.wa-page{padding:14px 10px max(16px,env(safe-area-inset-bottom,0px))}.wa-header{align-items:center}.wa-header h1{font-size:23px}.wa-header p{font-size:11px}.connection{flex:0 0 auto;font-size:10px}.setup-card{padding:12px}.inbox-shell{display:block;height:calc(100dvh - 142px);min-height:420px;border-radius:12px}.message-pane{display:none;height:100%}.inbox-shell.has-active .conversation-pane{display:none}.inbox-shell.has-active .message-pane{display:flex}.conversation-pane{height:100%;border-right:0}.pane-title{min-height:54px}.conversation-filters{top:54px}.conversation{min-height:76px;padding:12px}.thread-head{min-height:64px;padding:8px 9px}.back{display:inline-flex;min-width:44px;min-height:44px}.thread-actions{gap:4px}.thread-actions :deep(.el-button){min-width:44px;max-width:80px;padding:0 8px}.assignee-select{width:112px}.messages{padding:14px 10px}.bubble{max-width:86%}.composer{position:sticky;bottom:0}.setup-card~.inbox-shell{height:calc(100dvh - 255px)}}
@media(max-width:430px){.wa-header p{display:none}.thread-head>.avatar{display:none}.thread-actions :deep(.el-button span){font-size:11px}.assignee-select{width:104px}}
</style>
