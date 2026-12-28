<template>
  <div class="p-4 h-full flex flex-col">
    <SectionHeader title="Projects" level="h2" class="mb-3" />

    <div class="space-y-1.5 flex-1 overflow-y-auto mb-4 custom-scrollbar">
      <!-- My Projects -->
      <template v-if="ownedProjects.length > 0">
        <SectionHeader v-if="sharedProjects.length > 0" title="My Projects" level="h3" class="px-1 mb-1" />
        <div
          v-for="project in ownedProjects"
          :key="project.id"
          @click="$emit('select', project)"
          :class="[
            'px-3 py-2 text-sm rounded-md cursor-pointer flex justify-between items-center transition-all duration-150',
            selectedId === project.id
              ? 'bg-accent-bg border border-accent-border'
              : 'border border-transparent hover:bg-surface-hover'
          ]"
        >
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full flex-shrink-0" :class="getHealthColor(project.id)" v-tooltip="getHealthTooltip(project.id)"></span>
            <span :class="['font-medium truncate', selectedId === project.id ? 'text-primary-text' : 'text-text-secondary']">{{ project.name }}</span>
          </div>
        </div>
      </template>

      <!-- Shared with Me -->
      <template v-if="sharedProjects.length > 0">
        <SectionHeader title="Shared with Me" level="h3" class="px-1 mt-4 mb-1" />
        <div
          v-for="project in sharedProjects"
          :key="project.id"
          @click="$emit('select', project)"
          :class="[
            'px-3 py-2 text-sm rounded-md cursor-pointer flex justify-between items-center transition-all duration-150',
            selectedId === project.id
              ? 'bg-accent-bg border border-accent-border'
              : 'border border-transparent hover:bg-surface-hover'
          ]"
        >
          <div class="flex items-center gap-2 min-w-0 mr-2">
            <span class="w-2 h-2 rounded-full flex-shrink-0" :class="getHealthColor(project.id)" v-tooltip="getHealthTooltip(project.id)"></span>
            <span :class="['font-medium truncate', selectedId === project.id ? 'text-primary-text' : 'text-text-secondary']">{{ project.name }}</span>
          </div>
          <Badge :variant="project.user_role === 'editor' ? 'info' : 'neutral'" size="xs" :label="project.user_role" class="flex-shrink-0 rounded-full" />
        </div>
      </template>

      <!-- Admin projects (no ownership) -->
      <template v-if="adminProjects.length > 0">
        <SectionHeader title="All Projects (Admin)" level="h3" class="px-1 mt-4 mb-1" />
        <div
          v-for="project in adminProjects"
          :key="project.id"
          @click="$emit('select', project)"
          :class="[
            'px-3 py-2 text-sm rounded-md cursor-pointer flex justify-between items-center transition-all duration-150',
            selectedId === project.id
              ? 'bg-accent-bg border border-accent-border'
              : 'border border-transparent hover:bg-surface-hover'
          ]"
        >
          <div class="flex items-center gap-2 min-w-0 mr-2">
            <span class="w-2 h-2 rounded-full flex-shrink-0" :class="getHealthColor(project.id)" v-tooltip="getHealthTooltip(project.id)"></span>
            <span :class="['font-medium truncate', selectedId === project.id ? 'text-primary-text' : 'text-text-secondary']">{{ project.name }}</span>
          </div>
          <Badge variant="admin" size="xs" label="admin" class="flex-shrink-0 rounded-full" />
        </div>
      </template>

      <EmptyState
        v-if="projects.length === 0"
        icon="inbox"
        title="No projects yet"
        message="Enter a name below to create one"
      />
    </div>

    <div class="flex gap-2 mt-auto pt-2 border-t border-border-default">
      <FormField id="projectlist-new-name" v-model="newProjectName" placeholder="New Project" aria-label="New project name" class="flex-1" @keyup.enter="create" />
      <ActionButton variant="success" size="md" aria-label="Create project" @click="create"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m-7-7h14" /></svg></template></ActionButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue'
import type { Project, ProjectHealthResponse } from '../api'
import SectionHeader from './ui/SectionHeader.vue'
import ActionButton from './ui/ActionButton.vue'
import EmptyState from './ui/EmptyState.vue'
import FormField from './ui/FormField.vue'
import Badge from './ui/Badge.vue'

const props = defineProps<{
  projects: Project[],
  selectedId?: string,
  healthMap?: Record<string, ProjectHealthResponse>
}>()

function getHealthColor(projectId: string): string {
  const health = props.healthMap?.[projectId]
  if (!health) return 'bg-border-input'
  switch (health.status) {
    case 'active': { return 'bg-success-indicator'
    }
    case 'silent': { return 'bg-warning-indicator'
    }
    case 'inactive': { return 'bg-text-faint'
    }
    default: { return 'bg-border-input'
    }
  }
}

function getHealthTooltip(projectId: string): string {
  const health = props.healthMap?.[projectId]
  if (!health) return 'Loading...'
  switch (health.status) {
    case 'active': { return 'Receiving events'
    }
    case 'silent': { return `No events for ${health.silentForMinutes}m`
    }
    case 'inactive': { return health.lastEventAt ? 'Inactive (24h+ without events)' : 'No events received'
    }
    default: { return ''
    }
  }
}

const emit = defineEmits(['select', 'create'])
const newProjectName = ref('')

const ownedProjects = computed(() =>
  props.projects.filter(p => !p.user_role || p.user_role === 'owner')
)

const sharedProjects = computed(() =>
  props.projects.filter(p => p.user_role === 'viewer' || p.user_role === 'editor')
)

const adminProjects = computed(() =>
  props.projects.filter(p => p.user_role === 'admin')
)

function create() {
  if (newProjectName.value.trim()) {
    emit('create', newProjectName.value)
    newProjectName.value = ''
  }
}
</script>
