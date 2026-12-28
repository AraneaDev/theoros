<template>
  <FormModal :show="show" title="Share Project" max-width="lg" no-padding @close="$emit('close')">
    <!-- Content -->
    <div class="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        <!-- Loading skeleton -->
        <template v-if="loading">
          <SkeletonLoader type="list-row" :count="3" />
        </template>

        <template v-else>
          <!-- Owner -->
          <div v-if="membersData?.owner" class="flex items-center justify-between p-3 bg-surface-alt/50 rounded-lg border border-border-default">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-8 h-8 bg-badge-owner-bg text-badge-owner-text border border-badge-owner-border rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0">
                {{ membersData.owner.email.charAt(0).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="text-sm text-text-primary truncate">{{ membersData.owner.email }}</div>
              </div>
            </div>
            <span class="text-xs px-2 py-0.5 rounded-full bg-badge-owner-bg text-badge-owner-text border border-badge-owner-border flex-shrink-0">owner</span>
          </div>

          <!-- Members -->
          <div v-for="member in membersData?.members" :key="member.id" class="flex items-center justify-between p-3 bg-surface-alt/50 rounded-lg border border-border-default">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-8 h-8 bg-surface-raised text-text-primary border border-border-input rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0">
                {{ member.email.charAt(0).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="text-sm text-text-primary truncate">{{ member.email }}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 flex-shrink-0">
              <FormField :id="'members-role-' + member.user_id" type="select" :model-value="member.role" @update:model-value="handleRoleChange(member.user_id, $event)" aria-label="Role">
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </FormField>
              <IconButton
                label="Remove member"
                variant="danger"
                tooltip="Remove member"
                @click="handleRemove(member.user_id)"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </IconButton>
            </div>
          </div>

          <div v-if="membersData?.members.length === 0" class="text-center py-4 text-text-faint text-sm">
            No members yet. Add someone below.
          </div>
        </template>
      </div>

    <!-- Add member form -->
    <template #footer>
      <div class="w-full">
        <div v-if="error" class="text-error-text text-xs mb-2">{{ error }}</div>
        <div class="flex gap-2">
          <FormField id="members-new-email" ref="emailRef" type="email" v-model="newEmail" placeholder="Email address" class="flex-1" @keyup.enter="handleAdd" aria-label="New member email" />
          <FormField id="members-new-role" type="select" v-model="newRole" aria-label="New member role">
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </FormField>
          <ActionButton variant="primary" size="sm" :loading="adding" @click="handleAdd"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4-4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg></template>Add</ActionButton>
        </div>
      </div>
    </template>
  </FormModal>
</template>

<script lang="ts" setup>
import { ref, nextTick } from 'vue'
import { useAsyncData } from '../composables/useAsyncData'
import SkeletonLoader from './SkeletonLoader.vue'
import ActionButton from './ui/ActionButton.vue'
import FormModal from './ui/FormModal.vue'
import FormField from './ui/FormField.vue'
import IconButton from './ui/IconButton.vue'
import {
  fetchProjectMembers,
  addProjectMember,
  updateProjectMemberRole,
  removeProjectMember,
  type ProjectMembersResponse,
} from '../api'

const props = defineProps<{
  projectId: string
  show: boolean
}>()

defineEmits(['close'])

const emailRef = ref<HTMLInputElement | null>(null)
const membersData = ref<ProjectMembersResponse | null>(null)
const newEmail = ref('')
const newRole = ref('viewer')
const adding = ref(false)

const { loading, error, refresh: loadMembers } = useAsyncData(
  async () => {
    membersData.value = await fetchProjectMembers(props.projectId)
    nextTick(() => emailRef.value?.focus())
  },
  [() => props.projectId],
)

async function handleAdd() {
  if (!newEmail.value.trim()) return
  error.value = ''
  adding.value = true
  try {
    await addProjectMember(props.projectId, newEmail.value.trim(), newRole.value)
    newEmail.value = ''
    await loadMembers()
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to add member'
  } finally {
    adding.value = false
  }
}

async function handleRoleChange(userId: string, role: string) {
  error.value = ''
  try {
    await updateProjectMemberRole(props.projectId, userId, role)
    await loadMembers()
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to update role'
  }
}

async function handleRemove(userId: string) {
  if (!confirm('Remove this member?')) return
  error.value = ''
  try {
    await removeProjectMember(props.projectId, userId)
    await loadMembers()
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to remove member'
  }
}


</script>
