<template>
  <el-scrollbar class="crm-scroll">
    <div class="crm-container">
      <div class="crm-header">
        <div class="crm-title">
          <div class="crm-eyebrow">XPASS HQ / CRM</div>
          <h1>Leads</h1>
        </div>
        <div class="crm-actions">
          <el-button v-perm="'leads:add'" type="primary" icon="plus" @click="openLeadDialog">New lead</el-button>
          <el-button  @click="loadLeads" text circle icon="refresh" :aria-label="$t('refresh')" :title="$t('refresh')" />
        </div>
      </div>

      <el-card class="crm-card">
        <template #header>
          <div class="card-header">
            <span class="card-label">Sales leads</span>
            <el-input
              v-model="search"
              placeholder="Search name, email, phone, company…"
              clearable
              @update:model-value="debouncedSearch"
            />
            <el-select v-model="statusFilter" placeholder="Status" size="small" style="width: 120px">
              <el-option label="All" value="" />
              <el-option label="New" value="new" />
              <el-option label="Contacted" value="contacted" />
              <el-option label="Qualified" value="qualified" />
              <el-option label="Converted" value="converted" />
              <el-option label="Lost" value="lost" />
            </el-select>
          </div>
        </template>

        <el-table v-if="leads.length" :data="leads" style="width: 100%">
          <el-table-column prop="name" label="Name" min-width="180">
            <template #default="scope">
              <div class="contact-row">
                <span class="contact-avatar">{{ avatarInitial(scope.row.name) }}</span>
                <div>
                  <div class="contact-name">{{ scope.row.name }}</div>
                  <div class="contact-meta" v-if="scope.row.email">{{ scope.row.email }}</div>
                  <div class="contact-meta" v-if="scope.row.phone">{{ scope.row.phone }}</div>
                  <div class="contact-meta" v-if="scope.row.company">{{ scope.row.company }}</div>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="source" label="Source" min-width="100">
            <template #default="scope">{{ scope.row.source }}</template>
          </el-table-column>
          <el-table-column prop="status" label="Status" min-width="100">
            <template #default="scope">
              <el-tag :type="leadStatusType(scope.row.status)" size="small">{{ scope.row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="Assignee" min-width="190">
            <template #default="scope">
              <el-select
                v-if="hasPerm('leads:assign')"
                :model-value="scope.row.assignee_id ?? null"
                placeholder="Unassigned"
                filterable
                clearable
                size="small"
                :loading="assigningId === scope.row.id"
                style="width: 100%"
                @change="value => assignLead(scope.row, value)"
              >
                <el-option
                  v-for="member in members"
                  :key="member.userId"
                  :label="member.label"
                  :value="member.userId"
                />
              </el-select>
              <span v-else>{{ scope.row.assignee || 'Unassigned' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="value_cents" label="Value" min-width="120" align="right">
            <template #default="scope">{{ formatMoney(scope.row.value_cents, scope.row.currency) }}</template>
          </el-table-column>
          <el-table-column label="Actions" fixed="right" min-width="120">
            <template #default="scope">
              <el-button v-perm="'leads:edit'" type="text" size="small" icon="edit" :aria-label="`${$t('crmEdit')}: ${scope.row.name}`" :title="`${$t('crmEdit')}: ${scope.row.name}`" @click="openLeadDialog(scope.row)" />
              <el-button v-perm="'leads:delete'" type="text" size="small" icon="delete" :aria-label="`${$t('crmDelete')}: ${scope.row.name}`" :title="`${$t('crmDelete')}: ${scope.row.name}`" @click="deleteLead(scope.row)" />
            </template>
          </el-table-column>
        </el-table>
        <div v-if="leads.length" class="lead-cards" aria-label="Lead list">
          <article v-for="lead in leads" :key="lead.id" class="lead-card">
            <header class="lead-card-head">
              <span class="contact-avatar">{{ avatarInitial(lead.name) }}</span>
              <div class="lead-card-identity">
                <strong>{{ lead.name }}</strong>
                <span>{{ lead.company || lead.email || lead.phone || 'No contact details yet' }}</span>
              </div>
              <el-tag :type="leadStatusType(lead.status)" size="small">{{ lead.status }}</el-tag>
            </header>
            <dl class="lead-card-details">
              <div><dt>Source</dt><dd>{{ lead.source || 'Manual' }}</dd></div>
              <div><dt>Value</dt><dd>{{ formatMoney(lead.value_cents, lead.currency) }}</dd></div>
            </dl>
            <div class="lead-card-owner">
              <span>Owner</span>
              <el-select
                v-if="hasPerm('leads:assign')"
                :model-value="lead.assignee_id ?? null"
                placeholder="Unassigned"
                filterable
                clearable
                :loading="assigningId === lead.id"
                @change="value => assignLead(lead, value)"
              >
                <el-option v-for="member in members" :key="member.userId" :label="member.label" :value="member.userId" />
              </el-select>
              <strong v-else>{{ lead.assignee || 'Unassigned' }}</strong>
            </div>
            <footer class="lead-card-actions">
              <el-button v-perm="'leads:edit'" @click="openLeadDialog(lead)">Edit</el-button>
              <el-button v-perm="'leads:delete'" type="danger" plain @click="deleteLead(lead)">Archive</el-button>
            </footer>
          </article>
        </div>
        <div v-else class="empty-state">
          <p>No leads yet.</p>
          <el-button v-perm="'leads:add'" type="primary" @click="openLeadDialog">Add your first lead</el-button>
        </div>
      </el-card>

      <el-dialog v-model="leadDialogVisible" title="Lead" width="560px">
        <el-form :model="leadForm" label-width="110px">
          <el-form-item label="Name" prop="name">
            <el-input v-model="leadForm.name" />
          </el-form-item>
          <el-form-item label="Email" prop="email">
            <div class="email-check"><el-input v-model="leadForm.email" type="email" @input="emailCheck=null"/><el-button :loading="checkingEmail" :disabled="!leadForm.email" @click="checkEmail">Check</el-button></div>
            <div v-if="emailCheck" class="email-result" :class="`is-${emailCheck.status}`">{{ emailCheck.message || emailCheckLabel }}</div>
          </el-form-item>
          <el-form-item label="Phone" prop="phone">
            <el-input v-model="leadForm.phone" />
          </el-form-item>
          <el-form-item label="Company" prop="company">
            <el-input v-model="leadForm.company" />
          </el-form-item>
          <el-form-item label="Source" prop="source">
            <el-select v-model="leadForm.source">
              <el-option label="Manual" value="manual" />
              <el-option label="Email" value="email" />
              <el-option label="WhatsApp" value="whatsapp" />
              <el-option label="Referral" value="referral" />
              <el-option label="Website" value="website" />
            </el-select>
          </el-form-item>
          <el-form-item label="Status" prop="status">
            <el-select v-model="leadForm.status">
              <el-option label="New" value="new" />
              <el-option label="Contacted" value="contacted" />
              <el-option label="Qualified" value="qualified" />
              <el-option label="Converted" value="converted" />
              <el-option label="Lost" value="lost" />
            </el-select>
          </el-form-item>
          <el-form-item label="Value (cents)" prop="value_cents">
            <el-input-number v-model="leadForm.value_cents" :min="0" />
          </el-form-item>
          <el-form-item label="Currency" prop="currency">
            <el-select v-model="leadForm.currency">
              <el-option label="KES" value="KES" />
              <el-option label="USD" value="USD" />
              <el-option label="EUR" value="EUR" />
            </el-select>
          </el-form-item>
          <el-form-item label="Owner" prop="assignee_id">
            <el-select v-model="leadForm.assignee_id" placeholder="Choose a team member" filterable clearable style="width: 100%">
              <el-option
                v-for="member in members"
                :key="member.userId"
                :label="member.label"
                :value="member.userId"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="Notes" prop="notes">
            <el-input v-model="leadForm.notes" type="textarea" rows="3" />
          </el-form-item>
          <template #footer>
            <span class="dialog-footer">
              <el-button @click="leadDialogVisible = false">Cancel</el-button>
              <el-button type="primary" :loading="saving" @click="saveLead">Save lead</el-button>
            </span>
          </template>
        </el-form>
      </el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { hasPerm } from '@/perm/perm.js'
import { useCreateIntent } from '@/composables/useCreateIntent.js'
import { leadsList, leadsCreate, leadsUpdate, leadsDelete, leadsAssign, leadsVerifyEmail } from '@/request/leads.js'
import { useTeamMembers } from '@/composables/use-team-members.js'

import { useConfirm } from '@/composables/use-confirm.js'

const { confirm } = useConfirm()
const search = ref('')
const statusFilter = ref('')
const leads = ref([])
const { members, loadMembers } = useTeamMembers()
const assigningId = ref(null)
const total = ref(0)
const loading = ref(false)
const saving = ref(false)
const checkingEmail = ref(false)
const emailCheck = ref(null)
const emailCheckLabel = computed(() => ({safe:'Looks deliverable',risky:'Risky address — confirm before outreach',invalid:'This address appears invalid',unknown:'Could not confirm this mailbox',not_checked:'Verification service is not connected'}[emailCheck.value?.status] || 'Email checked'))

const leadDialogVisible = ref(false)
useCreateIntent(() => openLeadDialog())
const leadForm = ref({
  id: null,
  name: '',
  email: '',
  phone: '',
  company: '',
  source: 'manual',
  status: 'new',
  value_cents: 0,
  currency: 'KES',
  notes: '',
  assignee_id: null
})

const canAdd = computed(() => hasPerm('leads:add'))
const canEdit = computed(() => hasPerm('leads:edit'))
const canDelete = computed(() => hasPerm('leads:delete'))

let searchTimer = null

const debouncedSearch = (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    search.value = val
    loadLeads()
  }, 300)
}


// Ownership changes are permission-gated and go through the dedicated endpoint so
// the backend can record who handed the lead over and when.
async function assignLead(lead, assigneeId) {
  const previousId = lead.assignee_id ?? null
  const nextId = assigneeId ?? null
  if (previousId === nextId) return
  assigningId.value = lead.id
  try {
    await leadsAssign(lead.id, nextId)
    lead.assignee_id = nextId
    lead.assignee = nextId
      ? (members.value.find((m) => m.userId === nextId)?.label || 'Assigned')
      : null
    ElMessage({ message: 'Lead reassigned.', type: 'success', plain: true })
  } catch (error) {
    lead.assignee_id = previousId
    await loadLeads()
    ElMessage({ message: error.message || 'Failed to reassign lead.', type: 'error', plain: true })
  } finally {
    assigningId.value = null
  }
}

async function loadLeads() {
  loading.value = true
  try {
    const resp = await leadsList({ page: 1, pageSize: 100, search: search.value || undefined, status: statusFilter.value || undefined })
    leads.value = resp.list || []
    total.value = resp.total ?? 0
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to load leads.', type: 'error', plain: true })
  } finally {
    loading.value = false
  }
}

function avatarInitial(name) {
  return String(name || '?').trim()[0]?.toUpperCase() || '?'
}

function formatMoney(cents, currency = 'KES') {
  if (cents == null) return '—'
  const amount = (Number(cents) / 100).toFixed(2)
  return `${currency} ${amount}`
}

function leadStatusType(status) {
  const map = { new: 'info', contacted: 'warning', qualified: 'primary', converted: 'success', lost: 'danger' }
  return map[status] || 'info'
}

function openLeadDialog(lead = null) {
  emailCheck.value = null
  if (lead) {
    leadForm.value = { ...lead, assignee_id: lead.assignee_id ?? null }
  } else {
    leadForm.value = { id: null, name: '', email: '', phone: '', company: '', source: 'manual', status: 'new', value_cents: 0, currency: 'KES', notes: '', assignee_id: null }
  }
  leadDialogVisible.value = true
}

async function checkEmail() {
  checkingEmail.value = true
  try { emailCheck.value = await leadsVerifyEmail(leadForm.value.email) }
  catch (error) { ElMessage({message:error.message || 'Could not verify this email.',type:'warning',plain:true}) }
  finally { checkingEmail.value = false }
}

async function saveLead() {
  if (!leadForm.value.name.trim()) {
    ElMessage({ message: 'Name is required.', type: 'warning', plain: true })
    return
  }
  saving.value = true
  try {
    if (leadForm.value.id) {
      await leadsUpdate(leadForm.value.id, leadForm.value)
    } else {
      await leadsCreate(leadForm.value)
    }
    leadDialogVisible.value = false
    await loadLeads()
    ElMessage({ message: 'Lead saved.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to save lead.', type: 'error', plain: true })
  } finally {
    saving.value = false
  }
}

async function deleteLead(lead) {
  if (!await confirm(`Delete lead "${lead.name}"?`)) return
  try {
    await leadsDelete(lead.id)
    await loadLeads()
    ElMessage({ message: 'Lead deleted.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to delete lead.', type: 'error', plain: true })
  }
}

onMounted(() => {
  loadLeads()
  loadMembers()
})
</script>

<style scoped>
.crm-scroll {
  height: 100%;
  background: var(--hq-page);
}

.crm-container {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: 28px clamp(20px, 3vw, 42px) 36px;
  color: var(--hq-text);
}

.crm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.crm-eyebrow {
  color: var(--hq-muted);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: .04em;
  text-transform: uppercase;
}

.crm-title h1 {
  margin: 4px 0 0;
  font-size: clamp(24px, 2.4vw, 30px);
  font-weight: 650;
  letter-spacing: -.035em;
  line-height: 1.2;
}

.crm-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.crm-card {
  min-width: 0;
}

.lead-cards { display: none; }

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.card-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--hq-text-secondary);
}

.contact-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.contact-avatar {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 50%;
  background: var(--hq-selected);
  color: var(--hq-accent-strong);
  font-size: 12px;
  font-weight: 700;
}

.contact-name {
  font-weight: 600;
  color: var(--hq-text);
}

.contact-meta {
  font-size: 11px;
  color: var(--hq-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--hq-text-secondary);
}

.empty-state p {
  margin-bottom: 12px;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.email-check { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; width: 100%; }
.email-result { width: 100%; margin-top: 6px; font-size: 11px; line-height: 1.4; color: var(--hq-muted); }
.email-result.is-safe { color: var(--hq-success); }
.email-result.is-risky { color: var(--el-color-warning); }
.email-result.is-invalid { color: var(--el-color-danger); }

@media (max-width: 700px) {
  .crm-container {
    padding: 18px 12px calc(24px + env(safe-area-inset-bottom, 0px));
  }

  .crm-header {
    align-items: flex-start;
    gap: 12px;
  }

  .crm-title h1 { font-size: 24px; }

  .card-header {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
  }

  .crm-card :deep(.el-table) { display: none; }
  .lead-cards { display: grid; gap: 10px; }

  .lead-card {
    display: grid;
    gap: 14px;
    padding: 14px;
    border: 1px solid var(--hq-border);
    border-radius: 12px;
    background: var(--hq-surface);
  }

  .lead-card-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .lead-card-identity {
    min-width: 0;
    display: grid;
    gap: 2px;
    flex: 1;
  }

  .lead-card-identity strong,
  .lead-card-identity span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lead-card-identity span { color: var(--hq-muted); font-size: 12px; }

  .lead-card-details {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin: 0;
  }

  .lead-card-details div { display: grid; gap: 3px; }
  .lead-card-details dt,
  .lead-card-owner > span { color: var(--hq-muted); font-size: 11px; }
  .lead-card-details dd { margin: 0; color: var(--hq-text); font-size: 13px; }

  .lead-card-owner { display: grid; gap: 6px; }
  .lead-card-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .lead-card-actions :deep(.el-button) { min-height: 44px; margin: 0; }

  :deep(.el-dialog) {
    width: calc(100vw - 20px) !important;
    margin-top: max(10px, env(safe-area-inset-top, 0px)) !important;
    max-height: calc(100dvh - 20px - env(safe-area-inset-top, 0px));
  }
}
</style>
