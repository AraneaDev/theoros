<template>
  <div :class="{ 'hide-search': hideSearch }">
    <Layout>
      <template v-if="customLayout" #page-top>
        <PitchDeckLayout v-if="customLayout === 'pitch-deck'" />
        <OnePagerLayout v-else-if="customLayout === 'one-pager'" />
      </template>
    </Layout>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import PitchDeckLayout from './layouts/PitchDeckLayout.vue'
import OnePagerLayout from './layouts/OnePagerLayout.vue'

const { Layout } = DefaultTheme
const { frontmatter } = useData()
const customLayout = computed(() => frontmatter.value.customLayout)
const hideSearch = computed(() => frontmatter.value.hideSearch)
</script>
