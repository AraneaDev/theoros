<template>
  <FormModal :show="show" title="" max-width="lg" @close="$emit('close')">
    <!-- Step indicators -->
    <div class="flex items-center justify-center gap-2 mb-6">
      <div v-for="s in 3" :key="s"
           :class="['w-2 h-2 rounded-full transition-colors', s <= step ? 'bg-primary' : 'bg-surface-raised']">
      </div>
    </div>

    <!-- Step 1: Copy snippet -->
    <div v-if="step === 1">
        <h2 class="text-lg font-bold text-text-primary mb-2">Add the tracking snippet</h2>
        <p class="text-text-muted text-sm mb-4">Copy this into your site's <code class="text-primary-text">&lt;head&gt;</code> tag:</p>
        <div class="bg-surface-alt rounded-lg p-3 font-mono text-xs text-success-text border border-border-default relative">
          <code>{{ snippetCode }}</code>
          <button @click="copySnippet"
                  class="absolute top-2 right-2 text-text-faint hover:text-text-primary transition-colors text-xs px-2 py-1 bg-surface-card rounded">
            {{ copied ? 'Copied!' : 'Copy' }}
          </button>
        </div>

        <div class="mt-4 text-xs text-text-faint">
          <p class="font-semibold text-text-muted mb-1">Framework examples:</p>
          <p><span class="text-text-muted">HTML:</span> Paste in <code class="text-text-muted">&lt;head&gt;</code></p>
          <p><span class="text-text-muted">React:</span> Add to <code class="text-text-muted">index.html</code> or use <code class="text-text-muted">useEffect</code></p>
          <p><span class="text-text-muted">Vue:</span> Add to <code class="text-text-muted">index.html</code> or <code class="text-text-muted">App.vue</code> onMounted</p>
        </div>

        <div class="flex gap-2 mt-6">
          <ActionButton variant="ghost" size="md" class="flex-1" @click="$emit('close')"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4l10 8-10 8V4z" /><line x1="19" y1="5" x2="19" y2="19" /></svg></template>Skip</ActionButton>
          <ActionButton variant="primary" size="md" class="flex-1" @click="step = 2"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7" /></svg></template>Next</ActionButton>
        </div>
      </div>

      <!-- Step 2: Verify connection -->
      <div v-else-if="step === 2">
        <h2 class="text-lg font-bold text-text-primary mb-2">Verify your setup</h2>
        <p class="text-text-muted text-sm mb-4">Send a test event to confirm the pipeline works:</p>

        <ActionButton variant="success" size="md" class="w-full mb-4" :loading="testSending" @click="sendTest">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg></template>
          {{ testSent ? 'Test event sent!' : 'Send Test Event' }}
        </ActionButton>

        <div v-if="testSent" class="bg-success-bg/20 border border-success-border rounded-lg p-3 text-sm text-success-text mb-4">
          Test event received! Your pipeline is working.
        </div>

        <div v-if="testError" class="bg-error-bg/20 border border-error-border rounded-lg p-3 text-sm text-error-text mb-4">
          {{ testError }}
        </div>

        <p class="text-text-faint text-xs mb-4">This sends a synthetic pageview event using your project's API key.</p>

        <div class="flex gap-2">
          <ActionButton variant="secondary" size="md" class="flex-1" @click="step = 1"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 19l-7-7 7-7" /></svg></template>Back</ActionButton>
          <ActionButton variant="primary" size="md" class="flex-1" @click="step = 3">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7" /></svg></template>
            {{ testSent ? 'Next' : 'Skip' }}
          </ActionButton>
        </div>
      </div>

      <!-- Step 3: Done -->
      <div v-else>
        <div class="text-center py-4">
          <svg class="w-10 h-10 mb-3 text-primary-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" /></svg>
          <h2 class="text-lg font-bold text-text-primary mb-2">You're all set!</h2>
          <p class="text-text-muted text-sm mb-2">Your project is ready to receive events.</p>
          <p class="text-text-faint text-xs">Events will appear on the dashboard in real-time once your site starts sending them.</p>
        </div>

        <ActionButton variant="primary" size="md" class="w-full mt-4" @click="$emit('close')">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg></template>
          Go to Dashboard
        </ActionButton>
      </div>
  </FormModal>
</template>

<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { sendTestEvent, fetchSdkSri, fetchApiKey, API_URL } from '../api'
import ActionButton from './ui/ActionButton.vue'
import FormModal from './ui/FormModal.vue'

const props = defineProps<{
  projectId: string
  apiKey?: string
  show: boolean
}>()

defineEmits(['close'])

const step = ref(1)
const copied = ref(false)
const testSending = ref(false)
const testSent = ref(false)
const testError = ref('')
const sriHash = ref('')

const resolvedApiKey = ref(props.apiKey ?? '')

const snippetUrl = computed(() => {
  const base = API_URL.replace('/api/v1', '').replace('/v1', '')
  return base.startsWith('http') ? base : globalThis.location.origin + base
})

const snippetCode = computed(() => {
  const integrity = sriHash.value ? ` integrity="${sriHash.value}" crossorigin="anonymous"` : ''
  return `<script src="${snippetUrl.value}/t.js" data-key="${resolvedApiKey.value}"${integrity}><` + '/script>'
})

onMounted(() => {
  fetchSdkSri().then(res => { sriHash.value = res.hash }).catch(() => {})
  if (!resolvedApiKey.value) {
    fetchApiKey(props.projectId).then(res => { resolvedApiKey.value = res.api_key }).catch(() => {})
  }
})

async function copySnippet() {
  try {
    await globalThis.navigator.clipboard.writeText(snippetCode.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Clipboard API not available
  }
}

async function sendTest() {
  testSending.value = true
  testError.value = ''
  try {
    await sendTestEvent(props.projectId)
    testSent.value = true
  } catch (error) {
    testError.value = error instanceof Error ? error.message : 'Failed to send test event'
  } finally {
    testSending.value = false
  }
}
</script>
