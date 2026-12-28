<template>
  <div class="one-pager-layout">
    <!-- Header -->
    <div class="header">
      <div class="header-left">
        <div class="logo">UT</div>
        <h1>Usage Tracker</h1>
      </div>
      <div class="header-right">
        <div class="label">{{ fm.headerLabel || 'Executive Summary' }}</div>
      </div>
    </div>

    <div class="tagline">{{ fm.tagline }}</div>

    <div class="columns">
      <!-- Left column -->
      <div>
        <!-- What is it -->
        <div class="section">
          <div class="section-title">{{ fm.whatTitle || 'What is Usage Tracker?' }}</div>
          <div class="body-text" v-html="fm.whatText" />
        </div>

        <!-- Features -->
        <div class="section">
          <div class="section-title">{{ fm.featuresTitle || 'Core Functionality' }}</div>
          <div class="feature-grid-op">
            <span v-for="f in fm.features" :key="f">{{ f }}</span>
          </div>
        </div>

        <!-- Architecture -->
        <div class="section">
          <div class="section-title">{{ fm.archTitle || 'Architecture' }}</div>
          <div class="arch">
            <span class="arch-box arch-sdk">{{ fm.archLabels?.sdk || 'SDK (~10KB)' }}</span>
            <span class="arch-arrow">&rarr;</span>
            <span class="arch-box arch-api">{{ fm.archLabels?.api || 'Fastify API' }}</span>
            <span class="arch-arrow">&rarr;</span>
            <span class="arch-box arch-db">{{ fm.archLabels?.db || 'PostgreSQL' }}</span>
            <span class="arch-arrow">&rarr;</span>
            <span class="arch-box arch-ws">{{ fm.archLabels?.ws || 'WebSocket' }}</span>
            <span class="arch-arrow">&rarr;</span>
            <span class="arch-box arch-dash">{{ fm.archLabels?.dash || 'Vue Dashboard' }}</span>
          </div>
          <div v-if="fm.archNote" style="font-size:11.5px;color:var(--vp-c-text-2);margin-top:3px">{{ fm.archNote }}</div>
        </div>

        <!-- Integration -->
        <div class="section">
          <div class="section-title">{{ fm.integrationTitle || 'Integration' }}</div>
          <div class="code-block" v-html="fm.integrationCode" />
        </div>

        <!-- Quick start -->
        <div class="section">
          <div class="section-title">{{ fm.quickstartTitle || 'Getting Started' }}</div>
          <div class="quickstart">
            <div v-for="(step, si) in fm.quickstartSteps" :key="si" style="margin-bottom:4px">
              <strong>{{ si + 1 }}.</strong> <span v-html="step" />
            </div>
          </div>
        </div>

        <!-- Screenshot -->
        <div v-if="fm.screenshotSrc" class="section">
          <div class="section-title">{{ fm.screenshotTitle || 'Dashboard Preview' }}</div>
          <img :src="withBase(fm.screenshotSrc)" :alt="fm.screenshotAlt || 'Dashboard'" style="width:100%;border-radius:6px;border:1px solid var(--vp-c-divider)" loading="lazy" />
        </div>
      </div>

      <!-- Right column -->
      <div>
        <!-- Benefits -->
        <div class="section">
          <div class="section-title">{{ fm.benefitsTitle || 'Key Benefits' }}</div>
          <div v-for="b in fm.benefits" :key="b.title" class="benefit">
            <div class="benefit-icon" ><LucideIcon :name="b.icon" :size="16" /></div>
            <div>
              <h4>{{ b.title }}</h4>
              <p>{{ b.description }}</p>
            </div>
          </div>
        </div>

        <!-- Security -->
        <div class="section">
          <div class="section-title">{{ fm.securityTitle || 'Security' }}</div>
          <div style="font-size:12px;line-height:1.6">
            <div v-for="s in fm.security" :key="s" style="display:flex;align-items:center;gap:5px;margin-bottom:2px">
              <span style="color:var(--ut-primary);font-weight:700">&#10003;</span>
              <span>{{ s }}</span>
            </div>
          </div>
        </div>

        <!-- Comparison -->
        <div class="section">
          <div class="section-title">{{ fm.comparisonTitle || 'Comparison' }}</div>
          <table class="comparison-table">
            <thead>
              <tr>
                <th v-for="h in fm.comparisonHeaders" :key="h">{{ h }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in fm.comparisonRows" :key="row[0]">
                <td v-for="(cell, ci) in row" :key="ci"><span v-if="cell === 'check'" style="color:var(--ut-primary);font-weight:700">✓</span><span v-else-if="cell === 'cross'" style="color:#ef4444;font-weight:700">✗</span><span v-else-if="cell === 'partial'" style="color:#f59e0b;font-weight:700">~</span><span v-else v-html="cell" /></td>
              </tr>
            </tbody>
          </table>
        </div>

      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import LucideIcon from '../components/LucideIcon.vue'

const { frontmatter } = useData()
const fm = computed(() => frontmatter.value || {})
</script>
