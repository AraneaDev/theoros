<template>
  <AuthLayout title="Log in">
    <form @submit.prevent="handleLogin" class="space-y-4" aria-label="Login form">
      <FormField id="login-email" label="Email" type="email" v-model="email" required autocomplete="email" @focus="clearDemoCredentials" :class="isPrefilled ? 'text-text-muted' : ''" />
      <FormField id="login-password" label="Password" type="password" v-model="password" required autocomplete="current-password" @focus="clearDemoCredentials" :class="isPrefilled ? 'text-text-muted' : ''" />
      <div v-if="error" class="text-error-text text-sm">{{ error }}</div>
      <ActionButton variant="primary" size="md" type="submit" class="w-full">
          Log in
      </ActionButton>
    </form>
    <p v-if="isPrefilled" class="text-text-faint text-xs text-center mt-4">Demo credentials prefilled. Click to enter your own.</p>
    <p class="text-text-faint text-sm text-center mt-4">
      Need an account?
      <router-link to="/register" class="text-primary-text underline hover:no-underline">Create account</router-link>
    </p>
  </AuthLayout>
</template>

<script lang="ts" setup>
import { ref, onMounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { login, checkDemoExists } from '../api';
import ActionButton from '../components/ui/ActionButton.vue';
import FormField from '../components/ui/FormField.vue';
import AuthLayout from '../components/ui/AuthLayout.vue';

const email = ref('');
const password = ref('');
const error = ref('');
const emailRef = ref<HTMLInputElement | null>(null);
const passwordRef = ref<HTMLInputElement | null>(null);
const isPrefilled = ref(false);
const router = useRouter();

function isLocalhost(): boolean {
    const hostname = globalThis.location.hostname;
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

onMounted(async () => {
    // Only prefill demo credentials on localhost for security
    if (!isLocalhost()) return;

    const demoExists = await checkDemoExists();
    if (demoExists) {
        email.value = 'demo@example.com';
        password.value = 'demo';
        isPrefilled.value = true;
    }
    nextTick(() => emailRef.value?.focus());
});

function clearDemoCredentials() {
    if (isPrefilled.value) {
        email.value = '';
        password.value = '';
        isPrefilled.value = false;
    }
}

async function handleLogin() {
    try {
        const res = await login(email.value, password.value);
        if (res.requires_2fa) router.push('/2fa/verify');
        else if (res.requires_2fa_setup) router.push('/2fa/setup');
        else router.push('/');
    } catch (error_: unknown) {
        error.value = error_ instanceof Error ? error_.message : 'Login failed';
        nextTick(() => passwordRef.value?.focus());
    }
}
</script>
