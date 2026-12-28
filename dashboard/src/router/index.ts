import { createRouter, createWebHistory } from 'vue-router';
import { isAuthenticated, getCurrentUser } from '../api';
import DashboardLayout from '../components/DashboardLayout.vue';
import Login from '../views/Login.vue';
import Register from '../views/Register.vue';
import AdminPanel from '../views/AdminPanel.vue';
import TwoFactorSetup from '../views/TwoFactorSetup.vue';
import TwoFactorVerify from '../views/TwoFactorVerify.vue';

const routes = [
  {
    path: '/',
    component: DashboardLayout,
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        component: () => import('../components/Dashboard.vue'),
        children: [
          { path: '', name: 'overview', component: () => import('../components/tabs/OverviewTab.vue') },
          { path: 'pages', name: 'pages', component: () => import('../components/tabs/PagesTab.vue') },
          { path: 'sessions', name: 'sessions', component: () => import('../components/tabs/SessionsTab.vue') },
          { path: 'engagement', name: 'engagement', component: () => import('../components/tabs/EngagementTab.vue') },
          { path: 'attribution', name: 'attribution', component: () => import('../components/tabs/AttributionTab.vue') },
          { path: 'custom-events', name: 'custom-events', component: () => import('../components/tabs/CustomEventsTab.vue') },
          { path: 'funnels', name: 'funnels', component: () => import('../components/tabs/FunnelsTab.vue') },
          { path: 'cohorts', name: 'cohorts', component: () => import('../components/tabs/CohortsTab.vue') },
          { path: 'analytics', name: 'analytics', component: () => import('../components/tabs/AnalyticsTab.vue') },
          { path: 'journey', name: 'journey', component: () => import('../components/tabs/JourneyTab.vue') },
          { path: 'performance', name: 'performance', component: () => import('../components/tabs/PerformanceTab.vue') },
          { path: 'errors', name: 'errors', component: () => import('../components/tabs/ErrorsTab.vue') },
          { path: 'errors/:fingerprint', name: 'error-detail', component: () => import('../components/tabs/ErrorDetailPage.vue'), meta: { title: 'Error Detail' } },
          { path: 'data', name: 'data', component: () => import('../components/tabs/DataTab.vue') },
          { path: 'settings', name: 'settings', component: () => import('../components/tabs/SettingsTab.vue') },
        ]
      }
    ]
  },
  {
    path: '/login',
    component: Login
  },
  {
    path: '/register',
    component: Register
  },
  {
    path: '/2fa/setup',
    component: TwoFactorSetup,
    meta: { requires2FAPending: true }
  },
  {
    path: '/2fa/verify',
    component: TwoFactorVerify,
    meta: { requires2FAPending: true }
  },
  {
    path: '/admin',
    component: AdminPanel,
    meta: { requiresAuth: true, adminOnly: true }
  }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

router.beforeEach((to, _from, next) => {
  const hasPendingToken = !!sessionStorage.getItem('pending_2fa_token');
  if (to.meta.requires2FAPending) {
    return hasPendingToken ? next() : next('/login');
  }
  if (to.meta.requiresAuth && !isAuthenticated()) {
    next('/login');
  } else if (to.meta.adminOnly) {
      const user = getCurrentUser();
      if (user?.role === 'admin') {
          next();
      } else {
          next('/');
      }
  } else {
    next();
  }
});

export default router;
