<template>
  <el-scrollbar class="crm-scroll">
    <div class="crm-container">
      <div class="crm-header">
        <div class="crm-title">
          <div class="crm-eyebrow">XPASS HQ / CRM</div>
          <h1>Opportunities</h1>
        </div>
        <div class="crm-actions">
          <el-button v-perm="'deals:add'" type="primary" icon="plus" @click="openDealDialog">New opportunity</el-button>
          <el-button  @click="loadDeals" text circle icon="refresh" :aria-label="$t('refresh')" :title="$t('refresh')" />
        </div>
      </div>

      <el-card class="crm-card">
        <template #header>
          <div class="card-header">
            <div class="view-tabs"><button type="button" :class="{active:viewMode==='list'}" @click="viewMode='list'">List</button><button type="button" :class="{active:viewMode==='pipeline'}" @click="viewMode='pipeline'">Pipeline</button></div>
            <el-select v-model="statusFilter" placeholder="Status" size="small" style="width: 120px">
              <el-option label="All" value="" />
              <el-option label="Open" value="open" />
              <el-option label="Won" value="won" />
              <el-option label="Lost" value="lost" />
            </el-select>
            <el-select v-model="pipelineFilter" placeholder="Pipeline" size="small" style="width: 160px">
              <el-option label="All pipelines" value="" />
              <el-option v-for="p in pipelines" :key="p.id" :label="p.name" :value="p.id" />
            </el-select>
          </div>
        </template>

        <el-table v-if="viewMode === 'list' && deals.length" :data="deals" style="width: 100%">
          <el-table-column prop="title" label="Opportunity" min-width="200">
            <template #default="scope">{{ scope.row.title }}</template>
          </el-table-column>
          <el-table-column prop="value_cents" label="Value" min-width="120" align="right">
            <template #default="scope">{{ formatMoney(scope.row.value_cents, scope.row.currency) }}</template>
          </el-table-column>
          <el-table-column prop="status" label="Status" min-width="100">
            <template #default="scope">
              <el-tag :type="statusType(scope.row.status)" size="small">{{ scope.row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="expected_close_date" label="Expected close" min-width="140">
            <template #default="scope">{{ scope.row.expected_close_date || '—' }}</template>
          </el-table-column>
          <el-table-column label="Actions" fixed="right" min-width="140">
            <template #default="scope">
              <el-button v-perm="'deals:edit'" type="text" size="small" icon="edit" :aria-label="`${$t('crmEdit')}: ${scope.row.title}`" :title="`${$t('crmEdit')}: ${scope.row.title}`" @click="editDeal(scope.row)" />
              <el-button v-perm="'deals:delete'" type="text" size="small" icon="delete" :aria-label="`${$t('crmDelete')}: ${scope.row.title}`" :title="`${$t('crmDelete')}: ${scope.row.title}`" @click="deleteDeal(scope.row)" />
            </template>
          </el-table-column>
        </el-table>
        <div v-else-if="viewMode === 'pipeline'" class="pipeline-view">
          <div v-if="!pipelineFilter" class="empty-state"><p>Choose a pipeline above to see its stages.</p></div>
          <div v-else-if="!stages.length" class="empty-state"><p>This pipeline has no stages yet.</p><el-button v-perm="'pipelines:edit'" @click="router.push({name:'crm-pipelines'})">Manage stages</el-button></div>
          <section v-else class="pipeline-board"><article v-for="stage in stages" :key="stage.id" class="pipeline-column"><header><strong>{{ stage.name }}</strong><span>{{ dealsForStage(stage.id).length }}</span></header><button v-for="deal in dealsForStage(stage.id)" :key="deal.id" type="button" class="opportunity-card" @click="editDeal(deal)"><strong>{{ deal.title }}</strong><span>{{ formatMoney(deal.value_cents,deal.currency) }}</span><small>{{ deal.expected_close_date || 'No close date' }}</small></button><p v-if="!dealsForStage(stage.id).length">No opportunities</p></article></section>
        </div>
        <div v-else-if="!deals.length" class="empty-state">
          <p>No opportunities yet.</p>
          <el-button v-perm="'deals:add'" type="primary" @click="openDealDialog">Add your first opportunity</el-button>
        </div>
      </el-card>

      <el-dialog v-model="dealDialogVisible" :title="dealForm.id ? 'Edit opportunity' : 'New opportunity'" width="620px">
        <el-form :model="dealForm" label-position="top">
          <el-form-item label="Opportunity name" prop="title">
            <el-input v-model="dealForm.title" />
          </el-form-item>
          <el-form-item label="Pipeline" prop="pipeline_id">
            <el-select v-model="dealForm.pipeline_id" placeholder="Select pipeline">
              <el-option v-for="p in pipelines" :key="p.id" :label="p.name" :value="p.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="Stage" prop="stage_id">
            <el-select v-model="dealForm.stage_id" placeholder="Select stage">
              <el-option v-for="s in stages" :key="s.id" :label="s.name" :value="s.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="Contact" prop="contact_id">
            <el-select v-model="dealForm.contact_id" placeholder="Select contact">
              <el-option v-for="c in contacts" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="Company" prop="company_id">
            <el-select v-model="dealForm.company_id" placeholder="Select company">
              <el-option v-for="c in companies" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="Estimated value" prop="value_amount">
            <el-input-number v-model="dealForm.value_amount" :min="0" :precision="2" :controls="false" style="width:100%" />
          </el-form-item>
          <el-form-item label="Currency" prop="currency">
            <el-select v-model="dealForm.currency">
              <el-option label="KES" value="KES" />
              <el-option label="USD" value="USD" />
              <el-option label="EUR" value="EUR" />
            </el-select>
          </el-form-item>
          <el-form-item label="Status" prop="status">
            <el-select v-model="dealForm.status">
              <el-option label="Open" value="open" />
              <el-option label="Won" value="won" />
              <el-option label="Lost" value="lost" />
            </el-select>
          </el-form-item>
          <el-form-item label="Expected close date" prop="expected_close_date">
            <el-date-picker v-model="dealForm.expected_close_date" type="date" value-format="yyyy-MM-dd" />
          </el-form-item>
        </el-form>
        <template #footer><span class="dialog-footer"><el-button @click="dealDialogVisible = false">Cancel</el-button><el-button type="primary" :loading="saving" @click="saveDeal">Save opportunity</el-button></span></template>
      </el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { hasPerm } from '@/perm/perm.js'
import { useCreateIntent } from '@/composables/useCreateIntent.js'
import { dealsList, dealsCreate, dealsUpdate, dealsDelete } from '@/request/deals.js'
import { pipelinesList } from '@/request/pipelines.js'
import { stagesList } from '@/request/stages.js'
import { contactsList } from '@/request/contacts.js'
import { companiesList } from '@/request/companies.js'

import { useConfirm } from '@/composables/use-confirm.js'

const { confirm } = useConfirm()
const router = useRouter()
const statusFilter = ref('')
const pipelineFilter = ref('')
const deals = ref([])
const pipelines = ref([])
const stages = ref([])
const contacts = ref([])
const companies = ref([])
const loading = ref(false)
const saving = ref(false)
const viewMode = ref('list')

const dealDialogVisible = ref(false)
useCreateIntent(() => openDealDialog())
const dealForm = ref({
  id: null,
  title: '',
  pipeline_id: null,
  stage_id: null,
  contact_id: null,
  company_id: null,
  value_cents: 0,
  value_amount: 0,
  currency: 'KES',
  status: 'open',
  expected_close_date: ''
})

const canAdd = computed(() => hasPerm('deals:add'))
const canEdit = computed(() => hasPerm('deals:edit'))
const canDelete = computed(() => hasPerm('deals:delete'))

async function loadDeals() {
  loading.value = true
  try {
    const resp = await dealsList({ page: 1, pageSize: 100, pipeline_id: pipelineFilter.value || undefined, status: statusFilter.value || undefined })
    deals.value = resp.list || []
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to load deals.', type: 'error', plain: true })
  } finally {
    loading.value = false
  }
}

async function loadReferenceData() {
  const [pResp, cResp, coResp] = await Promise.all([
    pipelinesList({ page: 1, pageSize: 100 }),
    contactsList({ page: 1, pageSize: 100 }),
    companiesList({ page: 1, pageSize: 100 })
  ])
  pipelines.value = pResp.list || []
  contacts.value = cResp.list || []
  companies.value = coResp.list || []
}

async function loadStages(pipelineId) {
  if (!pipelineId) {
    stages.value = []
    return
  }
  const resp = await stagesList({ pipeline_id: pipelineId })
  stages.value = resp || []
}

function formatMoney(cents, currency = 'KES') {
  if (cents == null) return '—'
  const amount = (Number(cents) / 100).toFixed(2)
  return `${currency} ${amount}`
}

function statusType(status) {
  const map = { open: 'primary', won: 'success', lost: 'danger' }
  return map[status] || 'info'
}

function openDealDialog(deal = null) {
  if (deal) {
    dealForm.value = { ...deal, value_amount: Number(deal.value_cents || 0) / 100 }
  } else {
    dealForm.value = { id: null, title: '', pipeline_id: pipelineFilter.value || null, stage_id: null, contact_id: null, company_id: null, value_cents: 0, value_amount: 0, currency: 'KES', status: 'open', expected_close_date: '' }
  }
  dealDialogVisible.value = true
  loadReferenceData()
}

async function saveDeal() {
  if (!dealForm.value.title.trim()) {
    ElMessage({ message: 'Title is required.', type: 'warning', plain: true })
    return
  }
  saving.value = true
  try {
    const payload = {...dealForm.value, value_cents: Math.round(Number(dealForm.value.value_amount || 0) * 100)}
    if (dealForm.value.id) {
      await dealsUpdate(dealForm.value.id, payload)
    } else {
      await dealsCreate(payload)
    }
    dealDialogVisible.value = false
    await loadDeals()
    ElMessage({ message: 'Opportunity saved.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to save opportunity.', type: 'error', plain: true })
  } finally {
    saving.value = false
  }
}

function editDeal(deal) {
  openDealDialog(deal)
}

async function deleteDeal(deal) {
  if (!await confirm(`Archive opportunity "${deal.title}"?`)) return
  try {
    await dealsDelete(deal.id)
    await loadDeals()
    ElMessage({ message: 'Deal deleted.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to delete deal.', type: 'error', plain: true })
  }
}

watch(dealForm, (val) => {
  if (val.pipeline_id) loadStages(val.pipeline_id)
}, { deep: true })
watch([statusFilter,pipelineFilter], async ([,pipelineId]) => { await Promise.all([loadDeals(),loadStages(pipelineId)]) })
function dealsForStage(stageId){return deals.value.filter(deal=>Number(deal.stage_id)===Number(stageId))}
onMounted(()=>Promise.all([loadReferenceData(),loadDeals()]))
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

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.view-tabs{display:flex;gap:3px;padding:3px;border-radius:8px;background:var(--hq-page)}.view-tabs button{min-height:28px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--hq-muted);cursor:pointer}.view-tabs button.active{background:var(--hq-selected);color:var(--hq-accent-strong)}
.pipeline-view{overflow:auto;padding:14px}.pipeline-board{display:grid;grid-auto-columns:minmax(230px,1fr);grid-auto-flow:column;gap:10px;min-width:max-content}.pipeline-column{display:grid;align-content:start;gap:8px;width:260px;min-height:260px;padding:10px;border-radius:11px;background:var(--hq-page)}.pipeline-column header{display:flex;justify-content:space-between;gap:10px;padding:4px}.pipeline-column header span{color:var(--hq-muted);font-size:11px}.pipeline-column>p{color:var(--hq-muted);font-size:11px;text-align:center}.opportunity-card{display:grid;gap:5px;padding:11px;border:1px solid var(--hq-border);border-radius:9px;background:var(--hq-surface);color:var(--hq-text);text-align:left;cursor:pointer}.opportunity-card:hover{border-color:var(--hq-accent)}.opportunity-card span{color:var(--hq-accent-strong);font-size:12px}.opportunity-card small{color:var(--hq-muted)}
@media(max-width:700px){.crm-container{padding:18px 12px calc(28px + env(safe-area-inset-bottom,0px))}.crm-header{align-items:flex-start}.card-header{align-items:stretch;flex-direction:column;gap:8px}.pipeline-view{padding:10px}.pipeline-column{width:230px}:deep(.el-dialog){width:calc(100vw - 20px)!important;margin-top:max(10px,env(safe-area-inset-top,0px))!important;max-height:calc(100dvh - 20px);overflow:auto}}

.card-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--hq-text-secondary);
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
</style>
