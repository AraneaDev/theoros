<template>
  <AuthLayout width="md" title="Set Up Two-Factor Authentication" :subtitle="!backupCodes ? 'Scan the QR code with your authenticator app' : undefined">
    <!-- Step 1: Setup -->
    <template v-if="!backupCodes">
      <div v-if="loading" class="text-center text-text-muted py-8">Loading...</div>

      <div v-else-if="setupData">
        <div class="flex justify-center mb-4">
          <img :src="setupData.qr_code" alt="QR Code" class="rounded bg-white p-2" />
        </div>

        <div class="mb-6">
          <label class="block text-text-muted text-xs mb-1">Manual entry code</label>
          <div class="bg-surface-raised rounded px-3 py-2 font-mono text-sm text-text-secondary break-all select-all">
            {{ setupData.secret }}
          </div>
        </div>

        <form @submit.prevent="handleVerify" class="space-y-4">
          <FormField ref="codeRef" v-model="code" type="text" label="Verification code" inputmode="numeric" maxlength="6" placeholder="000000" required class="text-center text-lg tracking-widest" />
          <div v-if="error" class="text-error-text text-sm">{{ error }}</div>
          <ActionButton variant="primary" size="md" type="submit" class="w-full" :loading="verifying">
            Verify
          </ActionButton>
        </form>
      </div>

      <div v-if="error && !setupData" class="text-error-text text-sm text-center">{{ error }}</div>
    </template>

    <!-- Step 2: Backup Codes -->
    <template v-else>
      <h2 class="text-2xl font-semibold tracking-tight text-text-primary mb-2">Backup Codes</h2>
      <div class="bg-warning-bg border border-warning-border rounded p-3 mb-4">
        <p class="text-warning-text text-sm font-medium">Save these codes -- they won't be shown again</p>
      </div>

      <div class="bg-surface-raised rounded p-4 mb-4">
        <ul class="space-y-1">
          <li v-for="bcode in backupCodes" :key="bcode" class="font-mono text-text-secondary text-sm">{{ bcode }}</li>
        </ul>
      </div>

      <ActionButton variant="secondary" size="md" class="w-full mb-3" @click="copyBackupCodes">
        {{ copied ? 'Copied!' : 'Copy Codes' }}
      </ActionButton>

      <ActionButton variant="primary" size="md" class="w-full" @click="router.push('/')">
        Continue
      </ActionButton>
    </template>
  </AuthLayout>
</template>

<script lang="ts" setup>
import { ref, onMounted, nextTick, watch } from 'vue';
import { useRouter } from 'vue-router';
import { fetch2FASetup, verify2FASetup } from '../api';
import ActionButton from '../components/ui/ActionButton.vue';
import FormField from '../components/ui/FormField.vue';
import AuthLayout from '../components/ui/AuthLayout.vue';

const router = useRouter();

const setupData = ref<{ secret: string; qr_code: string } | null>(null);
const code = ref('');
const codeRef = ref<InstanceType<typeof FormField> | null>(null);

// Focus code input once setup data loads
watch(setupData, (v) => { if (v) nextTick(() => (codeRef.value?.$el?.querySelector('input') as HTMLInputElement)?.focus()); });
const error = ref('');
const loading = ref(true);
const verifying = ref(false);
const backupCodes = ref<string[] | null>(null);
const copied = ref(false);

onMounted(async () => {
  try {
    setupData.value = await fetch2FASetup();
  } catch (error_: unknown) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to load 2FA setup';
  } finally {
    loading.value = false;
  }
});

async function handleVerify() {
  error.value = '';
  verifying.value = true;
  try {
    const result = await verify2FASetup(code.value);
    backupCodes.value = result.backup_codes;
  } catch (error_: unknown) {
    error.value = error_ instanceof Error ? error_.message : 'Verification failed';
  } finally {
    verifying.value = false;
  }
}

async function copyBackupCodes() {
  if (backupCodes.value) {
    await globalThis.navigator.clipboard.writeText(backupCodes.value.join('\n'));
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 2000);
  }
}
</script>
