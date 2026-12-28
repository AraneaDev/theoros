<template>
  <div class="pitch-deck-layout" ref="container">
    <!-- Nav dots -->
    <div class="nav-dots" v-if="slides.length">
      <button
        v-for="(slide, i) in slides"
        :key="i"
        class="nav-dot"
        :class="{ active: i === activeSlide }"
        :title="slide.title || `Slide ${i + 1}`"
        @click="scrollToSlide(i)"
      />
    </div>

    <template v-for="(slide, i) in slides" :key="i">
      <!-- Title slide -->
      <div v-if="slide.type === 'title'" class="slide slide--gradient" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h1 v-html="slide.title" />
          <p v-if="slide.subtitle" class="lead" v-html="slide.subtitle" />
          <div v-if="slide.badges" class="badge-row">
            <span v-for="b in slide.badges" :key="b" class="badge">{{ b }}</span>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Problem slide -->
      <div v-else-if="slide.type === 'problem'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <div v-if="slide.items" class="feature-grid-deck" style="margin-top:2rem">
            <div v-for="item in slide.items" :key="item.title" class="feature-item">
              <div class="icon-circle" ><LucideIcon :name="item.icon" :size="20" /></div>
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ item.description }}</p>
              </div>
            </div>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Solution slide -->
      <div v-else-if="slide.type === 'solution'" class="slide slide--gradient" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" class="lead" v-html="slide.subtitle" />
          <div v-if="slide.badges" class="badge-row" style="margin-top:2rem">
            <span v-for="b in slide.badges" :key="b" class="badge">{{ b }}</span>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Tracking / features slide -->
      <div v-else-if="slide.type === 'tracking' || slide.type === 'features'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <div v-if="slide.items" class="feature-grid-deck">
            <div v-for="item in slide.items" :key="item.title" class="feature-item">
              <div v-if="item.icon" class="icon-circle" ><LucideIcon :name="item.icon" :size="20" /></div>
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ item.description }}</p>
              </div>
            </div>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Screenshots slide -->
      <div v-else-if="slide.type === 'screenshots'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-if="slide.title" v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <!-- Single screenshot -->
          <div v-if="slide.screenshot" style="margin-top:2rem;width:100%;max-width:900px">
            <div class="screenshot-frame">
              <img :src="withBase(slide.screenshot)" :alt="slide.screenshotCaption || ''" loading="lazy" />
            </div>
            <div v-if="slide.screenshotCaption" style="text-align:center;font-size:0.95rem;color:var(--vp-c-text-2);margin-top:1rem;font-weight:500">
              {{ slide.screenshotCaption }}
            </div>
          </div>
          <!-- Multiple screenshots with theme-aware display -->
          <div v-if="slide.screenshots" class="theme-pair" style="margin-top:2rem;width:100%;max-width:1000px">
            <figure v-for="(ss, si) in slide.screenshots" :key="si">
              <div class="screenshot-frame" :class="{ 'light-frame': !isDark }">
                <img :src="withBase(isDark ? ss.dark : ss.light)" :alt="ss.caption" loading="lazy" />
              </div>
              <figcaption>{{ ss.caption }}</figcaption>
            </figure>
          </div>
          <!-- Legacy pair: theme-aware single image -->
          <div v-else-if="slide.pair" style="margin-top:2rem;width:100%;max-width:900px">
            <figure>
              <div class="screenshot-frame" :class="{ 'light-frame': !isDark }">
                <img :src="withBase(isDark ? slide.pair.dark : slide.pair.light)" :alt="slide.pair.caption || ''" loading="lazy" />
              </div>
              <figcaption v-if="slide.pair.caption" style="text-align:center;font-size:0.85rem;color:var(--vp-c-text-2);margin-top:0.5rem;font-weight:600">{{ slide.pair.caption }}</figcaption>
            </figure>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Security slide -->
      <div v-else-if="slide.type === 'security'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <div v-if="slide.items" class="security-checklist">
            <div v-for="item in slide.items" :key="item.title" class="security-checklist-item">
              <span class="security-check">&#10003;</span>
              <span>{{ item.title }}</span>
            </div>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Integration slide -->
      <div v-else-if="slide.type === 'integration'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <div v-if="slide.code" style="margin-top:2rem;max-width:700px;width:100%;text-align:left">
            <pre style="background:var(--vp-c-bg-alt);color:var(--vp-c-text-1);border:1px solid var(--vp-c-divider);padding:1.5rem;border-radius:12px;font-size:0.95rem;line-height:1.6;overflow-x:auto"><code v-html="slide.code" /></pre>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Comparison slide -->
      <div v-else-if="slide.type === 'comparison'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
          <div v-if="slide.items" class="feature-grid-deck" style="max-width:700px">
            <div v-for="item in slide.items" :key="item.title" class="feature-item" style="text-align:left">
              <div style="font-size:1.5rem"><LucideIcon :name="item.icon" :size="24" /></div>
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ item.description }}</p>
              </div>
            </div>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Start / getting started slide -->
      <div v-else-if="slide.type === 'start'" class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-html="slide.title" />
          <div v-if="slide.steps" style="margin-top:2rem;max-width:700px;width:100%;text-align:left">
            <div v-for="(step, si) in slide.steps" :key="si" style="margin-bottom:1.5rem">
              <h3 style="font-size:1.1rem">{{ step.title }}</h3>
              <pre v-if="step.code" style="background:var(--vp-c-bg-alt);color:var(--vp-c-text-1);border:1px solid var(--vp-c-divider);padding:1rem;border-radius:8px;font-size:0.85rem;line-height:1.5;overflow-x:auto;margin-top:0.5rem"><code v-html="step.code" /></pre>
            </div>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Closing slide -->
      <div v-else-if="slide.type === 'closing'" class="slide slide--gradient" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h1 v-if="slide.title" v-html="slide.title" />
          <p v-if="slide.subtitle" class="lead" v-html="slide.subtitle" />
          <div v-if="slide.badges" class="badge-row" style="margin-top:2rem">
            <span v-for="b in slide.badges" :key="b" class="badge">{{ b }}</span>
          </div>
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>

      <!-- Generic fallback -->
      <div v-else class="slide slide--light" :ref="el => slideRefs[i] = el as HTMLElement">
        <div class="slide-inner">
          <h2 v-if="slide.title" v-html="slide.title" />
          <p v-if="slide.subtitle" v-html="slide.subtitle" />
        </div>
        <div class="slide-number">{{ i + 1 }} / {{ slides.length }}</div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useData, withBase } from 'vitepress'
import LucideIcon from '../components/LucideIcon.vue'

interface SlideItem {
  icon?: string
  iconBg?: string
  title: string
  description: string
}

interface SlideStep {
  title: string
  code?: string
}

interface Slide {
  type: string
  title?: string
  subtitle?: string
  badges?: string[]
  items?: SlideItem[]
  screenshot?: string
  screenshotCaption?: string
  pair?: { dark: string; light: string; caption?: string; darkCaption?: string; lightCaption?: string }
  screenshots?: Array<{ dark: string; light: string; caption: string }>
  code?: string
  steps?: SlideStep[]
}

const { frontmatter, isDark } = useData()
const slides = computed<Slide[]>(() => frontmatter.value.slides || [])
const activeSlide = ref(0)
const slideRefs = ref<(HTMLElement | null)[]>([])
const container = ref<HTMLElement>()

onMounted(() => {
  slideRefs.value = new Array(slides.value.length).fill(null)

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const idx = slideRefs.value.indexOf(entry.target as HTMLElement)
          if (idx !== -1) activeSlide.value = idx
        }
      }
    },
    { threshold: 0.5 }
  )

  setTimeout(() => {
    slideRefs.value.forEach((el) => {
      if (el) observer.observe(el)
    })
  }, 100)

  onUnmounted(() => observer.disconnect())
})

function scrollToSlide(i: number) {
  slideRefs.value[i]?.scrollIntoView({ behavior: 'smooth' })
}
</script>
