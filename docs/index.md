---
layout: page
---
<script setup>
import { onMounted } from 'vue'
import { withBase } from 'vitepress'
onMounted(() => {
  const lang = navigator.language?.startsWith('nl') ? 'nl' : 'en'
  window.location.replace(withBase(`/${lang}/`))
})
</script>
