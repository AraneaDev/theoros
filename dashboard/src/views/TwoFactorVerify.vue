<template>
  <AuthLayout title="Two-Factor Authentication" subtitle="Enter the code from your authenticator app">
    <form @submit.prevent="handleVerify" class="space-y-4">
      <FormField ref="codeRef" v-model="code" type="text" inputmode="numeric" maxlength="8" placeholder="000000" required class="text-center text-lg tracking-widest" />
      <div v-if="error" class="text-error-text text-sm">{{ error }}</div>
      <ActionButton variant="primary" size="md" type="submit" class="w-full" :loading="verifying">
        Verify
      </ActionButton>
    </form>

    <p class="text-text-faint text-xs text-center mt-4">Lost your device? Use a backup code</p>
  </AuthLayout>
</template>

<script lang="ts" setup>
import { ref, onMounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { verify2FALogin } from '../api';
import ActionButton from '../components/ui/ActionButton.vue';
import FormField from '../components/ui/FormField.vue';
import AuthLayout from '../components/ui/AuthLayout.vue';

const router = useRouter();

const code = ref('');
const error = ref('');
const verifying = ref(false);
const codeRef = ref<InstanceType<typeof FormField> | null>(null);

onMounted(() => nextTick(() => (codeRef.value?.$el?.querySelector('input') as HTMLInputElement)?.focus()));

async function handleVerify() {
  error.value = '';
  verifying.value = true;
  try {
    await verify2FALogin(code.value);
    router.push('/');
  } catch (error_: unknown) {
    error.value = error_ instanceof Error ? error_.message : 'Verification failed';
    nextTick(() => { code.value = ''; (codeRef.value?.$el?.querySelector('input') as HTMLInputElement)?.focus(); });
  } finally {
    verifying.value = false;
  }
}
</script>
