<template>
  <AuthLayout title="Create account">
    <form @submit.prevent="handleRegister" class="space-y-4" aria-label="Registration form">
      <FormField id="reg-email" label="Email" type="email" v-model="email" required autocomplete="email" />
      <div>
        <FormField id="reg-password" label="Password" type="password" v-model="password" required autocomplete="new-password" @blur="passwordTouched = true" hint="Min 12 characters, with uppercase, lowercase, and a digit" />
        <div v-if="passwordTouched || password" class="mt-1.5 space-y-0.5">
          <div v-for="(check, key) in { minLength: '12+ characters', hasUpper: 'Uppercase letter', hasLower: 'Lowercase letter', hasDigit: 'Number' }" :key="key" class="flex items-center gap-1.5 text-2xs" :class="passwordChecks[key as keyof typeof passwordChecks] ? 'text-success-text' : 'text-text-faint'">
            <svg v-if="passwordChecks[key as keyof typeof passwordChecks]" class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M5 13l4 4L19 7" /></svg>
            <svg v-else class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><circle cx="12" cy="12" r="10" /></svg>
            {{ check }}
          </div>
        </div>
      </div>
      <FormField id="reg-confirm" label="Confirm Password" type="password" v-model="confirmPassword" required autocomplete="new-password" @blur="confirmTouched = true" :error="confirmError" />
      <div v-if="showInviteField">
        <FormField id="reg-invite" label="Invite Token" v-model="inviteToken" :required="!openRegistration" placeholder="Paste your invite token" class="font-mono" />
      </div>
      <div v-if="error" class="text-error-text text-sm">{{ error }}</div>
      <ActionButton variant="primary" size="md" type="submit" class="w-full" :loading="loading" :disabled="!passwordStrong || !!confirmError">
        Create Account
      </ActionButton>
    </form>
    <p class="text-text-faint text-sm text-center mt-4">
      Already have an account?
      <router-link to="/login" class="text-primary-text hover:underline">Login</router-link>
    </p>
  </AuthLayout>
</template>

<script lang="ts" setup>
import { ref, onMounted, computed } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { register, checkRegistrationStatus } from '../api';
import ActionButton from '../components/ui/ActionButton.vue';
import FormField from '../components/ui/FormField.vue';
import AuthLayout from '../components/ui/AuthLayout.vue';

const email = ref('');
const password = ref('');
const confirmPassword = ref('');
const inviteToken = ref('');
const error = ref('');
const loading = ref(false);
const openRegistration = ref(false);
const emailRef = ref<HTMLInputElement | null>(null);
const router = useRouter();
const route = useRoute();

const passwordTouched = ref(false);
const confirmTouched = ref(false);

const passwordChecks = computed(() => ({
  minLength: password.value.length >= 12,
  hasUpper: /[A-Z]/.test(password.value),
  hasLower: /[a-z]/.test(password.value),
  hasDigit: /\d/.test(password.value),
}));

const passwordStrong = computed(() =>
  Object.values(passwordChecks.value).every(Boolean)
);

const confirmError = computed(() => {
  if (!confirmTouched.value || !confirmPassword.value) return '';
  return password.value !== confirmPassword.value ? 'Passwords do not match' : '';
});

const showInviteField = computed(() => !openRegistration.value || inviteToken.value.length > 0);

onMounted(async () => {
  // Check if open registration is enabled
  openRegistration.value = await checkRegistrationStatus();

  // Pre-fill invite token from URL query param
  const token = route.query.token;
  if (typeof token === 'string' && token.length > 0) {
    inviteToken.value = token;
  }

  emailRef.value?.focus();
});

async function handleRegister() {
  error.value = '';

  if (password.value !== confirmPassword.value) {
    error.value = 'Passwords do not match';
    return;
  }

  loading.value = true;
  try {
    const res = await register(
      email.value,
      password.value,
      inviteToken.value || undefined
    );
    if (res.requires_2fa_setup) {
      router.push('/2fa/setup');
    } else {
      router.push('/');
    }
  } catch (error_: unknown) {
    error.value = error_ instanceof Error ? error_.message : 'Registration failed';
  } finally {
    loading.value = false;
  }
}
</script>
