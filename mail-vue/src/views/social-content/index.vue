<template>
  <el-scrollbar class="social-scroll">
    <main class="social-page">
      <header class="social-head">
        <div>
          <p class="eyebrow">XPASS HQ / CRM / GROWTH</p>
          <h1>Social content plan</h1>
          <p>Plan what XPass will post, where it will appear, and when it is due. Publishing stays manual.</p>
        </div>
        <el-button v-perm="'social-content:add'" type="primary" @click="openEditor()">Plan a post</el-button>
      </header>

      <section class="summary" aria-label="Content plan summary">
        <article><span>Upcoming</span><strong>{{ upcomingCount }}</strong></article>
        <article><span>Ready</span><strong>{{ readyCount }}</strong></article>
        <article><span>Ideas</span><strong>{{ ideaCount }}</strong></article>
        <article><span>Published</span><strong>{{ publishedCount }}</strong></article>
      </section>

      <section class="plan-panel">
        <header class="plan-toolbar">
          <div class="view-tabs" role="tablist" aria-label="Post status">
            <button v-for="option in filters" :key="option.value" type="button" :class="{active: filter === option.value}" @click="filter = option.value">{{ option.label }}</button>
          </div>
          <el-button text circle icon="refresh" :loading="loading" aria-label="Refresh content plan" @click="load" />
        </header>

        <div v-if="loading" class="plan-empty">Loading content plan…</div>
        <div v-else-if="!visiblePosts.length" class="plan-empty">
          <strong>No posts here yet.</strong>
          <span>Capture an idea now and add the date when it is ready.</span>
        </div>
        <div v-else class="post-list">
          <article v-for="post in visiblePosts" :key="post.id" class="post-card">
            <div class="date-block" :class="{'is-unscheduled': !post.scheduled_at}">
              <span>{{ post.scheduled_at ? datePart(post.scheduled_at, 'month') : 'NO' }}</span>
              <strong>{{ post.scheduled_at ? datePart(post.scheduled_at, 'day') : 'DATE' }}</strong>
              <small>{{ post.scheduled_at ? timePart(post.scheduled_at) : 'Idea' }}</small>
            </div>
            <div class="post-main">
              <div class="post-title-row">
                <div>
                  <h2>{{ post.title }}</h2>
                  <p>{{ post.content }}</p>
                </div>
                <span class="status" :class="`status-${post.status}`">{{ post.status }}</span>
              </div>
              <div class="post-meta">
                <span v-for="platform in post.platforms" :key="platform" class="platform">{{ platform }}</span>
                <a v-if="post.asset_url" :href="post.asset_url" target="_blank" rel="noopener">Open linked media</a>
                <span class="owner">{{ post.owner_name || post.owner_email || 'Unassigned' }}</span>
              </div>
            </div>
            <div class="post-actions">
              <el-button v-perm="'social-content:edit'" @click="openEditor(post)">Edit</el-button>
              <el-button v-perm="'social-content:delete'" text type="danger" @click="archive(post)">Archive</el-button>
            </div>
          </article>
        </div>
      </section>
    </main>

    <el-dialog v-model="editorOpen" :title="form.id ? 'Edit planned post' : 'Plan a post'" width="620px" append-to-body>
      <el-form label-position="top">
        <el-form-item label="Working title" required><el-input v-model="form.title" maxlength="160" /></el-form-item>
        <el-form-item label="Planned content" required><el-input v-model="form.content" type="textarea" :rows="6" maxlength="5000" show-word-limit /></el-form-item>
        <el-form-item label="Social channels" required>
          <el-checkbox-group v-model="form.platforms" class="channel-grid">
            <el-checkbox v-for="channel in channels" :key="channel" :label="channel" :value="channel">{{ channel }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="Due to post"><el-date-picker v-model="form.scheduled_at" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" placeholder="Choose date and time" style="width: 100%" /></el-form-item>
          <el-form-item label="Status"><el-select v-model="form.status" style="width: 100%"><el-option v-for="item in statuses" :key="item" :label="item" :value="item" /></el-select></el-form-item>
        </div>
        <el-form-item label="Photo or video link"><el-input v-model="form.asset_url" placeholder="Drive, Canva, Dropbox, or final media URL" /></el-form-item>
        <el-form-item label="Owner"><el-select v-model="form.owner_id" filterable clearable placeholder="Choose the responsible person" style="width: 100%"><el-option v-for="member in members" :key="member.userId" :label="member.label" :value="member.userId" /></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editorOpen = false">Cancel</el-button>
        <el-button type="primary" :loading="saving" @click="save">Save plan</el-button>
      </template>
    </el-dialog>
  </el-scrollbar>
</template>

<script setup>
import {computed, onMounted, reactive, ref} from 'vue'
import {ElMessage} from 'element-plus'
import {socialContentCreate, socialContentDelete, socialContentList, socialContentUpdate} from '@/request/social-content.js'
import {useTeamMembers} from '@/composables/use-team-members.js'
import {useConfirm} from '@/composables/use-confirm.js'

const posts = ref([])
const loading = ref(false)
const saving = ref(false)
const editorOpen = ref(false)
const filter = ref('active')
const {members, loadMembers} = useTeamMembers()
const {confirm} = useConfirm()
const channels = ['instagram', 'facebook', 'x', 'linkedin', 'tiktok', 'youtube']
const statuses = ['idea', 'draft', 'ready', 'published', 'cancelled']
const filters = [{label: 'Active', value: 'active'}, {label: 'Ideas', value: 'idea'}, {label: 'Ready', value: 'ready'}, {label: 'Published', value: 'published'}, {label: 'All', value: 'all'}]
const form = reactive({id: null, title: '', content: '', platforms: [], scheduled_at: null, asset_url: '', status: 'idea', owner_id: null})

const visiblePosts = computed(() => posts.value.filter(post => {
  if (filter.value === 'all') return true
  if (filter.value === 'active') return !['published', 'cancelled'].includes(post.status)
  return post.status === filter.value
}))
const upcomingCount = computed(() => posts.value.filter(post => post.scheduled_at && !['published', 'cancelled'].includes(post.status)).length)
const readyCount = computed(() => posts.value.filter(post => post.status === 'ready').length)
const ideaCount = computed(() => posts.value.filter(post => post.status === 'idea').length)
const publishedCount = computed(() => posts.value.filter(post => post.status === 'published').length)

async function load() {
  loading.value = true
  try { posts.value = await socialContentList() || [] }
  catch (error) { ElMessage({message: error.message || 'Could not load the content plan.', type: 'error', plain: true}) }
  finally { loading.value = false }
}

function openEditor(post = null) {
  Object.assign(form, post ? {...post, platforms: [...(post.platforms || [])]} : {id: null, title: '', content: '', platforms: [], scheduled_at: null, asset_url: '', status: 'idea', owner_id: null})
  editorOpen.value = true
}

async function save() {
  if (!form.title.trim() || !form.content.trim() || !form.platforms.length) {
    ElMessage({message: 'Add a title, the planned content, and at least one channel.', type: 'warning', plain: true}); return
  }
  saving.value = true
  try {
    const payload = {...form, platforms: [...form.platforms]}
    if (form.id) await socialContentUpdate(form.id, payload)
    else await socialContentCreate(payload)
    editorOpen.value = false
    await load()
    ElMessage({message: 'Content plan saved.', type: 'success', plain: true})
  } catch (error) { ElMessage({message: error.message || 'Could not save the planned post.', type: 'error', plain: true}) }
  finally { saving.value = false }
}

async function archive(post) {
  if (!await confirm(`Archive “${post.title}”?`)) return
  await socialContentDelete(post.id)
  await load()
}

function datePart(value, part) { return new Intl.DateTimeFormat('en-KE', part === 'month' ? {month: 'short'} : {day: '2-digit'}).format(new Date(value.replace(' ', 'T'))) }
function timePart(value) { return new Intl.DateTimeFormat('en-KE', {hour: '2-digit', minute: '2-digit'}).format(new Date(value.replace(' ', 'T'))) }

onMounted(() => { load(); loadMembers() })
</script>

<style scoped>
.social-scroll{height:100%;background:var(--hq-page)}.social-page{width:min(1180px,100%);margin:auto;padding:28px clamp(18px,3vw,40px) 48px;color:var(--hq-text)}
.social-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}.social-head h1{margin:3px 0 6px;font-size:clamp(26px,3vw,36px);letter-spacing:-.04em}.social-head p{margin:0;color:var(--hq-muted);max-width:650px;line-height:1.5}.eyebrow{font-size:10px!important;font-weight:700;letter-spacing:.1em;color:var(--hq-accent-strong)!important}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:24px 0}.summary article{display:grid;gap:7px;padding:16px;border:1px solid var(--hq-border);border-radius:12px;background:var(--hq-surface)}.summary span{color:var(--hq-muted);font-size:12px}.summary strong{font-size:26px;font-variant-numeric:tabular-nums}
.plan-panel{border:1px solid var(--hq-border);border-radius:14px;background:var(--hq-surface);overflow:hidden}.plan-toolbar{display:flex;align-items:center;justify-content:space-between;padding:12px;border-bottom:1px solid var(--hq-border)}.view-tabs{display:flex;gap:4px;overflow:auto}.view-tabs button{min-height:36px;padding:0 13px;border:0;border-radius:8px;background:transparent;color:var(--hq-muted);cursor:pointer}.view-tabs button.active{background:var(--hq-selected);color:var(--hq-accent-strong)}
.post-list{display:grid}.post-card{display:grid;grid-template-columns:74px minmax(0,1fr) auto;gap:16px;align-items:center;padding:16px;border-bottom:1px solid var(--hq-border)}.post-card:last-child{border-bottom:0}.date-block{display:grid;place-items:center;padding:8px;border-radius:10px;background:var(--hq-page);font-variant-numeric:tabular-nums}.date-block span,.date-block small{font-size:10px;color:var(--hq-muted);text-transform:uppercase}.date-block strong{font-size:22px}.date-block.is-unscheduled{opacity:.72}.post-main{min-width:0}.post-title-row{display:flex;gap:14px;justify-content:space-between}.post-title-row h2{margin:0;font-size:15px}.post-title-row p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:5px 0 0;color:var(--hq-muted);font-size:12.5px;line-height:1.45}.status,.platform{padding:3px 8px;border-radius:999px;background:var(--hq-hover);font-size:10px;text-transform:capitalize}.status-ready{color:#22c55e}.status-cancelled{color:var(--hq-danger)}.post-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px}.post-meta a{color:var(--hq-accent-strong);font-size:11px}.owner{margin-left:auto;color:var(--hq-muted);font-size:11px}.post-actions{display:flex;gap:4px}.plan-empty{display:grid;place-items:center;gap:6px;min-height:260px;padding:30px;color:var(--hq-muted);text-align:center}.form-grid{display:grid;grid-template-columns:1.3fr .7fr;gap:12px}.channel-grid{display:grid;grid-template-columns:repeat(3,1fr);width:100%}
@media(max-width:700px){.social-page{padding:18px 12px calc(28px + env(safe-area-inset-bottom,0px))}.social-head{display:grid}.social-head :deep(.el-button){width:100%;min-height:44px}.summary{grid-template-columns:repeat(2,1fr);margin:16px 0}.post-card{grid-template-columns:58px minmax(0,1fr);align-items:start;padding:13px;gap:11px}.post-actions{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr}.post-actions :deep(.el-button){min-height:44px;margin:0}.post-title-row{display:grid;gap:8px}.post-title-row .status{width:max-content}.post-meta .owner{width:100%;margin:3px 0 0}.form-grid,.channel-grid{grid-template-columns:1fr 1fr}:deep(.el-dialog){width:calc(100vw - 20px)!important;margin-top:max(10px,env(safe-area-inset-top,0px))!important;max-height:calc(100dvh - 20px);overflow:auto}}
</style>
