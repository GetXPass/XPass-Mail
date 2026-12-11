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

      <el-card class="crm-card" v-loading="loading">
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
                  <button class="contact-name contact-link" type="button" @click="openLeadProfile(scope.row)">{{ scope.row.name }}</button>
                  <div class="contact-meta" v-if="scope.row.email">{{ scope.row.email }}</div>
                  <div class="contact-meta" v-if="scope.row.phone">{{ scope.row.phone }}</div>
                  <div class="contact-meta" v-if="scope.row.company">{{ scope.row.company }}</div>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="source" label="Source" min-width="100">
            <template #default="scope">{{ sourceLabel(scope.row.source) }}</template>
          </el-table-column>
          <el-table-column prop="status" label="Status" min-width="100">
            <template #default="scope">
              <el-tag :type="leadStatusType(scope.row.status)" size="small">{{ stageLabel(scope.row.status) }}</el-tag>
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
              <el-button type="text" size="small" icon="view" :aria-label="`View: ${scope.row.name}`" @click="openLeadProfile(scope.row)" />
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
              <el-tag :type="leadStatusType(lead.status)" size="small">{{ stageLabel(lead.status) }}</el-tag>
            </header>
            <dl class="lead-card-details">
              <div><dt>Source</dt><dd>{{ sourceLabel(lead.source) }}</dd></div>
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
              <el-button @click="openLeadProfile(lead)">View</el-button>
              <el-button v-perm="'leads:edit'" @click="openLeadDialog(lead)">Edit</el-button>
            </footer>
          </article>
        </div>
        <div v-else class="empty-state">
          <p>No leads yet.</p>
          <el-button v-perm="'leads:add'" type="primary" @click="openLeadDialog">Add your first lead</el-button>
        </div>
      </el-card>

      <el-dialog v-model="leadDialogVisible" :title="leadForm.id ? 'Edit lead' : 'New lead'" width="760px" class="lead-editor">
        <el-form :model="leadForm" label-position="top">
          <div class="form-section">
            <div class="section-heading"><strong>Lead and organization</strong><span>Who this relationship is with.</span></div>
            <div class="form-grid">
              <el-form-item label="Lead name" prop="name"><el-input v-model="leadForm.name" placeholder="Organization, event or opportunity name" /></el-form-item>
              <el-form-item label="Lead type"><el-select v-model="leadForm.lead_type"><el-option label="Organization" value="organization" /><el-option label="Individual" value="individual" /><el-option label="Event opportunity" value="event" /><el-option label="Partner" value="partner" /></el-select></el-form-item>
              <el-form-item label="Organization / company"><el-input v-model="leadForm.company" placeholder="Company or brand" /></el-form-item>
              <el-form-item label="Event category"><el-select v-model="leadForm.event_category" clearable filterable allow-create placeholder="Choose or type"><el-option v-for="category in eventCategories" :key="category" :label="category" :value="category" /></el-select></el-form-item>
              <el-form-item label="Stage"><el-select v-model="leadForm.status"><el-option v-for="stage in leadStages" :key="stage.value" :label="stage.label" :value="stage.value" /></el-select></el-form-item>
              <el-form-item label="Lead source"><el-select v-model="leadForm.source"><el-option v-for="source in leadSources" :key="source.value" :label="source.label" :value="source.value" /></el-select></el-form-item>
              <el-form-item label="Estimated value"><el-input-number v-model="leadForm.value_amount" :min="0" :precision="2" :controls="false" style="width:100%" /></el-form-item>
              <el-form-item label="Currency"><el-select v-model="leadForm.currency"><el-option label="KES" value="KES" /><el-option label="USD" value="USD" /><el-option label="EUR" value="EUR" /></el-select></el-form-item>
              <el-form-item label="Owner"><el-select v-model="leadForm.assignee_id" placeholder="Choose a team member" filterable clearable><el-option v-for="member in members" :key="member.userId" :label="member.label" :value="member.userId" /></el-select></el-form-item>
            </div>
          </div>

          <div class="form-section">
            <div class="section-heading"><strong>Primary contact</strong><span>The person XPass should speak to.</span></div>
            <div class="form-grid">
              <el-form-item label="Contact name"><el-input v-model="leadForm.contact_name" placeholder="Full name" /></el-form-item>
              <el-form-item label="Role / title"><el-input v-model="leadForm.contact_role" placeholder="Founder, events manager…" /></el-form-item>
              <el-form-item label="Email"><div class="email-check"><el-input v-model="leadForm.email" type="email" @input="emailCheck=null"/><el-button :loading="checkingEmail" :disabled="!leadForm.email" @click="checkEmail">Check</el-button></div><div v-if="emailCheck" class="email-result" :class="`is-${emailCheck.status}`">{{ emailCheck.message || emailCheckLabel }}</div></el-form-item>
              <el-form-item label="Phone / WhatsApp"><el-input v-model="leadForm.phone" /></el-form-item>
              <el-form-item label="Social network"><el-select v-model="leadForm.social_network" clearable><el-option label="Instagram" value="Instagram"/><el-option label="LinkedIn" value="LinkedIn"/><el-option label="TikTok" value="TikTok"/><el-option label="X / Twitter" value="X"/><el-option label="Facebook" value="Facebook"/></el-select></el-form-item>
              <el-form-item label="Social profile"><el-input v-model="leadForm.social_url" placeholder="https://… or @handle" /></el-form-item>
            </div>
          </div>

          <div class="form-section">
            <div class="section-heading"><strong>Next move</strong><span>Save the lead with a clear owner and action.</span></div>
            <div class="form-grid">
              <el-form-item label="Next action"><el-input v-model="leadForm.next_action" placeholder="Call, send proposal, arrange meeting…" /></el-form-item>
              <el-form-item label="Follow-up date"><el-date-picker v-model="leadForm.followup_date" type="date" value-format="YYYY-MM-DD" placeholder="Choose date" style="width:100%" /></el-form-item>
            </div>
            <el-form-item label="Research notes"><el-input v-model="leadForm.research_notes" type="textarea" :rows="3" placeholder="Context, needs, relationship history and useful public information" /></el-form-item>
          </div>
        </el-form>
        <template #footer>
          <div class="dialog-footer"><el-button @click="leadDialogVisible = false">Cancel</el-button><el-button type="primary" :loading="saving" @click="saveLead">{{ leadForm.id ? 'Save changes' : 'Create lead' }}</el-button></div>
        </template>
      </el-dialog>

      <el-drawer v-model="profileVisible" :size="profileDrawerSize" class="lead-profile" direction="rtl">
        <template #header><div class="profile-heading"><span>LEAD PROFILE</span><strong>{{ activeLead?.name || 'Lead' }}</strong></div></template>
        <div v-if="profileLoading" class="profile-loading">Loading lead…</div>
        <div v-else-if="activeLead" class="profile-content">
          <section class="profile-hero">
            <div class="profile-avatar">{{ avatarInitial(activeLead.name) }}</div>
            <div><h2>{{ activeLead.name }}</h2><p>{{ activeLead.company || activeLead.lead_type || 'XPass relationship' }}</p></div>
            <el-tag :type="leadStatusType(activeLead.status)">{{ stageLabel(activeLead.status) }}</el-tag>
          </section>
          <section class="profile-kpis"><div><span>Estimated value</span><strong>{{ formatMoney(activeLead.value_cents, activeLead.currency) }}</strong></div><div><span>Owner</span><strong>{{ activeLead.assignee || 'Unassigned' }}</strong></div><div><span>Source</span><strong>{{ sourceLabel(activeLead.source) }}</strong></div></section>
          <section class="profile-section"><div class="profile-section-head"><h3>People</h3><el-button v-perm="'leads:edit'" text @click="openLeadDialog(activeLead)">Edit profile</el-button></div><div v-if="activeLead.contacts?.length" class="people-list"><article v-for="person in activeLead.contacts" :key="person.id"><strong>{{ person.name || 'Contact' }}</strong><span>{{ person.role_title || 'Representative' }}</span><a v-if="person.email" :href="`mailto:${person.email}`">{{ person.email }}</a><a v-if="person.phone" :href="`tel:${person.phone}`">{{ person.phone }}</a></article></div><p v-else class="profile-empty">No contact person added yet.</p></section>
          <section class="profile-section"><div class="profile-section-head"><h3>Follow-ups</h3><el-button v-perm="'leads:edit'" type="primary" plain @click="followupVisible = true">Add follow-up</el-button></div><div v-if="activeLead.followups?.length" class="followup-list"><article v-for="item in activeLead.followups" :key="item.id" :class="{done:item.status==='completed'}"><button v-perm="'leads:edit'" type="button" class="followup-check" :aria-label="item.status === 'completed' ? 'Reopen follow-up' : 'Complete follow-up'" @click="toggleFollowup(item)">{{ item.status === 'completed' ? '✓' : '' }}</button><div><strong>{{ item.next_action }}</strong><span><b class="followup-priority" :class="`p-${item.priority || 'normal'}`">{{ item.priority || 'normal' }}</b> · {{ formatFollowupDate(item) }} · {{ item.assignee_name || item.assignee_email || 'Owner' }}</span><p v-if="item.note">{{ item.note }}</p></div></article></div><p v-else class="profile-empty">No follow-up scheduled. Add the next action so this lead does not go cold.</p></section>
          <section class="profile-section"><h3>Research and context</h3><p class="profile-notes">{{ activeLead.research_notes || activeLead.notes || 'No research notes yet.' }}</p><div v-if="activeLead.socials?.length" class="social-list"><a v-for="social in activeLead.socials" :key="social.id" :href="normaliseSocialUrl(social.url)" target="_blank" rel="noopener">{{ social.network || 'Social profile' }} · {{ social.url }}</a></div></section>
          <section class="profile-section"><h3>Activity</h3><div v-if="activeLead.activities?.length" class="activity-list"><article v-for="activity in activeLead.activities" :key="activity.id"><i></i><div><strong>{{ activity.subject || activity.activity_type }}</strong><span>{{ formatDateTime(activity.occurred_at) }}</span><p v-if="activity.description">{{ activity.description }}</p></div></article></div><p v-else class="profile-empty">No activity recorded yet.</p></section>
        </div>
      </el-drawer>

      <el-dialog v-model="followupVisible" title="Add follow-up" width="480px"><el-form :model="followupForm" label-position="top"><el-form-item label="Next action"><el-input v-model="followupForm.next_action" placeholder="What needs to happen next?" /></el-form-item><div class="form-grid"><el-form-item label="Date"><el-date-picker v-model="followupForm.due_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item><el-form-item label="Time"><el-time-picker v-model="followupForm.due_time" value-format="HH:mm" format="HH:mm" style="width:100%" /></el-form-item><el-form-item label="Priority"><el-select v-model="followupForm.priority"><el-option label="High" value="high"/><el-option label="Normal" value="normal"/><el-option label="Low" value="low"/></el-select></el-form-item><el-form-item label="Owner"><el-select v-model="followupForm.assigned_to" filterable clearable><el-option v-for="member in members" :key="member.userId" :label="member.label" :value="member.userId" /></el-select></el-form-item></div><el-form-item label="Note"><el-input v-model="followupForm.note" type="textarea" :rows="3" /></el-form-item></el-form><template #footer><div class="dialog-footer"><el-button @click="followupVisible=false">Cancel</el-button><el-button type="primary" :loading="followupSaving" @click="saveFollowup">Save follow-up</el-button></div></template></el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { hasPerm } from '@/perm/perm.js'
import { useCreateIntent } from '@/composables/useCreateIntent.js'
import { leadsList, leadGet, leadsCreate, leadsUpdate, leadsDelete, leadsAssign, leadsVerifyEmail, leadFollowupCreate, leadFollowupUpdate } from '@/request/leads.js'
import { useTeamMembers } from '@/composables/use-team-members.js'

import { useConfirm } from '@/composables/use-confirm.js'

const { confirm } = useConfirm()
const route = useRoute()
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
const profileVisible = ref(false)
const profileLoading = ref(false)
const activeLead = ref(null)
const followupVisible = ref(false)
const followupSaving = ref(false)
const profileDrawerSize = computed(() => window.innerWidth < 700 ? '100%' : '620px')
const emailCheckLabel = computed(() => ({safe:'Looks deliverable',risky:'Risky address — confirm before outreach',invalid:'This address appears invalid',unknown:'Could not confirm this mailbox',not_checked:'Verification service is not connected'}[emailCheck.value?.status] || 'Email checked'))

const leadStages = [
  {label:'New',value:'new'}, {label:'Contacted',value:'contacted'},
  {label:'In communication',value:'in_communication'}, {label:'Follow-up needed',value:'follow_up'},
  {label:'Interested',value:'interested'}, {label:'Onboarding',value:'onboarding'},
  {label:'Closed — won',value:'converted'}, {label:'Closed — lost',value:'lost'}
]
const leadSources = [
  {label:'Personal relationship',value:'personal'}, {label:'Referral',value:'referral'},
  {label:'Social media',value:'social'}, {label:'Public information',value:'public_info'},
  {label:'Event / in person',value:'event'}, {label:'Website',value:'website'},
  {label:'Email',value:'email'}, {label:'WhatsApp',value:'whatsapp'}, {label:'Other',value:'manual'}
]
const eventCategories = ['Nightlife & Parties','Fashion','Education','Clubs & Venues','Arts & Crafts','Community','Charity']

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
  notes: '', assignee_id: null, lead_type: 'organization', event_category: '',
  research_notes: '', value_amount: 0, contact_name: '', contact_role: '',
  social_network: '', social_url: '', next_action: '', followup_date: '', followup_time: ''
})
const followupForm = ref({next_action:'',due_date:'',due_time:'',priority:'normal',assigned_to:null,note:''})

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
  const map = { new: 'info', contacted: 'warning', in_communication: 'primary', follow_up: 'warning', interested: 'primary', onboarding: 'primary', qualified: 'primary', converted: 'success', lost: 'danger' }
  return map[status] || 'info'
}

function stageLabel(value) { return leadStages.find(stage => stage.value === value)?.label || String(value || 'New').replaceAll('_', ' ') }
function sourceLabel(value) { return leadSources.find(source => source.value === value)?.label || String(value || 'Other').replaceAll('_', ' ') }

function openLeadDialog(lead = null) {
  emailCheck.value = null
  if (lead) {
    const primary = lead.contacts?.find(contact => contact.is_primary) || lead.contacts?.[0] || {}
    const social = lead.socials?.[0] || {}
    leadForm.value = {
      ...lead, assignee_id: lead.assignee_id ?? null,
      value_amount: Number(lead.value_cents || 0) / 100,
      contact_name: primary.name || lead.name || '', contact_role: primary.role_title || '',
      email: primary.email || lead.email || '', phone: primary.phone || lead.phone || '',
      social_network: social.network || '', social_url: social.url || '',
      next_action: '', followup_date: '', followup_time: ''
    }
  } else {
    leadForm.value = { id:null,name:'',email:'',phone:'',company:'',source:'personal',status:'new',value_cents:0,value_amount:0,currency:'KES',notes:'',assignee_id:null,lead_type:'organization',event_category:'',research_notes:'',contact_name:'',contact_role:'',social_network:'',social_url:'',next_action:'',followup_date:'',followup_time:'' }
  }
  leadDialogVisible.value = true
}

async function openLeadProfile(lead) {
  profileVisible.value = true
  profileLoading.value = true
  try { activeLead.value = await leadGet(lead.id) }
  catch (error) { ElMessage({message:error.message || 'Failed to open this lead.',type:'error',plain:true}); profileVisible.value = false }
  finally { profileLoading.value = false }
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
    const payload = {
      ...leadForm.value,
      value_cents: Math.round(Number(leadForm.value.value_amount || 0) * 100),
      contacts: [{name:leadForm.value.contact_name,email:leadForm.value.email,phone:leadForm.value.phone,role_title:leadForm.value.contact_role,is_primary:1}],
      socials: leadForm.value.social_url ? [{network:leadForm.value.social_network || 'Social',url:leadForm.value.social_url}] : []
    }
    if (leadForm.value.id) {
      await leadsUpdate(leadForm.value.id, payload)
    } else {
      await leadsCreate(payload)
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

async function saveFollowup() {
  if (!followupForm.value.next_action.trim() || !followupForm.value.due_date) {
    ElMessage({message:'Add the next action and follow-up date.',type:'warning',plain:true}); return
  }
  followupSaving.value = true
  try {
    await leadFollowupCreate(activeLead.value.id, followupForm.value)
    followupVisible.value = false
    followupForm.value = {next_action:'',due_date:'',due_time:'',priority:'normal',assigned_to:activeLead.value.assignee_id || null,note:''}
    activeLead.value = await leadGet(activeLead.value.id)
    await loadLeads()
    ElMessage({message:'Follow-up scheduled.',type:'success',plain:true})
  } catch (error) { ElMessage({message:error.message || 'Failed to save follow-up.',type:'error',plain:true}) }
  finally { followupSaving.value = false }
}

async function toggleFollowup(item) {
  try {
    await leadFollowupUpdate(activeLead.value.id, item.id, {status:item.status === 'completed' ? 'open' : 'completed'})
    activeLead.value = await leadGet(activeLead.value.id)
  } catch (error) { ElMessage({message:error.message || 'Failed to update follow-up.',type:'error',plain:true}) }
}

function formatFollowupDate(item) {
  const value = `${item.due_date || ''}T${item.due_time || '09:00'}`
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? item.due_date : new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:item.due_time?'short':undefined}).format(date)
}
function formatDateTime(value) { const date=new Date(value); return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short'}).format(date) }
function normaliseSocialUrl(value) { return /^https?:\/\//i.test(value || '') ? value : `https://${String(value || '').replace(/^@/,'')}` }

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

onMounted(async () => {
  await Promise.all([loadLeads(), loadMembers()])
  if (route.query.open) await openLeadProfile({id: route.query.open})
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
.contact-link { padding:0; border:0; background:transparent; cursor:pointer; text-align:left; }
.contact-link:hover { color:var(--hq-accent-strong); }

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

.form-section { padding:16px 0; border-top:1px solid var(--hq-border); }
.form-section:first-child { padding-top:0; border-top:0; }
.section-heading { display:grid; gap:3px; margin-bottom:14px; }
.section-heading strong { color:var(--hq-text); font-size:14px; }
.section-heading span { color:var(--hq-muted); font-size:11px; }
.form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 14px; }
.form-grid :deep(.el-select) { width:100%; }
.profile-heading { display:grid; gap:4px; }
.profile-heading span { color:var(--hq-accent-strong); font-size:10px; font-weight:700; letter-spacing:.13em; }
.profile-heading strong { color:var(--hq-text); font-size:20px; }
.profile-loading { display:grid; min-height:260px; place-items:center; color:var(--hq-muted); }
.profile-content { display:grid; gap:14px; padding-bottom:36px; }
.profile-hero { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:12px; align-items:center; padding:18px; border:1px solid var(--hq-border); border-radius:14px; background:var(--hq-surface); }
.profile-avatar { display:grid; width:46px; height:46px; place-items:center; border-radius:14px; background:var(--hq-selected); color:var(--hq-accent-strong); font-size:18px; font-weight:750; }
.profile-hero h2 { margin:0; font-size:18px; }
.profile-hero p { margin:4px 0 0; color:var(--hq-muted); font-size:12px; text-transform:capitalize; }
.profile-kpis { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.profile-kpis div { display:grid; gap:5px; min-width:0; padding:12px; border:1px solid var(--hq-border); border-radius:10px; background:var(--hq-surface); }
.profile-kpis span { color:var(--hq-muted); font-size:10px; }
.profile-kpis strong { overflow:hidden; color:var(--hq-text); font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
.profile-section { padding:16px; border:1px solid var(--hq-border); border-radius:14px; background:var(--hq-surface); }
.profile-section h3 { margin:0 0 12px; font-size:13px; }
.profile-section-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.profile-section-head h3 { margin:0; }
.people-list { display:grid; gap:8px; margin-top:12px; }
.people-list article { display:grid; grid-template-columns:minmax(0,1.2fr) minmax(0,1fr); gap:3px 12px; padding:11px; border-radius:9px; background:var(--hq-page); }
.people-list strong,.people-list span,.people-list a { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.people-list span,.people-list a { color:var(--hq-muted); font-size:11px; }
.people-list a:hover,.social-list a:hover { color:var(--hq-accent-strong); }
.profile-empty,.profile-notes { margin:12px 0 0; color:var(--hq-muted); font-size:12px; line-height:1.55; }
.followup-list { display:grid; gap:8px; margin-top:12px; }
.followup-list article { display:grid; grid-template-columns:auto minmax(0,1fr); gap:10px; padding:11px; border-radius:9px; background:var(--hq-page); }
.followup-list article.done { opacity:.6; }
.followup-list article.done strong { text-decoration:line-through; }
.followup-check { display:grid; width:22px; height:22px; place-items:center; border:1px solid var(--hq-border); border-radius:50%; background:transparent; color:var(--hq-success); cursor:pointer; }
.followup-list article > div { display:grid; gap:3px; }
.followup-list span,.followup-list p { margin:0; color:var(--hq-muted); font-size:11px; }
.followup-priority{font-size:9px;font-weight:700;text-transform:uppercase}.followup-priority.p-high{color:var(--hq-danger)}.followup-priority.p-normal{color:var(--hq-accent-strong)}
.social-list { display:grid; gap:6px; margin-top:12px; }
.social-list a { color:var(--hq-text-secondary); font-size:11px; }
.activity-list { display:grid; gap:0; }
.activity-list article { display:grid; grid-template-columns:10px minmax(0,1fr); gap:10px; padding:9px 0; border-bottom:1px solid var(--hq-border); }
.activity-list article:last-child { border-bottom:0; }
.activity-list i { width:7px; height:7px; margin-top:5px; border-radius:50%; background:var(--hq-accent-strong); box-shadow:0 0 0 4px var(--hq-selected); }
.activity-list div { display:grid; gap:3px; }
.activity-list span,.activity-list p { margin:0; color:var(--hq-muted); font-size:10.5px; }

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
  .form-grid { grid-template-columns:1fr; }
  .profile-kpis { grid-template-columns:1fr; }
  .profile-hero { grid-template-columns:auto minmax(0,1fr); }
  .profile-hero .el-tag { grid-column:1/-1; justify-self:start; }
  .people-list article { grid-template-columns:1fr; }
}
</style>
