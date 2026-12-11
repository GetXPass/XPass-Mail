<template>
  <el-scrollbar class="scheduled-scroll">
    <main class="scheduled-page">
      <header class="scheduled-head">
        <div>
          <span class="scheduled-eyebrow">MAIL / OUTBOX</span>
          <h1>Scheduled</h1>
          <p>Messages waiting to be sent. Open one to edit its content or send time.</p>
        </div>
        <div class="scheduled-actions">
          <el-select v-model="statusFilter" aria-label="Filter scheduled mail" @change="load">
            <el-option label="All messages" value="" />
            <el-option label="Waiting" value="queued" />
            <el-option label="Sent" value="sent" />
            <el-option label="Needs attention" value="failed" />
            <el-option label="Cancelled" value="cancelled" />
          </el-select>
          <el-button text circle icon="refresh" aria-label="Refresh scheduled mail" @click="load" />
        </div>
      </header>

      <section class="scheduled-panel" v-loading="loading">
        <div v-if="error" class="scheduled-empty" role="alert">
          <strong>Scheduled mail could not be loaded</strong>
          <span>{{ error }}</span>
          <el-button type="primary" @click="load">Retry</el-button>
        </div>
        <template v-else-if="rows.length">
          <article v-for="row in rows" :key="row.id" class="scheduled-row">
            <div class="scheduled-time">
              <span>{{ dayLabel(row.scheduled_at) }}</span>
              <strong>{{ timeLabel(row.scheduled_at) }}</strong>
              <small>{{ row.timezone || 'Africa/Nairobi' }}</small>
            </div>
            <div class="scheduled-main">
              <div class="scheduled-title-line">
                <h2>{{ row.subject || '(No subject)' }}</h2>
                <span class="scheduled-status" :class="`is-${row.status}`">{{ statusLabel(row.status) }}</span>
              </div>
              <p>To {{ recipientLabel(row.recipients) }}</p>
              <span v-if="row.last_error" class="scheduled-error">{{ row.last_error }}</span>
            </div>
            <div class="scheduled-row-actions">
              <el-button v-if="canEdit(row)" @click="edit(row)">Edit</el-button>
              <el-button v-if="canEdit(row)" type="danger" plain @click="cancel(row)">Cancel</el-button>
            </div>
          </article>
        </template>
        <div v-else class="scheduled-empty">
          <strong>No scheduled messages</strong>
          <span>Use Schedule send from the composer when a message should leave later.</span>
          <el-button v-perm="'email:send'" type="primary" @click="uiStore.openCompose()">Compose email</el-button>
        </div>
      </section>
    </main>
  </el-scrollbar>
</template>

<script setup>
import {onMounted, onUnmounted, ref} from 'vue'
import {ElMessage} from 'element-plus'
import {emailScheduledGet, emailScheduledList, emailScheduleCancel} from '@/request/email.js'
import {useUiStore} from '@/store/ui.js'
import {useConfirm} from '@/composables/use-confirm.js'

defineOptions({name: 'scheduled-mail'})

const uiStore = useUiStore()
const {confirm} = useConfirm()
const rows = ref([])
const loading = ref(false)
const error = ref('')
const statusFilter = ref('')

function asUtcDate(value) {
  const raw = String(value || '').trim().replace(' ', 'T')
  return raw ? new Date(`${raw}Z`) : null
}

function dayLabel(value) {
  const date = asUtcDate(value)
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString([], {month: 'short', day: 'numeric'})
    : 'No date'
}

function timeLabel(value) {
  const date = asUtcDate(value)
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})
    : '—'
}

function recipientLabel(recipients = []) {
  if (!recipients.length) return 'no recipients'
  if (recipients.length <= 2) return recipients.join(', ')
  return `${recipients.slice(0, 2).join(', ')} +${recipients.length - 2}`
}

function statusLabel(status) {
  return ({queued: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Needs attention', cancelled: 'Cancelled'})[status] || status
}

function canEdit(row) {
  return ['queued', 'failed'].includes(row.status)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    rows.value = await emailScheduledList(statusFilter.value) || []
  } catch (loadError) {
    error.value = loadError.message || 'Try again.'
  } finally {
    loading.value = false
  }
}

async function edit(row) {
  try {
    const detail = await emailScheduledGet(row.id)
    await uiStore.writerRef?.openScheduled?.(detail)
  } catch (editError) {
    ElMessage({message: editError.message || 'Scheduled message could not be opened.', type: 'error', plain: true})
  }
}

async function cancel(row) {
  if (!await confirm(`Cancel the scheduled email “${row.subject || '(No subject)'}”?`)) return
  try {
    await emailScheduleCancel(row.id)
    await load()
    ElMessage({message: 'Scheduled email cancelled.', type: 'success', plain: true})
  } catch (cancelError) {
    ElMessage({message: cancelError.message || 'Scheduled email could not be cancelled.', type: 'error', plain: true})
  }
}

onMounted(() => {
  load()
  window.addEventListener('mail:scheduled-updated', load)
})

onUnmounted(() => window.removeEventListener('mail:scheduled-updated', load))
</script>

<style scoped>
.scheduled-scroll{height:100%}.scheduled-page{min-height:100%;padding:28px;background:var(--hq-page)}
.scheduled-head{display:flex;align-items:end;justify-content:space-between;gap:20px;margin-bottom:18px}.scheduled-eyebrow{color:var(--hq-accent-strong);font-size:10px;font-weight:700;letter-spacing:.15em}.scheduled-head h1{margin:5px 0 4px;font-size:28px}.scheduled-head p{margin:0;color:var(--hq-muted);font-size:13px}.scheduled-actions{display:flex;align-items:center;gap:8px}.scheduled-actions .el-select{width:170px}
.scheduled-panel{overflow:hidden;min-height:240px;border:1px solid var(--hq-border);border-radius:14px;background:var(--hq-surface)}.scheduled-row{display:grid;grid-template-columns:116px minmax(0,1fr) auto;gap:18px;align-items:center;padding:18px;border-bottom:1px solid var(--hq-border)}.scheduled-row:last-child{border-bottom:0}.scheduled-time{display:grid;gap:2px;padding:9px 11px;border-radius:10px;background:var(--hq-page);font-variant-numeric:tabular-nums}.scheduled-time span,.scheduled-time small{color:var(--hq-muted);font-size:10px}.scheduled-time strong{font-size:17px}.scheduled-title-line{display:flex;align-items:center;gap:10px}.scheduled-main h2{overflow:hidden;margin:0;font-size:14px;text-overflow:ellipsis;white-space:nowrap}.scheduled-main p{overflow:hidden;margin:6px 0 0;color:var(--hq-muted);font-size:12px;text-overflow:ellipsis;white-space:nowrap}.scheduled-status{flex:0 0 auto;padding:3px 8px;border-radius:999px;background:var(--hq-hover);color:var(--hq-muted);font-size:10px}.scheduled-status.is-queued{color:var(--hq-accent-strong)}.scheduled-status.is-sent{color:#55c982}.scheduled-status.is-failed,.scheduled-error{color:var(--hq-danger)}.scheduled-error{display:block;margin-top:6px;font-size:11px}.scheduled-row-actions{display:flex;gap:8px}.scheduled-empty{display:grid;place-items:center;gap:8px;min-height:260px;padding:34px;color:var(--hq-muted);text-align:center}.scheduled-empty strong{color:var(--hq-text);font-size:15px}
@media(max-width:700px){.scheduled-page{padding:16px 14px 110px}.scheduled-head{align-items:stretch;flex-direction:column}.scheduled-actions{justify-content:space-between}.scheduled-actions .el-select{min-width:0;flex:1}.scheduled-row{grid-template-columns:82px minmax(0,1fr);gap:12px;padding:14px}.scheduled-row-actions{grid-column:1/-1;justify-content:flex-end}.scheduled-title-line{align-items:flex-start;flex-direction:column;gap:6px}.scheduled-time{padding:8px}.scheduled-main h2{white-space:normal}.scheduled-main p{white-space:normal}}
</style>
