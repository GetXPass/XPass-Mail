<template>
  <el-scrollbar class="followup-scroll">
    <main class="followup-page">
      <header class="page-head">
        <div><p class="eyebrow">XPASS HQ / CRM</p><h1>Follow-ups</h1><p>Every promised call, proposal and check-in in one working queue.</p></div>
        <div class="head-actions"><el-checkbox v-model="mineOnly" label="Assigned to me" @change="load" /><el-button text circle icon="refresh" :loading="loading" aria-label="Refresh follow-ups" @click="load" /></div>
      </header>

      <section class="summary" aria-label="Follow-up summary">
        <button v-for="item in summary" :key="item.key" type="button" :class="{active:bucket===item.key, danger:item.key==='overdue'&&item.count}" @click="bucket=item.key">
          <span>{{ item.label }}</span><strong>{{ item.count }}</strong><small>{{ item.hint }}</small>
        </button>
      </section>

      <section class="queue-panel" v-loading="loading">
        <header class="queue-head"><div><strong>{{ activeSummary.label }}</strong><span>{{ activeSummary.hint }}</span></div><span>{{ visibleRows.length }} {{ visibleRows.length === 1 ? 'item' : 'items' }}</span></header>
        <div v-if="error" class="queue-empty"><strong>Follow-ups could not load.</strong><button type="button" @click="load">Try again</button></div>
        <div v-else-if="!visibleRows.length" class="queue-empty"><strong>Nothing in {{ activeSummary.label.toLowerCase() }}.</strong><span>New follow-ups appear here when they are added from a lead profile.</span></div>
        <div v-else class="queue-list">
          <article v-for="item in visibleRows" :key="item.id" :class="{completed:item.status==='completed',overdue:isOverdue(item)}">
            <button v-perm="'leads:edit'" type="button" class="check" :aria-label="item.status==='completed'?'Reopen follow-up':'Complete follow-up'" @click="toggle(item)">{{ item.status === 'completed' ? '✓' : '' }}</button>
            <button type="button" class="followup-main" @click="openLead(item)"><span class="priority" :class="`p-${item.priority||'normal'}`">{{ item.priority || 'normal' }}</span><strong>{{ item.next_action }}</strong><small>{{ item.lead_name }}<template v-if="item.company"> · {{ item.company }}</template></small><p v-if="item.note">{{ item.note }}</p></button>
            <div class="followup-meta"><strong>{{ dateLabel(item) }}</strong><span>{{ item.due_time || 'Any time' }}</span><small>{{ item.assignee_name || item.assignee_email || 'Unassigned' }}</small></div>
          </article>
        </div>
      </section>
    </main>
  </el-scrollbar>
</template>

<script setup>
import {computed, onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import {ElMessage} from 'element-plus'
import {leadFollowupsList, leadFollowupUpdate} from '@/request/leads.js'

const router=useRouter()
const rows=ref([]), loading=ref(false), error=ref(false), bucket=ref('today'), mineOnly=ref(false)
const today=()=>{const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const grouped=computed(()=>({
  today:rows.value.filter(x=>x.status==='open'&&x.due_date===today()),
  overdue:rows.value.filter(x=>x.status==='open'&&x.due_date<today()),
  upcoming:rows.value.filter(x=>x.status==='open'&&x.due_date>today()),
  completed:rows.value.filter(x=>x.status==='completed')
}))
const summary=computed(()=>[
  {key:'today',label:'Today',count:grouped.value.today.length,hint:'Due before the day ends'},
  {key:'overdue',label:'Overdue',count:grouped.value.overdue.length,hint:'Needs attention now'},
  {key:'upcoming',label:'Upcoming',count:grouped.value.upcoming.length,hint:'Planned next actions'},
  {key:'completed',label:'Completed',count:grouped.value.completed.length,hint:'Recently closed loops'}
])
const activeSummary=computed(()=>summary.value.find(x=>x.key===bucket.value)||summary.value[0])
const visibleRows=computed(()=>grouped.value[bucket.value]||[])

async function load(){loading.value=true;error.value=false;try{rows.value=await leadFollowupsList({bucket:'all',assignee:mineOnly.value?'me':undefined})||[]}catch(e){error.value=true}finally{loading.value=false}}
async function toggle(item){try{await leadFollowupUpdate(item.lead_id,item.id,{status:item.status==='completed'?'open':'completed'});await load();ElMessage({message:item.status==='completed'?'Follow-up reopened.':'Follow-up completed.',type:'success',plain:true})}catch(e){ElMessage({message:e.message||'Could not update the follow-up.',type:'error',plain:true})}}
function openLead(item){router.push({name:'crm-leads',query:{open:item.lead_id}})}
function isOverdue(item){return item.status==='open'&&item.due_date<today()}
function dateLabel(item){if(item.status==='completed')return item.completed_at?'Completed '+formatDate(item.completed_at):'Completed';if(item.due_date===today())return 'Today';if(isOverdue(item))return 'Overdue · '+formatDate(item.due_date);return formatDate(item.due_date)}
function formatDate(value){const d=new Date(String(value).length===10?`${value}T12:00:00`:value);return Number.isNaN(d.getTime())?value:new Intl.DateTimeFormat('en-KE',{day:'numeric',month:'short',year:'numeric'}).format(d)}
onMounted(load)
</script>

<style scoped>
.followup-scroll{height:100%;background:var(--hq-page)}.followup-page{width:min(1180px,100%);margin:auto;padding:28px clamp(18px,3vw,40px) 48px;color:var(--hq-text)}.page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}.page-head h1{margin:3px 0 6px;font-size:clamp(26px,3vw,36px);letter-spacing:-.04em}.page-head p{margin:0;color:var(--hq-muted);line-height:1.5}.eyebrow{font-size:10px!important;font-weight:700;letter-spacing:.1em;color:var(--hq-accent-strong)!important}.head-actions{display:flex;align-items:center;gap:10px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:24px 0}.summary button{display:grid;gap:5px;padding:15px;border:1px solid var(--hq-border);border-radius:12px;background:var(--hq-surface);color:var(--hq-text);text-align:left;cursor:pointer}.summary button:hover,.summary button.active{border-color:var(--hq-accent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--hq-accent) 40%,transparent)}.summary button.danger strong{color:var(--hq-danger)}.summary span,.summary small{color:var(--hq-muted);font-size:11px}.summary strong{font-size:25px;font-variant-numeric:tabular-nums}.queue-panel{overflow:hidden;min-height:280px;border:1px solid var(--hq-border);border-radius:14px;background:var(--hq-surface)}.queue-head{display:flex;align-items:center;justify-content:space-between;padding:15px 17px;border-bottom:1px solid var(--hq-border)}.queue-head div{display:grid;gap:3px}.queue-head span{color:var(--hq-muted);font-size:11px}.queue-list{display:grid}.queue-list article{display:grid;grid-template-columns:auto minmax(0,1fr) 180px;gap:13px;align-items:center;padding:15px 17px;border-bottom:1px solid var(--hq-border)}.queue-list article:last-child{border-bottom:0}.queue-list article.completed{opacity:.65}.queue-list article.completed .followup-main strong{text-decoration:line-through}.check{display:grid;width:24px;height:24px;place-items:center;border:1px solid var(--hq-border);border-radius:50%;background:transparent;color:var(--hq-success);cursor:pointer}.overdue .check{border-color:color-mix(in srgb,var(--hq-danger) 55%,var(--hq-border))}.followup-main{display:grid;min-width:0;gap:4px;padding:0;border:0;background:transparent;color:var(--hq-text);text-align:left;cursor:pointer}.followup-main strong,.followup-main small,.followup-main p{overflow:hidden;margin:0;text-overflow:ellipsis;white-space:nowrap}.followup-main small,.followup-main p{color:var(--hq-muted);font-size:11px}.priority{width:max-content;padding:2px 6px;border-radius:999px;background:var(--hq-hover);color:var(--hq-muted);font-size:9px;text-transform:uppercase}.priority.p-high{color:var(--hq-danger)}.priority.p-low{color:var(--hq-muted)}.followup-meta{display:grid;gap:3px;text-align:right}.followup-meta strong{font-size:12px}.followup-meta span,.followup-meta small{color:var(--hq-muted);font-size:10px}.queue-empty{display:grid;min-height:250px;place-items:center;align-content:center;gap:8px;padding:30px;color:var(--hq-muted);text-align:center}.queue-empty button{border:0;background:transparent;color:var(--hq-accent-strong);cursor:pointer}
@media(max-width:700px){.followup-page{padding:18px 12px calc(30px + env(safe-area-inset-bottom,0px))}.page-head{display:grid}.head-actions{justify-content:space-between}.summary{grid-template-columns:repeat(2,1fr);margin:16px 0}.queue-list article{grid-template-columns:auto minmax(0,1fr);padding:13px}.followup-meta{grid-column:2;text-align:left;grid-template-columns:auto auto;align-items:center}.followup-meta small{grid-column:1/-1}.followup-main p{white-space:normal}}
</style>
