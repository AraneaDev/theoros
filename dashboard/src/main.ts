import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from './router'
import { setUnauthorizedHandler } from './api'
import { tooltip } from './directives/tooltip'
import { useToast } from './composables/useToast'

// Set up 401 handler to use Vue Router instead of window.location
const toast = useToast()
setUnauthorizedHandler(() => {
    toast.warning('Session expired, please log in again')
    router.push('/login')
})

createApp(App).use(router).directive('tooltip', tooltip).mount('#app')
