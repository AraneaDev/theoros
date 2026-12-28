<template>
  <div class="flex flex-col h-screen bg-surface-alt text-text-primary font-sans antialiased">
    <a href="#main-content" class="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-2 focus:left-2 focus:bg-primary focus:text-on-primary focus:px-4 focus:py-2 focus:rounded-lg focus:text-sm">
      Skip to main content
    </a>
    <!-- Header -->
    <header class="h-14 flex-shrink-0 bg-surface thread-rule flex items-center justify-between px-4 z-50">
      <!-- Left: Logo, mobile menu, and project name -->
      <div class="flex items-center gap-3 min-w-0 flex-1">
        <button
          @click="sidebarOpen = !sidebarOpen"
          :aria-label="sidebarOpen ? 'Close sidebar menu' : 'Open sidebar menu'"
          class="xl:hidden p-2 hover:bg-surface-hover rounded-lg transition-colors flex-shrink-0"
        >
          <svg v-if="!sidebarOpen" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        <div class="flex items-center gap-2 flex-shrink-0">
          <BrandMark class="w-7 h-7" />
          <span class="font-semibold tracking-tight hidden sm:block">Theoros</span>
        </div>
        <!-- Project name -->
        <template v-if="selectedProject">
          <span class="text-text-faint hidden md:block">/</span>
          <span class="font-mono text-sm text-text-secondary truncate hidden md:block max-w-48">{{ selectedProject.name }}</span>
        </template>
      </div>

      <!-- Center: Status indicators -->
      <div class="hidden lg:flex items-center gap-3 flex-shrink-0">
        <div class="flex items-center gap-2" v-tooltip="isRealtime ? 'Connected via WebSocket' : 'Polling every 30s'">
          <div :class="[
            'w-2 h-2 rounded-full',
            isRealtime ? 'bg-success-indicator animate-pulse' : 'bg-warning-indicator'
          ]"></div>
          <span class="text-xs text-text-muted">{{ isRealtime ? 'Live' : 'Polling' }}</span>
        </div>
        <!-- Project health status -->
        <div v-if="currentProjectHealth && currentProjectHealth.status !== 'active'"
             class="flex items-center gap-1.5 px-2 py-1 rounded-full border"
             :class="currentProjectHealth.status === 'silent'
               ? 'bg-warning-bg border-warning-border'
               : 'bg-surface-card/50 border-border-default'"
             v-tooltip="healthTooltip">
          <span class="w-2 h-2 rounded-full" :class="currentProjectHealth.status === 'silent' ? 'bg-warning-indicator' : 'bg-text-faint'"></span>
          <span class="text-xs" :class="currentProjectHealth.status === 'silent' ? 'text-warning-text' : 'text-text-faint'">
            {{ currentProjectHealth.status === 'silent' ? 'Silent' : 'Inactive' }}
          </span>
        </div>
        <!-- Visitors Now counter -->
        <div
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-full border"
          :class="activeSessions && activeSessions.size > 0
            ? 'bg-success-bg border-success-border'
            : 'bg-surface-card/50 border-border-default'"
          v-tooltip="(activeSessions?.size ?? 0) + ' visitors active now'"
        >
          <span class="w-2 h-2 rounded-full" :class="activeSessions && activeSessions.size > 0 ? 'bg-success-indicator animate-pulse' : 'bg-text-faint'"></span>
          <span class="text-xs font-semibold" :class="activeSessions && activeSessions.size > 0 ? 'text-success-text' : 'text-text-faint'">{{ activeSessions?.size ?? 0 }}</span>
          <span class="text-xs" :class="activeSessions && activeSessions.size > 0 ? 'text-success-text' : 'text-text-faint'">now</span>
        </div>
        <!-- Real-time errors indicator -->
        <div v-if="recentErrors && recentErrors.length > 0" class="flex items-center gap-1.5 px-2 py-1 bg-error-bg rounded-full border border-error-border" v-tooltip="recentErrors.length + ' errors in the last 24 hours'">
          <span class="w-2 h-2 bg-error-indicator rounded-full animate-pulse"></span>
          <span class="text-xs text-error-text">{{ recentErrors.length }} errors</span>
        </div>
      </div>

      <!-- Right: Actions and user controls -->
      <div class="flex items-center gap-2 flex-shrink-0 ml-4">
        <!-- Copy snippet button -->
        <button
          v-if="selectedProject && isOwnerOrAdmin"
          @click="copySnippet"
          :class="[
            'hidden sm:flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border transition-all',
            snippetCopied
              ? 'bg-success-bg border-success-border text-success-text'
              : 'border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input'
          ]"
          v-tooltip.bottom="'Copy tracking snippet to clipboard'"
        >
          <svg v-if="!snippetCopied" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
          </svg>
          {{ snippetCopied ? 'Copied!' : 'Copy Snippet' }}
        </button>

        <!-- Key management button -->
        <button
          v-if="selectedProject && isOwnerOrAdmin"
          @click="showKeyManager = true; loadKeyStatus()"
          class="hidden sm:flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input transition-all"
          v-tooltip.bottom="'Manage API key rotation'"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
          </svg>
          Key
        </button>

        <!-- Share button (owner/admin only) -->
        <button
          v-if="selectedProject && isOwnerOrAdmin"
          @click="showMembers = true"
          class="hidden sm:flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input transition-all"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Share
        </button>

        <!-- Docs link -->
        <a
          :href="docsUrl"
          target="_blank"
          rel="noopener"
          class="hidden sm:flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input transition-all"
          v-tooltip.bottom="'Documentation'"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          Docs
        </a>

        <!-- Theme toggle button -->
        <button
          @click="toggle()"
          class="flex items-center justify-center p-1.5 rounded-md border border-border-default text-text-muted hover:bg-surface-hover hover:text-text-primary transition-all"
          :aria-label="resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          v-tooltip.bottom="resolvedTheme === 'dark' ? 'Switch to light' : 'Switch to dark'"
        >
          <!-- Sun icon (shown in dark mode) -->
          <svg v-if="resolvedTheme === 'dark'" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
          <!-- Moon icon (shown in light mode) -->
          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
          </svg>
        </button>

        <router-link
          v-if="isAdmin"
          to="/admin"
          class="hidden md:flex items-center gap-1.5 text-xs font-mono bg-admin-bg hover:bg-admin-bg/80 px-3 py-1.5 rounded-md text-admin-text border border-admin-border transition-colors"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Admin
        </router-link>

        <!-- User dropdown -->
        <div class="relative" ref="userMenuRef">
          <button
            @click="userMenuOpen = !userMenuOpen"
            aria-label="User menu"
            :aria-expanded="userMenuOpen"
            aria-haspopup="true"
            class="flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input transition-all"
          >
            <div class="w-4 h-4 bg-accent-bg-strong rounded-full flex items-center justify-center text-[9px] leading-none font-bold text-primary-text shrink-0">
              {{ currentUser?.email?.charAt(0).toUpperCase() }}
            </div>
            Account
            <svg class="w-3 h-3 text-text-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <!-- Dropdown menu -->
          <DropdownMenu :show="userMenuOpen" align="right" width="w-56">
            <div class="px-4 py-2 border-b border-border-default">
              <div class="text-sm font-medium text-text-primary truncate">{{ currentUser?.email }}</div>
              <div class="text-xs text-text-muted capitalize">{{ currentUser?.role }}</div>
            </div>
            <!-- Copy snippet (mobile) -->
            <button
              v-if="selectedProject && isOwnerOrAdmin"
              @click="copySnippet"
              role="menuitem"
              class="sm:hidden w-full flex items-center gap-2 px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              {{ snippetCopied ? 'Copied!' : 'Copy Snippet' }}
            </button>
            <!-- Share (mobile) -->
            <button
              v-if="selectedProject && isOwnerOrAdmin"
              @click="showMembers = true; userMenuOpen = false"
              role="menuitem"
              class="sm:hidden w-full flex items-center gap-2 px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              Share Project
            </button>
            <!-- Key management (mobile) -->
            <button
              v-if="selectedProject && isOwnerOrAdmin"
              @click="showKeyManager = true; loadKeyStatus(); userMenuOpen = false"
              role="menuitem"
              class="sm:hidden w-full flex items-center gap-2 px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
              API Keys
            </button>
            <!-- Docs (mobile) -->
            <a
              :href="docsUrl"
              target="_blank"
              rel="noopener"
              role="menuitem"
              class="sm:hidden flex items-center gap-2 px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
              @click="userMenuOpen = false"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              Documentation
            </a>
            <router-link
              v-if="isAdmin"
              to="/admin"
              role="menuitem"
              class="md:hidden flex items-center gap-2 px-4 py-2 text-sm text-admin-text hover:bg-surface-hover"
              @click="userMenuOpen = false"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              Admin Panel
            </router-link>
            <!-- Change Password -->
            <button
              @click="showPasswordModal = true; userMenuOpen = false"
              role="menuitem"
              class="w-full flex items-center gap-2 px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
              Change Password
            </button>
            <button
              @click="handleLogout"
              role="menuitem"
              class="w-full flex items-center gap-2 px-4 py-2 text-sm text-error-text hover:bg-surface-hover"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Sign out
            </button>
          </DropdownMenu>
        </div>
      </div>
    </header>

    <div class="flex flex-1 overflow-hidden">
      <!-- Sidebar overlay for mobile -->
      <div
        v-if="sidebarOpen"
        @click="sidebarOpen = false"
        class="xl:hidden fixed inset-0 bg-overlay z-30"
      ></div>

      <!-- Sidebar - Projects only -->
      <aside
        :class="[
          'fixed xl:relative inset-y-0 left-0 top-14 xl:top-0 z-40 flex-shrink-0 border-r border-border-subtle bg-surface flex flex-col transition-all duration-300',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full xl:translate-x-0',
          sidebarCollapsed ? 'xl:w-0 xl:border-r-0 xl:overflow-hidden' : 'w-64 xl:w-48 2xl:w-64'
        ]"
      >
        <div class="flex-1 overflow-y-auto" :class="sidebarCollapsed ? 'xl:invisible' : ''">
          <ProjectList
            :projects="projects"
            :selected-id="selectedProjectId"
            :health-map="projectHealthMap"
            @select="handleProjectSelect"
            @create="handleCreateProject"
          />
        </div>
      </aside>

      <!-- Sidebar collapse toggle (desktop only) — thin divider, reveals on hover -->
      <button
        @click="sidebarCollapsed = !sidebarCollapsed"
        :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
        class="hidden xl:flex items-center justify-center w-3 flex-shrink-0 border-r border-border-subtle hover:border-primary hover:bg-primary-subtle transition-all group cursor-col-resize"
      >
        <svg :class="['w-2.5 h-2.5 text-transparent group-hover:text-primary-text transition-all', sidebarCollapsed ? 'rotate-180' : '']" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <!-- Main content -->
      <main id="main-content" class="flex-1 overflow-hidden bg-surface-alt relative">

        <div class="relative h-full z-0">
          <ErrorBoundary>
            <router-view v-slot="{ Component }">
              <component :is="Component"
                :project="selectedProject"
                :stats="stats"
                :live-events="liveEvents"
                :is-realtime="isRealtime"
                :active-sessions="activeSessions"
                :recent-errors="recentErrors"
                :stats-loading="statsLoading"
                :last-updated-text="lastUpdatedText"
                :is-stale="isStale"
                @refresh="refreshStats"
              />
            </router-view>
          </ErrorBoundary>
        </div>
      </main>
    </div>

    <!-- Project Members Modal -->
    <ProjectMembers
      v-if="selectedProject"
      :show="showMembers"
      :project-id="selectedProject.id"
      @close="showMembers = false"
    />

    <!-- Change Password Modal -->
    <FormModal :show="showPasswordModal" title="Change Password" max-width="sm" @close="showPasswordModal = false; resetPasswordForm()">
      <AlertBanner v-if="passwordError" variant="error" class="mb-3">{{ passwordError }}</AlertBanner>
      <AlertBanner v-if="passwordSuccess" variant="success" class="mb-3">Password changed successfully!</AlertBanner>
      <div class="space-y-3">
        <FormField id="dashboard-current-password" ref="currentPasswordRef" v-model="currentPassword" type="password" placeholder="Current password" autocomplete="current-password" />
        <FormField id="dashboard-new-password" v-model="newPassword" type="password" placeholder="New password" autocomplete="new-password" />
        <div class="mt-1 h-1.5 bg-surface-raised rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all duration-300" :style="{ width: passwordStrength + '%' }" :class="passwordStrength < 30 ? 'bg-error-indicator' : passwordStrength < 70 ? 'bg-warning-indicator' : 'bg-success-indicator'"></div>
        </div>
        <div class="mt-1 flex flex-wrap gap-x-3 text-xs">
          <span :class="newPassword.length >= 12 ? 'text-success-text' : 'text-text-faint'">12+ chars</span>
          <span :class="/[A-Z]/.test(newPassword) ? 'text-success-text' : 'text-text-faint'">Uppercase</span>
          <span :class="/\d/.test(newPassword) ? 'text-success-text' : 'text-text-faint'">Number</span>
        </div>
        <FormField id="dashboard-confirm-password" v-model="confirmPassword" type="password" placeholder="Confirm new password" autocomplete="new-password" />
      </div>
      <template #footer>
        <ActionButton variant="secondary" size="sm" @click="showPasswordModal = false; resetPasswordForm()"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
        <ActionButton variant="primary" size="sm" :loading="changingPassword" @click="handleChangePassword"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg></template>Change</ActionButton>
      </template>
    </FormModal>

    <!-- Key Management Modal -->
    <FormModal :show="showKeyManager && !!selectedProject" title="API Key Management" @close="showKeyManager = false">
      <template v-if="selectedProject">
        <!-- Current Key Info -->
        <div class="space-y-3">
          <div class="bg-surface-alt/50 rounded-lg p-3">
            <div class="text-label mb-1">Current API Key</div>
            <div class="font-mono text-sm text-text-primary truncate">{{ selectedProject.api_key }}</div>
            <div v-if="keyStatus?.key_rotated_at" class="text-xs text-text-faint mt-1">
              Rotated {{ new Date(keyStatus.key_rotated_at).toLocaleDateString() }}
            </div>
          </div>

          <!-- Previous Key Status -->
          <div v-if="keyStatus?.has_previous_key" class="bg-warning-bg rounded-lg p-3 border border-warning-border">
            <div class="flex items-center justify-between">
              <div>
                <div class="text-label text-warning-text">Previous Key Active</div>
                <div class="text-xs text-warning-text mt-1">{{ formatGraceRemaining(keyStatus.previous_key_expires_at!) }}</div>
              </div>
              <ActionButton variant="danger" size="sm" :loading="keyRevoking" @click="handleRevokeKey">Revoke Now</ActionButton>
            </div>
          </div>

          <!-- Rotate Key -->
          <div class="border-t border-border-default pt-3">
            <div class="text-label mb-2">Rotate Key</div>
            <div class="text-xs text-text-faint mb-3">Generate a new API key. The old key will remain valid during the grace period.</div>
            <div class="flex items-center gap-2 mb-3">
              <FormField id="dashboard-grace-period" label="Grace period:" type="select" v-model="selectedGracePeriod" class="flex-1">
                <option :value="0">Immediate</option>
                <option :value="1">1 hour</option>
                <option :value="24">24 hours</option>
                <option :value="168">7 days</option>
              </FormField>
            </div>
            <ActionButton variant="primary" size="md" :loading="keyRotating" class="w-full" @click="handleRotateKey">Rotate API Key</ActionButton>
          </div>
        </div>
      </template>
      <template #footer>
        <ActionButton variant="secondary" size="sm" class="w-full" @click="showKeyManager = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Close</ActionButton>
      </template>
    </FormModal>

    <!-- Setup Wizard (shown after project creation) -->
    <SetupWizard
      v-if="selectedProject"
      :show="showSetupWizard"
      :project-id="selectedProject.id"
      :api-key="selectedProject.api_key"
      @close="showSetupWizard = false"
    />

  </div>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick, provide } from 'vue'
import { useRouter } from 'vue-router'
import ProjectList from './ProjectList.vue'
import ErrorBoundary from './ErrorBoundary.vue'
import ProjectMembers from './ProjectMembers.vue'
import SetupWizard from './SetupWizard.vue'
import FormModal from './ui/FormModal.vue'
import BrandMark from './ui/BrandMark.vue'
import ActionButton from './ui/ActionButton.vue'
import FormField from './ui/FormField.vue'
import DropdownMenu from './ui/DropdownMenu.vue'
import AlertBanner from './ui/AlertBanner.vue'
import { fetchProjects, fetchApiKey, createProject, clearAuth, changePassword, rotateApiKey, revokePreviousKey, fetchKeyStatus, fetchAllProjectHealth, fetchSdkSri, auth, type Project, type ProjectHealthResponse, API_URL } from '../api'
import { useToast } from '../composables/useToast'
import { useRealtimeStats } from '../composables/useRealtimeStats'
import { useTheme } from '../composables/useTheme'
import { formatTimeAgo } from '../utils/formatters'


const { resolvedTheme, toggle } = useTheme()

const docsUrl = 'https://theoros.aranea.dev'

const toast = useToast()

const router = useRouter()

// Self Tracking (uses auto-detection for endpoint)
const trackerKey = import.meta.env.VITE_TRACKER_PROJECT_KEY
if (trackerKey) {
    const script = document.createElement('script')
    const baseUrl = API_URL.startsWith('http') ? API_URL : globalThis.location.origin + API_URL
    script.src = `${baseUrl}/t.js`
    script.dataset.key = trackerKey
    document.head.append(script)
}

// Use reactive auth state - automatically updates when auth changes
const currentUser = computed(() => auth.user)
const isAdmin = computed(() => currentUser.value?.role === 'admin')

// Snippet copy functionality
const snippetCopied = ref(false)
const sriHash = ref('')
const snippetUrl = computed(() => {
    const base = API_URL.replace('/api/v1', '').replace('/v1', '')
    return base.startsWith('http') ? base : globalThis.location.origin + base
})
const snippetCode = computed(() => {
    if (!selectedProject.value) return ''
    const integrity = sriHash.value ? ` integrity="${sriHash.value}" crossorigin="anonymous"` : ''
    return `<script src="${snippetUrl.value}/t.js" data-key="${selectedProject.value.api_key}"${integrity}></` + 'script>'
})

async function copySnippet() {
    if (!selectedProject.value) return
    try {
        await navigator.clipboard.writeText(snippetCode.value)
        snippetCopied.value = true
        toast.success('Snippet copied to clipboard!')
        setTimeout(() => { snippetCopied.value = false }, 2000)
    } catch {
        toast.error('Failed to copy snippet')
    }
}

const projects = ref<Project[]>([])
const STORAGE_KEY = 'selectedProjectId'
const selectedProjectId = ref<string | undefined>(localStorage.getItem(STORAGE_KEY) ?? undefined)
const sidebarOpen = ref(false)
const sidebarCollapsed = ref(false)
const userMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)
const showMembers = ref(false)
const showPasswordModal = ref(false)
const currentPasswordRef = ref<HTMLInputElement | null>(null)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const changingPassword = ref(false)
const passwordError = ref('')
const passwordSuccess = ref(false)

// Key management
const showKeyManager = ref(false)

// Focus management for modals
watch(showPasswordModal, (v) => { if (v) nextTick(() => { currentPasswordRef.value?.focus(); }); });
watch(showKeyManager, (v) => { if (v) nextTick(() => { loadKeyStatus(); }); });

// Setup wizard
const showSetupWizard = ref(false)
const keyStatus = ref<{ key_rotated_at: string | null; previous_key_expires_at: string | null; has_previous_key: boolean } | null>(null)
const keyRotating = ref(false)
const keyRevoking = ref(false)
const selectedGracePeriod = ref(24)

async function loadKeyStatus() {
  if (!selectedProject.value) return
  try {
    keyStatus.value = await fetchKeyStatus(selectedProject.value.id)
  } catch {
    keyStatus.value = null
  }
}

async function handleRotateKey() {
  if (!selectedProject.value) return
  keyRotating.value = true
  try {
    const result = await rotateApiKey(selectedProject.value.id, selectedGracePeriod.value)
    // Update the project's api_key in local state
    const project = projects.value.find(p => p.id === selectedProject.value!.id)
    if (project) project.api_key = result.api_key
    toast.success(`API key rotated${result.gracePeriodHours > 0 ? ` (old key valid for ${result.gracePeriodHours}h)` : ''}`)
    await loadKeyStatus()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to rotate key')
  } finally {
    keyRotating.value = false
  }
}

async function handleRevokeKey() {
  if (!selectedProject.value) return
  keyRevoking.value = true
  try {
    await revokePreviousKey(selectedProject.value.id)
    toast.success('Previous key revoked')
    await loadKeyStatus()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to revoke key')
  } finally {
    keyRevoking.value = false
  }
}

function formatGraceRemaining(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return 'Expired'
  const hours = Math.floor(ms / 3600000)
  const mins = Math.floor((ms % 3600000) / 60000)
  if (hours > 0) return `${hours}h ${mins}m remaining`
  return `${mins}m remaining`
}

const isOwnerOrAdmin = computed(() => {
  if (!selectedProject.value) return false
  const role = selectedProject.value.user_role
  return isAdmin.value || !role || role === 'owner'
})

const passwordStrength = computed(() => {
  let score = 0;
  if (newPassword.value.length >= 12) score += 34;
  if (/[A-Z]/.test(newPassword.value)) score += 33;
  if (/\d/.test(newPassword.value)) score += 33;
  return score;
})

function resetPasswordForm() {
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  passwordError.value = ''
  passwordSuccess.value = false
}

async function handleChangePassword() {
  passwordError.value = ''
  passwordSuccess.value = false
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = 'Passwords do not match'
    return
  }
  if (newPassword.value.length < 12) {
    passwordError.value = 'Password must be at least 12 characters'
    return
  }
  changingPassword.value = true
  try {
    await changePassword(currentPassword.value, newPassword.value)
    passwordSuccess.value = true
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    setTimeout(() => { showPasswordModal.value = false; resetPasswordForm() }, 1500)
  } catch (error) {
    passwordError.value = error instanceof Error ? error.message : 'Failed to change password'
  } finally {
    changingPassword.value = false
  }
}

// Click outside handler for user menu
function handleClickOutside(event: MouseEvent) {
  if (userMenuRef.value && !userMenuRef.value.contains(event.target as Node)) {
    userMenuOpen.value = false
  }
}

// Escape key handler for user menu
function handleEscapeKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && userMenuOpen.value) {
    userMenuOpen.value = false
  }
}

// Use realtime stats with WebSocket
const {
  stats,
  liveEvents,
  isRealtime,
  loading: statsLoading,
  refresh: refreshStats,
  lastUpdated,
  // New real-time data
  activeSessions,
  recentErrors,
  projectHealth
} = useRealtimeStats(selectedProjectId)

// Last updated indicator (for header bar)
const lastUpdatedText = ref('')
const isStale = ref(false)
let lastUpdatedTimer: ReturnType<typeof setInterval> | null = null

function updateLastUpdatedText() {
  if (!lastUpdated.value) {
    lastUpdatedText.value = ''
    isStale.value = false
    return
  }
  lastUpdatedText.value = formatTimeAgo(lastUpdated.value.toISOString())
  isStale.value = Date.now() - lastUpdated.value.getTime() > 5 * 60 * 1000
}

watch(lastUpdated, updateLastUpdatedText, { immediate: true })

// Project health statuses (for sidebar dots)
const projectHealthMap = ref<Record<string, ProjectHealthResponse>>({})
const HEALTH_POLL_INTERVAL = 30_000 // 30s — keeps sidebar dots fresh for all projects
let healthPollTimer: ReturnType<typeof setInterval> | null = null

async function loadProjectHealth() {
  try {
    const restHealth = await fetchAllProjectHealth()
    // Merge REST results but don't overwrite any WebSocket-derived entries
    // that have a more recent lastEventAt (WS updates are real-time, REST may lag)
    const merged = { ...restHealth }
    for (const [pid, wsEntry] of Object.entries(projectHealthMap.value)) {
      if (wsEntry.lastEventAt && merged[pid]?.lastEventAt) {
        if (new Date(wsEntry.lastEventAt) > new Date(merged[pid]!.lastEventAt!)) {
          merged[pid] = wsEntry
        }
      } else if (wsEntry.lastEventAt && !merged[pid]?.lastEventAt) {
        merged[pid] = wsEntry
      }
    }
    projectHealthMap.value = merged
  } catch {
    // Silently fail — health dots just won't show
  }
}

// Reload health when project health changes via WebSocket (selected project only)
watch(projectHealth, (newHealth) => {
  if (newHealth && selectedProjectId.value) {
    projectHealthMap.value = {
      ...projectHealthMap.value,
      [selectedProjectId.value]: newHealth
    }
  }
})

// When new events arrive for the selected project, immediately mark it active
// (WS uptime:status only fires on status *transitions*, so if the project was
// already active the sidebar/header wouldn't reflect fresh activity without this)
watch(liveEvents, () => {
  const pid = selectedProjectId.value
  if (!pid || liveEvents.value.length === 0) return
  const current = projectHealthMap.value[pid]
  if (current?.status === 'active') return // already active, no visual change needed
  projectHealthMap.value = {
    ...projectHealthMap.value,
    [pid]: {
      status: 'active',
      lastEventAt: new Date().toISOString(),
      silentForMinutes: 0,
    }
  }
})

const selectedProject = computed(() =>
  projects.value.find(p => p.id === selectedProjectId.value) as Project | undefined
)

// Fetch API key when project changes
watch(selectedProjectId, async (id) => {
  if (!id) return
  const project = projects.value.find(p => p.id === id)
  if (!project || project.api_key) return
  try {
    const { api_key } = await fetchApiKey(id)
    project.api_key = api_key
  } catch {
    // User may not have permission (viewer/editor role)
  }
})

const currentProjectHealth = computed(() => {
  if (!selectedProjectId.value) return null
  return projectHealthMap.value[selectedProjectId.value] ?? null
})

const healthTooltip = computed(() => {
  if (!currentProjectHealth.value) return ''
  const h = currentProjectHealth.value
  if (h.lastEventAt) {
    const ago = formatMinutesAgo(h.silentForMinutes)
    return `Last event: ${ago}`
  }
  return 'No events received yet'
})

function formatMinutesAgo(minutes: number): string {
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m ago`
  const days = Math.floor(hours / 24)
  return `${days}d ${hours % 24}h ago`
}

async function loadProjects() {
  try {
      projects.value = await fetchProjects()
      // Validate stored selection still exists, otherwise pick first
      const stored = selectedProjectId.value
      const valid = stored && projects.value.some(p => p.id === stored)
      if (!valid && projects.value.length > 0) {
          selectedProjectId.value = projects.value[0]?.id
          localStorage.setItem(STORAGE_KEY, selectedProjectId.value!)
      }
      // Fetch API key for initially selected project (watch won't fire if value didn't change)
      const selected = projects.value.find(p => p.id === selectedProjectId.value)
      if (selected && !selected.api_key) {
        fetchApiKey(selected.id).then(res => { selected.api_key = res.api_key }).catch(() => {})
      }
  } catch {
      toast.error("Failed to load projects")
  }
}

async function handleCreateProject(name: string) {
    try {
        const newProject = await createProject(name)
        projects.value.unshift(newProject)
        selectedProjectId.value = newProject.id
        localStorage.setItem(STORAGE_KEY, newProject.id)
        toast.success('Project created successfully')
        showSetupWizard.value = true
    } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to create project')
    }
}

function selectProject(project: Project) {
    selectedProjectId.value = project.id
    localStorage.setItem(STORAGE_KEY, project.id)
}

function handleRenameProject(payload: { id: string; name: string }) {
    const project = projects.value.find(p => p.id === payload.id)
    if (project) project.name = payload.name
}

function handleSettingsDeleteProject(id: string) {
    projects.value = projects.value.filter(p => p.id !== id)
    if (selectedProjectId.value === id) {
        selectedProjectId.value = projects.value.length > 0 ? projects.value[0]?.id : undefined
        if (selectedProjectId.value) {
            localStorage.setItem(STORAGE_KEY, selectedProjectId.value)
        } else {
            localStorage.removeItem(STORAGE_KEY)
        }
    }
}

// Provide callbacks so deeply nested tabs (SettingsTab) can call them directly
provide('renameProject', handleRenameProject)
provide('deleteProject', handleSettingsDeleteProject)
provide('openSetupWizard', () => { showSetupWizard.value = true })

function handleProjectSelect(project: Project) {
    selectProject(project)
    sidebarOpen.value = false // Close sidebar on mobile after selection
}

function handleLogout() {
    userMenuOpen.value = false
    clearAuth()
    router.push('/login')
}

onMounted(() => {
    loadProjects().then(() => loadProjectHealth())
    // Poll health for ALL projects so sidebar dots stay current
    // (WS only covers the selected project room)
    healthPollTimer = setInterval(loadProjectHealth, HEALTH_POLL_INTERVAL)
    lastUpdatedTimer = setInterval(updateLastUpdatedText, 10_000)
    document.addEventListener('click', handleClickOutside)
    document.addEventListener('keydown', handleEscapeKey)
    // Fetch SRI hash for SDK snippet (best-effort, snippet works without it)
    fetchSdkSri().then(res => { sriHash.value = res.hash }).catch(() => {})
})

onUnmounted(() => {
    if (healthPollTimer) { clearInterval(healthPollTimer); healthPollTimer = null }
    if (lastUpdatedTimer) { clearInterval(lastUpdatedTimer); lastUpdatedTimer = null }
    document.removeEventListener('click', handleClickOutside)
    document.removeEventListener('keydown', handleEscapeKey)
})
</script>

<style>
/* Custom scrollbar styling with margin */
.custom-scrollbar::-webkit-scrollbar {
  width: 8px;
  margin: 2px;
}

.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
  margin: 2px;
}

.custom-scrollbar::-webkit-scrollbar-thumb {
  background: var(--color-scrollbar-thumb-muted);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: padding-box;
}

.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: var(--color-scrollbar-thumb-muted-hover);
  border: 2px solid transparent;
  background-clip: padding-box;
}

/* Firefox scrollbar */
.custom-scrollbar {
  scrollbar-width: thin;
  scrollbar-color: var(--color-scrollbar-thumb-muted) transparent;
}

/* Global scrollbar styling */
*::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

*::-webkit-scrollbar-track {
  background: transparent;
  margin: 2px;
}

*::-webkit-scrollbar-thumb {
  background: var(--color-scrollbar-thumb-muted);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: padding-box;
}

*::-webkit-scrollbar-thumb:hover {
  background: var(--color-scrollbar-thumb-muted-hover);
  border: 2px solid transparent;
  background-clip: padding-box;
}

* {
  scrollbar-width: thin;
  scrollbar-color: var(--color-scrollbar-thumb-muted) transparent;
}
</style>
