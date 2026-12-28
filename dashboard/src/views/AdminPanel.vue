<template>
  <div class="p-6 bg-surface-alt min-h-screen text-text-primary flex flex-col">
      <!-- Header -->
      <header class="flex justify-between items-center mb-6">
          <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-lg bg-admin-bg flex items-center justify-center">
                  <svg class="w-5 h-5 text-admin-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
              </div>
              <div>
                  <h1 class="text-2xl font-bold">Admin Panel</h1>
                  <p class="text-sm text-text-muted">{{ auth.user?.email }}</p>
              </div>
          </div>
          <router-link to="/" class="flex items-center gap-2 px-4 py-2 bg-surface-card rounded-lg border border-border-default text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors text-sm font-medium">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
              Back to Dashboard
          </router-link>
      </header>

      <!-- Tabs -->
      <TabBar :tabs="tabs" :model-value="activeTab" @update:model-value="switchTab" />

      <!-- Dashboard Tab -->
      <div v-if="activeTab === 'dashboard'" class="flex flex-col gap-3 lg:gap-4 mt-4">
          <!-- Stat Cards -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              <StatCard label="Total Users" :value="pagination?.total ?? 0" tooltip="Total registered users" />
              <StatCard label="Total Projects" :value="projects.length" tooltip="Total projects across all users" />
              <StatCard label="Admin Users" :value="adminCount" tooltip="Users with admin role" />
              <StatCard label="Pending Invites" :value="activeInviteCount" tooltip="Active unexpired invite tokens" />
          </div>

          <!-- Two-column layout -->
          <div class="grid-2col">
              <!-- Recent Users -->
              <BaseCard title="Recent Users">
                  <div v-if="recentUsers.length === 0" class="text-text-faint text-sm text-center py-4">No users yet</div>
                  <div v-else class="space-y-3">
                      <div v-for="user in recentUsers" :key="user.id" class="flex items-center justify-between">
                          <div class="flex items-center gap-3">
                              <div class="w-8 h-8 rounded-full bg-surface-raised flex items-center justify-center text-xs font-bold text-text-muted">
                                  {{ user.email.charAt(0).toUpperCase() }}
                              </div>
                              <div>
                                  <div class="text-sm font-medium text-text-primary">{{ user.email }}</div>
                                  <div class="text-xs text-text-muted">{{ timeAgo(user.created_at) }}</div>
                              </div>
                          </div>
                          <Badge :variant="user.role === 'admin' ? 'admin' : 'neutral'" :label="user.role" />
                      </div>
                  </div>
              </BaseCard>

              <!-- Service Status Summary -->
              <BaseCard title="Service Status">
                  <template #header-action>
                      <ActionButton variant="ghost" size="xs" @click="switchTab('system')">View details &rarr;</ActionButton>
                  </template>
                  <div class="space-y-3">
                      <div class="flex items-center justify-between">
                          <span class="text-sm text-text-primary">Database</span>
                          <div class="flex items-center gap-2">
                              <span class="w-2.5 h-2.5 rounded-full" :class="healthStatus?.database === 'connected' ? 'bg-success-indicator' : 'bg-error-indicator'"></span>
                              <span class="text-sm text-text-muted">{{ healthStatus?.database ?? 'unknown' }}</span>
                          </div>
                      </div>
                      <div v-if="healthStatus?.redis !== 'disabled'" class="flex items-center justify-between">
                          <span class="text-sm text-text-primary">Redis</span>
                          <div class="flex items-center gap-2">
                              <span class="w-2.5 h-2.5 rounded-full" :class="healthStatus?.redis === 'connected' ? 'bg-success-indicator' : healthStatus?.redis === 'unavailable' ? 'bg-error-indicator' : 'bg-warning-indicator'"></span>
                              <span class="text-sm text-text-muted">{{ healthStatus?.redis ?? 'unknown' }}</span>
                          </div>
                      </div>
                      <div class="flex items-center justify-between">
                          <span class="text-sm text-text-primary">Backend</span>
                          <div class="flex items-center gap-2">
                              <span class="w-2.5 h-2.5 rounded-full" :class="healthStatus?.status === 'ok' ? 'bg-success-indicator' : 'bg-error-indicator'"></span>
                              <span class="text-sm text-text-muted">{{ healthStatus?.status ?? 'unknown' }}</span>
                          </div>
                      </div>
                  </div>
              </BaseCard>
          </div>
      </div>

      <!-- Users & Invites Tab -->
      <div v-if="activeTab === 'users-invites'" class="flex flex-col gap-3 lg:gap-4 mt-4">
          <!-- Sub-toggle -->
          <TabBar :tabs="subTabs" v-model="subTab" variant="pill" />

          <!-- Users sub-tab -->
          <template v-if="subTab === 'users'">
              <!-- Search & Filter -->
              <div class="flex gap-4 items-end flex-wrap">
                  <FormField label="Search" v-model="searchQuery" @input="debouncedSearch" placeholder="Search by email..." class="w-full max-w-64" />
                  <FormField label="Role" type="select" v-model="roleFilter" @change="loadUsers">
                      <option value="">All</option>
                      <option value="admin">Admin</option>
                      <option value="user">User</option>
                  </FormField>
              </div>

              <!-- Create User Form -->
              <BaseCard title="Create New User">
                  <form @submit.prevent="handleCreate" class="flex gap-4 items-end flex-wrap">
                      <FormField label="Email" type="email" v-model="newUser.email" required @blur="emailTouched = true" :error="emailTouched && !emailValid ? 'Please enter a valid email address' : ''" />
                      <FormField label="Password" type="password" v-model="newUser.password" required />
                      <FormField label="Role" type="select" v-model="newUser.role" required>
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                      </FormField>
                      <ActionButton type="submit" variant="success" size="md">
                          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 5v14m-7-7h14" /></svg></template>
                          Create
                      </ActionButton>
                  </form>
              </BaseCard>

              <!-- Users Table -->
              <BaseCard title="Users" :no-padding="true">
                  <DataTable :columns="usersTableColumns">
                      <tbody class="divide-y divide-border-default">
                          <tr v-for="user in users" :key="user.id" :class="['hover:bg-surface-hover', user.disabled ? 'opacity-50' : '']">
                              <td class="p-3">{{ user.email }}</td>
                              <td class="p-3">
                                  <Badge :variant="user.role === 'admin' ? 'admin' : 'neutral'" :label="user.role" />
                              </td>
                              <td class="p-3">
                                  <Badge :variant="user.disabled ? 'error' : 'success'" :label="user.disabled ? 'Disabled' : 'Active'" />
                              </td>
                              <td class="p-3">
                                  <Badge :variant="user.totp_enabled ? 'success' : 'warning'" :label="user.totp_enabled ? 'Enabled' : 'Disabled'" />
                              </td>
                              <td class="p-3 text-text-muted text-sm">{{ new Date(user.created_at || '').toLocaleDateString() }}</td>
                              <td class="p-3">
                                  <div class="flex flex-wrap gap-1">
                                      <IconButton label="Edit" variant="info" tooltip="Edit" size="md" @click="openEditModal(user)">
                                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                                      </IconButton>
                                      <IconButton label="Reset password" variant="warning" tooltip="Reset password" size="md" @click="openResetPasswordModal(user)">
                                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
                                      </IconButton>
                                      <IconButton v-if="user.totp_enabled" label="Reset 2FA" tooltip="Reset 2FA" size="md" @click="handleReset2FA(user.id)">
                                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                                      </IconButton>
                                      <IconButton label="Toggle disable" variant="success" :tooltip="user.disabled ? 'Enable' : 'Disable'" size="md" @click="toggleDisable(user)">
                                          <svg v-if="user.disabled" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                                          <svg v-else class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
                                      </IconButton>
                                      <IconButton label="Delete" variant="danger" tooltip="Delete" size="md" @click="remove(user.id)">
                                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                                      </IconButton>
                                  </div>
                              </td>
                          </tr>
                      </tbody>
                  </DataTable>
              </BaseCard>

              <!-- Pagination -->
              <div v-if="pagination" class="flex items-center justify-between">
                  <span class="text-sm text-text-muted">{{ pagination.total }} users total</span>
                  <div class="flex gap-2">
                      <ActionButton variant="secondary" size="md" :disabled="!pagination.hasPrev" @click="goToPage(pagination!.page - 1)">Prev</ActionButton>
                      <span class="px-3 py-1.5 text-sm text-text-muted">Page {{ pagination.page }} of {{ pagination.totalPages }}</span>
                      <ActionButton variant="secondary" size="md" :disabled="!pagination.hasNext" @click="goToPage(pagination!.page + 1)">Next</ActionButton>
                  </div>
              </div>
          </template>

          <!-- Invites sub-tab -->
          <template v-if="subTab === 'invites'">
              <!-- Create Invite Form -->
              <BaseCard title="Create Invite Link">
                  <form @submit.prevent="handleCreateInvite" class="flex gap-4 items-end flex-wrap">
                      <FormField label="Email (optional)" type="email" v-model="newInvite.email" placeholder="Lock to email..." />
                      <FormField label="Role" type="select" v-model="newInvite.role">
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                      </FormField>
                      <FormField label="Expires In (hours)" type="number" v-model="newInvite.expires_in_hours" class="w-24" />
                      <ActionButton type="submit" variant="success" size="md">
                          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 5v14m-7-7h14" /></svg></template>
                          Create
                      </ActionButton>
                  </form>
              </BaseCard>

              <!-- Invites Table -->
              <BaseCard title="Invite Tokens" :no-padding="true">
                  <DataTable :columns="invitesTableColumns">
                      <tbody class="divide-y divide-border-default">
                          <tr v-for="invite in invites" :key="invite.id" :class="['hover:bg-surface-hover', invite.used_at || isExpired(invite.expires_at) ? 'opacity-50' : '']">
                              <td class="p-3 text-sm">{{ invite.email || 'Any email' }}</td>
                              <td class="p-3">
                                  <Badge :variant="invite.role === 'admin' ? 'admin' : 'neutral'" :label="invite.role" />
                              </td>
                              <td class="p-3">
                                  <Badge v-if="invite.used_at" variant="info">Used by {{ invite.used_by_email }}</Badge>
                                  <Badge v-else-if="isExpired(invite.expires_at)" variant="error" label="Expired" />
                                  <Badge v-else variant="success" label="Active" />
                              </td>
                              <td class="p-3 text-sm text-text-muted">{{ new Date(invite.expires_at).toLocaleString() }}</td>
                              <td class="p-3 text-sm text-text-muted">{{ invite.created_by_email || '-' }}</td>
                              <td class="p-3">
                                  <div class="flex gap-2">
                                      <ActionButton v-if="!invite.used_at && !isExpired(invite.expires_at)" variant="ghost" size="xs" @click="copyInviteUrl(invite.token)">Copy Link</ActionButton>
                                      <ActionButton variant="ghost" size="xs" @click="handleDeleteInvite(invite.id)" class="text-error-text">Delete</ActionButton>
                                  </div>
                              </td>
                          </tr>
                          <tr v-if="invites.length === 0">
                              <td colspan="6" class="p-3 py-8 text-center text-text-faint">No invite tokens created yet</td>
                          </tr>
                      </tbody>
                  </DataTable>
              </BaseCard>
          </template>
      </div>

      <!-- System Tab -->
      <div v-if="activeTab === 'system'" class="flex flex-col gap-3 lg:gap-4 mt-4">
          <!-- Pipeline Health -->
          <PipelineHealth />

          <!-- Data Retention -->
          <BaseCard title="Data Retention" description="Clean up old event data to save storage.">
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:gap-4 mb-6">
                  <StatCard label="Last 7 days" :value="retentionStats?.stats?.last_7_days || 0" />
                  <StatCard label="Last 30 days" :value="retentionStats?.stats?.last_30_days || 0" />
                  <StatCard label="Last 90 days" :value="retentionStats?.stats?.last_90_days || 0" />
                  <StatCard label="Total" :value="retentionStats?.stats?.total || 0" />
              </div>
              <div class="flex gap-4 items-end">
                  <FormField label="Retention Days" type="number" v-model="retentionDays" class="w-32" />
                  <ActionButton variant="warning" size="md" @click="handleCleanup(true)">
                      <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg></template>
                      Preview
                  </ActionButton>
                  <ActionButton variant="danger" size="md" @click="handleCleanup(false)">
                      <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg></template>
                      Clean Up
                  </ActionButton>
              </div>
              <div v-if="cleanupResult" class="mt-4 p-3 bg-surface-alt/50 rounded-lg border border-border-default text-sm">{{ cleanupResult }}</div>
          </BaseCard>

          <!-- Cache Stats -->
          <BaseCard title="Cache Stats">
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:gap-4 mb-4">
                  <StatCard label="Hits" :value="cacheStats?.hits ?? 0" />
                  <StatCard label="Misses" :value="cacheStats?.misses ?? 0" />
                  <StatCard label="Hit Rate" :value="`${cacheStats?.hitRate ?? 0}%`" />
                  <StatCard label="Cache Size" :value="`${cacheStats?.size ?? 0} / ${cacheStats?.maxEntries ?? 0}`" />
              </div>
              <ActionButton variant="warning" size="md" @click="handleClearCache">Clear Cache</ActionButton>
          </BaseCard>
      </div>

      <!-- Settings Tab -->
      <div v-if="activeTab === 'settings'" class="flex flex-col gap-3 lg:gap-4 mt-4">
          <BaseCard v-for="category in settingsCategories" :key="category" :title="category">
              <div class="space-y-4">
                  <div v-for="setting in settingsByCategory(category)" :key="setting.key" class="bg-surface-alt/50 p-4 rounded-lg border border-border-default flex items-center justify-between gap-4">
                      <div class="flex-1">
                          <div class="font-medium">{{ setting.label }}</div>
                          <div class="text-sm text-text-muted">{{ setting.description }}</div>
                          <div v-if="setting.requiresRestart" class="text-xs text-warning-text mt-1">Requires restart</div>
                      </div>
                      <div class="flex items-center gap-3">
                          <template v-if="setting.type === 'boolean'">
                              <ToggleSwitch :model-value="!!setting.value" @update:model-value="handleUpdateSetting(setting.key, $event)" />
                          </template>
                          <template v-else>
                              <FormField type="number" :model-value="String(setting.value)" @update:model-value="handleUpdateSetting(setting.key, $event)" class="w-28" />
                          </template>
                          <ActionButton v-if="!setting.isDefault" variant="ghost" size="xs" @click="handleResetSetting(setting.key)">Reset</ActionButton>
                          <span v-if="!setting.isDefault" class="text-xs text-primary-text">Modified</span>
                      </div>
                  </div>
              </div>
          </BaseCard>
      </div>

      <!-- Logs Tab -->
      <div v-if="activeTab === 'logs'" class="mt-4">
          <LogViewer />
      </div>

      <!-- Edit User Modal -->
      <FormModal :show="!!editingUser" title="Edit User" max-width="sm" @close="editingUser = null">
          <div class="space-y-3">
              <FormField label="Email" type="email" v-model="editForm.email" required @blur="editEmailTouched = true" :error="editEmailTouched && !editEmailValid ? 'Please enter a valid email address' : ''" />
              <FormField label="Role" type="select" v-model="editForm.role" required>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
              </FormField>
          </div>
          <template #footer>
              <ActionButton variant="ghost" size="md" @click="editingUser = null">Cancel</ActionButton>
              <ActionButton variant="primary" size="md" @click="handleEditUser">
                  <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
                  Save
              </ActionButton>
          </template>
      </FormModal>

      <!-- Reset Password Modal -->
      <FormModal :show="!!resetPasswordUser" :title="`Reset Password for ${resetPasswordUser?.email ?? ''}`" max-width="sm" @close="resetPasswordUser = null">
          <FormField label="New Password" type="password" v-model="resetPasswordValue" />
          <template #footer>
              <ActionButton variant="ghost" size="md" @click="resetPasswordUser = null">Cancel</ActionButton>
              <ActionButton variant="warning" size="md" @click="handleResetPassword">
                  <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg></template>
                  Reset Password
              </ActionButton>
          </template>
      </FormModal>

      <!-- Confirm Dialog -->
      <ConfirmDialog
          :show="confirmDialog.show"
          :title="confirmDialog.title"
          :message="confirmDialog.message"
          :confirm-label="confirmDialog.confirmLabel"
          :variant="confirmDialog.variant"
          @confirm="onConfirmAction"
          @cancel="confirmDialog.show = false"
      />
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import {
    fetchUsersPaginated, createUser, deleteUser, resetUser2FA, updateUser, resetUserPassword,
    fetchSettings, updateSetting as apiUpdateSetting, resetSetting as apiResetSetting,
    fetchInvites, createInvite, deleteInvite,
    fetchProjects, fetchHealthStatus, fetchCacheStats, clearCache,
    API_URL, auth,
    type UserWithDisabled, type CreateUserData, type Setting, type Pagination, type InviteToken,
    type Project, type PipelineHealth as PipelineHealthData, type CacheStats
} from '../api';
import { useToast } from '../composables/useToast';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import PipelineHealth from '../components/PipelineHealth.vue';
import LogViewer from '../components/LogViewer.vue';
import StatCard from '../components/ui/StatCard.vue';
import BaseCard from '../components/ui/BaseCard.vue';
import DataTable from '../components/ui/DataTable.vue';
import FormModal from '../components/ui/FormModal.vue';
import IconButton from '../components/ui/IconButton.vue';
import FormField from '../components/ui/FormField.vue';
import TabBar from '../components/ui/TabBar.vue';
import ToggleSwitch from '../components/ui/ToggleSwitch.vue';
import ActionButton from '../components/ui/ActionButton.vue';
import Badge from '../components/ui/Badge.vue';

const toast = useToast();

const usersTableColumns = [
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Role' },
    { key: 'status', label: 'Status' },
    { key: '2fa', label: '2FA' },
    { key: 'created', label: 'Created' },
    { key: 'actions', label: 'Actions' },
];

const invitesTableColumns = [
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Role' },
    { key: 'status', label: 'Status' },
    { key: 'expires', label: 'Expires' },
    { key: 'created_by', label: 'Created By' },
    { key: 'actions', label: 'Actions' },
];

const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: 'M18 20V10M12 20V4M6 20v-6' },
    { id: 'users-invites', label: 'Users & Invites', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4-4v2M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75M9 7a4 4 0 100-8 4 4 0 000 8z' },
    { id: 'system', label: 'System', icon: 'M22 12H2M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11zM6 16h.01M10 16h.01' },
    { id: 'logs', label: 'Logs', icon: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8' },
    { id: 'settings', label: 'Settings', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z' }
];
const subTabs = [
    { id: 'users', label: 'Users' },
    { id: 'invites', label: 'Invites' },
];
const activeTab = ref('dashboard');
const subTab = ref<'users' | 'invites'>('users');

// === Dashboard Tab ===
const projects = ref<Project[]>([]);
const healthStatus = ref<PipelineHealthData | null>(null);

const adminCount = computed(() => users.value.filter(u => u.role === 'admin').length);
const activeInviteCount = computed(() => invites.value.filter(i => !i.used_at && !isExpired(i.expires_at)).length);
const recentUsers = computed(() => {
    return [...users.value]
        .sort((a, b) => new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime())
        .slice(0, 5);
});

function timeAgo(dateStr?: string): string {
    if (!dateStr) return '';
    const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    return `${months}mo ago`;
}

async function loadDashboard() {
    await Promise.all([
        loadUsers(),
        loadInvites(),
        fetchProjects().then(p => { projects.value = p; }).catch(() => {}),
        fetchHealthStatus().then(h => { healthStatus.value = h; }).catch(() => {})
    ]);
}

function switchTab(tabId: string) {
    activeTab.value = tabId;
    if (tabId === 'system') {
        loadRetention();
        loadCacheStats();
    }
}

// === Cache Stats ===
const cacheStats = ref<CacheStats | null>(null);

async function loadCacheStats() {
    try {
        cacheStats.value = await fetchCacheStats();
    } catch {
        // Ignore
    }
}

async function handleClearCache() {
    try {
        await clearCache();
        toast.success('Cache cleared');
        await loadCacheStats();
    } catch {
        toast.error('Failed to clear cache');
    }
}

// === Users Tab ===
const users = ref<UserWithDisabled[]>([]);
const pagination = ref<Pagination | null>(null);
const searchQuery = ref('');
const roleFilter = ref('');
const currentPage = ref(1);
const newUser = ref<CreateUserData>({ email: '', password: '', role: 'user' });
const emailTouched = ref(false);
const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newUser.value.email));
const editEmailTouched = ref(false);
const editEmailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.value.email));

// Edit modal
const editingUser = ref<UserWithDisabled | null>(null);
const editForm = ref({ email: '', role: '' });

// Reset password modal
const resetPasswordUser = ref<UserWithDisabled | null>(null);
const resetPasswordValue = ref('');

// Confirm dialog state
const confirmDialog = ref<{
    show: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'default';
    action: string;
    payload?: string | UserWithDisabled;
}>({
    show: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    variant: 'default',
    action: '',
    payload: undefined
});

function showConfirm(opts: { title: string; message: string; confirmLabel?: string; variant?: 'danger' | 'warning' | 'default'; action: string; payload?: string | UserWithDisabled }) {
    confirmDialog.value = {
        show: true,
        title: opts.title,
        message: opts.message,
        confirmLabel: opts.confirmLabel || 'Confirm',
        variant: opts.variant || 'default',
        action: opts.action,
        payload: opts.payload
    };
}

async function onConfirmAction() {
    const { action, payload } = confirmDialog.value;
    confirmDialog.value.show = false;

    switch (action) {
        case 'deleteUser': {
            await deleteUser(payload as string);
            await loadUsers();
            break;
        }
        case 'reset2fa': {
            try {
                await resetUser2FA(payload as string);
                await loadUsers();
            } catch (error: unknown) {
                toast.error(error instanceof Error ? error.message : 'Failed to reset 2FA');
            }
            break;
        }
        case 'toggleDisable': {
            const user = payload as UserWithDisabled;
            const verb = user.disabled ? 'enable' : 'disable';
            try {
                await updateUser(user.id, { disabled: !user.disabled });
                await loadUsers();
            } catch (error: unknown) {
                toast.error(error instanceof Error ? error.message : `Failed to ${verb} user`);
            }
            break;
        }
    }
}

let searchTimeout: ReturnType<typeof setTimeout> | null = null;
function debouncedSearch() {
    if (searchTimeout) clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        currentPage.value = 1;
        loadUsers();
    }, 300);
}

async function loadUsers() {
    try {
        const result = await fetchUsersPaginated({
            page: currentPage.value,
            limit: 50,
            search: searchQuery.value || undefined,
            role: roleFilter.value || undefined
        });
        users.value = result.data;
        pagination.value = result.pagination;
    } catch {
        toast.error('Failed to load users');
    }
}

function goToPage(page: number) {
    currentPage.value = page;
    loadUsers();
}

async function handleCreate() {
    try {
        await createUser(newUser.value);
        newUser.value = { email: '', password: '', role: 'user' };
        emailTouched.value = false;
        await loadUsers();
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to create user');
    }
}

function remove(id: string) {
    showConfirm({
        title: 'Delete User',
        message: 'Are you sure? This will delete all projects and data owned by this user.',
        confirmLabel: 'Delete',
        variant: 'danger',
        action: 'deleteUser',
        payload: id
    });
}

function handleReset2FA(id: string) {
    showConfirm({
        title: 'Reset 2FA',
        message: 'Reset 2FA for this user? They will need to set it up again on next login.',
        confirmLabel: 'Reset 2FA',
        variant: 'warning',
        action: 'reset2fa',
        payload: id
    });
}

function openEditModal(user: UserWithDisabled) {
    editingUser.value = user;
    editForm.value = { email: user.email, role: user.role };
    editEmailTouched.value = false;
}

async function handleEditUser() {
    if (!editingUser.value) return;
    try {
        await updateUser(editingUser.value.id, { email: editForm.value.email, role: editForm.value.role });
        editingUser.value = null;
        await loadUsers();
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to update user');
    }
}

function openResetPasswordModal(user: UserWithDisabled) {
    resetPasswordUser.value = user;
    resetPasswordValue.value = '';
}

async function handleResetPassword() {
    if (!resetPasswordUser.value) return;
    try {
        await resetUserPassword(resetPasswordUser.value.id, resetPasswordValue.value);
        resetPasswordUser.value = null;
        toast.success('Password reset successfully');
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to reset password');
    }
}

function toggleDisable(user: UserWithDisabled) {
    const action = user.disabled ? 'enable' : 'disable';
    showConfirm({
        title: `${action.charAt(0).toUpperCase() + action.slice(1)} User`,
        message: `${action.charAt(0).toUpperCase() + action.slice(1)} user ${user.email}?`,
        confirmLabel: action.charAt(0).toUpperCase() + action.slice(1),
        variant: user.disabled ? 'default' : 'warning',
        action: 'toggleDisable',
        payload: user
    });
}

// === Settings Tab ===
const settings = ref<Setting[]>([]);

const settingsCategories = computed(() => {
    const cats = new Set(settings.value.map(s => s.category));
    return [...cats];
});

function settingsByCategory(category: string) {
    return settings.value.filter(s => s.category === category);
}

async function loadSettings() {
    try {
        settings.value = await fetchSettings();
    } catch {
        // Settings tab may fail for non-admin edge cases
    }
}

async function handleUpdateSetting(key: string, value: unknown) {
    try {
        const updated = await apiUpdateSetting(key, value);
        const idx = settings.value.findIndex(s => s.key === key);
        if (idx !== -1) settings.value[idx] = updated;
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to update setting');
    }
}

async function handleResetSetting(key: string) {
    try {
        const updated = await apiResetSetting(key);
        const idx = settings.value.findIndex(s => s.key === key);
        if (idx !== -1) settings.value[idx] = updated;
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to reset setting');
    }
}

// === Retention ===
const retentionStats = ref<any>(null);
const retentionDays = ref(90);
const cleanupResult = ref('');

async function loadRetention() {
    try {
        const res = await fetch(`${API_URL}/admin/retention`, {
            headers: { 'Authorization': `Bearer ${auth.token}` }
        });
        if (res.ok) {
            retentionStats.value = await res.json();
            retentionDays.value = retentionStats.value.retention_days || 90;
        }
    } catch {
        // Ignore
    }
}

async function handleCleanup(dryRun: boolean) {
    try {
        const res = await fetch(`${API_URL}/admin/retention/cleanup`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${auth.token}`
            },
            body: JSON.stringify({ retention_days: retentionDays.value, dry_run: dryRun })
        });
        const data = await res.json();
        cleanupResult.value = data.message || JSON.stringify(data);
        if (!dryRun) await loadRetention();
    } catch {
        cleanupResult.value = 'Cleanup failed';
    }
}

// === Invites ===
const invites = ref<InviteToken[]>([]);
const newInvite = ref({ email: '', role: 'user', expires_in_hours: 72 });

async function loadInvites() {
    try {
        invites.value = await fetchInvites();
    } catch {
        // Ignore
    }
}

async function handleCreateInvite() {
    try {
        const opts: { email?: string; role: string; expires_in_hours: number } = {
            role: newInvite.value.role,
            expires_in_hours: newInvite.value.expires_in_hours
        };
        if (newInvite.value.email.trim()) {
            opts.email = newInvite.value.email.trim();
        }
        await createInvite(opts);
        toast.success('Invite created');
        newInvite.value = { email: '', role: 'user', expires_in_hours: 72 };
        await loadInvites();
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to create invite');
    }
}

async function handleDeleteInvite(id: string) {
    try {
        await deleteInvite(id);
        toast.success('Invite deleted');
        await loadInvites();
    } catch {
        toast.error('Failed to delete invite');
    }
}

function getInviteUrl(token: string): string {
    return `${globalThis.location.origin}/register?token=${token}`;
}

function copyInviteUrl(token: string) {
    navigator.clipboard.writeText(getInviteUrl(token));
    toast.success('Invite URL copied');
}

function isExpired(expiresAt: string): boolean {
    return new Date(expiresAt) < new Date();
}

onMounted(() => {
    loadDashboard();
    loadSettings();
});

onBeforeUnmount(() => {
    if (searchTimeout) clearTimeout(searchTimeout);
});
</script>
