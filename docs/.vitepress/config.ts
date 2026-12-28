import { defineConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'

const manualSidebarEn = [
  {
    text: 'Getting Started',
    items: [
      { text: 'Getting Started', link: '/en/manual/getting-started' },
      { text: 'Login & Security', link: '/en/manual/login-security' },
      { text: 'Managing Projects', link: '/en/manual/managing-projects' },
      { text: 'SDK Integration', link: '/en/manual/sdk-integration' },
    ],
  },
  {
    text: 'Dashboard',
    items: [
      { text: 'Overview', link: '/en/manual/dashboard-overview' },
      { text: 'Page Analytics', link: '/en/manual/page-analytics' },
      { text: 'Sessions', link: '/en/manual/sessions' },
      { text: 'Engagement', link: '/en/manual/engagement' },
      { text: 'Custom Events', link: '/en/manual/custom-events' },
      { text: 'Analytics & Trends', link: '/en/manual/analytics-trends' },
      { text: 'Attribution', link: '/en/manual/attribution' },
      { text: 'Funnels', link: '/en/manual/funnels' },
      { text: 'Cohorts', link: '/en/manual/cohorts' },
      { text: 'User Journey', link: '/en/manual/user-journey' },
      { text: 'Performance', link: '/en/manual/performance' },
      { text: 'Error Tracking', link: '/en/manual/error-tracking' },
      { text: 'Data & Export', link: '/en/manual/data-export' },
    ],
  },
  {
    text: 'Configuration',
    items: [
      { text: 'Settings', link: '/en/manual/settings' },
      { text: 'Administration', link: '/en/manual/administration' },
      { text: 'Date Range & Annotations', link: '/en/manual/date-range-annotations' },
    ],
  },
  {
    text: 'Server SDKs',
    items: [
      { text: 'Overview', link: '/en/manual/server-sdks' },
      { text: 'PHP SDK', link: '/en/manual/sdk-php' },
      { text: 'Node.js SDK', link: '/en/manual/sdk-node' },
      { text: 'Python SDK', link: '/en/manual/sdk-python' },
      { text: '.NET SDK', link: '/en/manual/sdk-dotnet' },
    ],
  },
  {
    text: 'Reference',
    items: [
      { text: 'API Reference', link: '/en/manual/api-reference' },
      { text: 'Server-Side API', link: '/en/manual/server-side-api' },
      { text: 'Database Schema', link: '/en/manual/database-schema' },
      { text: 'CLI Commands', link: '/en/manual/cli-commands' },
    ],
  },
  {
    text: 'Deployment',
    items: [
      { text: 'Deployment Guide', link: '/en/manual/deployment' },
    ],
  },
]

const overviewSidebarEn = [
  {
    text: 'Overview',
    items: [
      { text: 'What is Usage Tracker?', link: '/en/overview/' },
      { text: 'Architecture', link: '/en/overview/architecture' },
      { text: 'Browser SDK', link: '/en/overview/sdk' },
      { text: 'Privacy & Compliance', link: '/en/overview/privacy' },
    ],
  },
  {
    text: 'Dashboard',
    items: [
      { text: 'Overview', link: '/en/overview/dashboard' },
      { text: 'Analytics & Visualization', link: '/en/overview/analytics' },
      { text: 'Tracking & Attribution', link: '/en/overview/tracking' },
      { text: 'Monitoring & Data', link: '/en/overview/monitoring' },
    ],
  },
  {
    text: 'Platform',
    items: [
      { text: 'Security & Administration', link: '/en/overview/security' },
      { text: 'API & Infrastructure', link: '/en/overview/api-infrastructure' },
    ],
  },
]

const pitchSidebarEn = [
  {
    text: 'Pitch',
    items: [
      { text: 'The Pitch', link: '/en/pitch/' },
      { text: 'What You Get', link: '/en/pitch/features' },
      { text: 'How We Compare', link: '/en/pitch/comparison' },
      { text: 'Pricing & Privacy', link: '/en/pitch/pricing' },
      { text: 'Built to Last', link: '/en/pitch/technology' },
      { text: 'Get Started', link: '/en/pitch/getting-started' },
    ],
  },
]

const overviewSidebarNl = [
  {
    text: 'Overzicht',
    items: [
      { text: 'Wat is Usage Tracker?', link: '/nl/overview/' },
      { text: 'Architectuur', link: '/nl/overview/architecture' },
      { text: 'Browser SDK', link: '/nl/overview/sdk' },
      { text: 'Privacy & Compliance', link: '/nl/overview/privacy' },
    ],
  },
  {
    text: 'Dashboard',
    items: [
      { text: 'Overzicht', link: '/nl/overview/dashboard' },
      { text: 'Analytics & Visualisatie', link: '/nl/overview/analytics' },
      { text: 'Tracking & Attributie', link: '/nl/overview/tracking' },
      { text: 'Monitoring & Data', link: '/nl/overview/monitoring' },
    ],
  },
  {
    text: 'Platform',
    items: [
      { text: 'Beveiliging & Beheer', link: '/nl/overview/security' },
      { text: 'API & Infrastructuur', link: '/nl/overview/api-infrastructure' },
    ],
  },
]

const pitchSidebarNl = [
  {
    text: 'Pitch',
    items: [
      { text: 'De Pitch', link: '/nl/pitch/' },
      { text: 'Wat U Krijgt', link: '/nl/pitch/features' },
      { text: 'Hoe Wij Ons Onderscheiden', link: '/nl/pitch/comparison' },
      { text: 'Prijzen & Privacy', link: '/nl/pitch/pricing' },
      { text: 'Gebouwd om te Blijven', link: '/nl/pitch/technology' },
      { text: 'Aan de Slag', link: '/nl/pitch/getting-started' },
    ],
  },
]

const manualSidebarNl = [
  {
    text: 'Aan de slag',
    items: [
      { text: 'Aan de slag', link: '/nl/manual/getting-started' },
      { text: 'Inloggen & beveiliging', link: '/nl/manual/login-security' },
      { text: 'Projecten beheren', link: '/nl/manual/managing-projects' },
      { text: 'SDK integratie', link: '/nl/manual/sdk-integration' },
    ],
  },
  {
    text: 'Dashboard',
    items: [
      { text: 'Overzicht', link: '/nl/manual/dashboard-overview' },
      { text: 'Pagina-analyse', link: '/nl/manual/page-analytics' },
      { text: 'Sessies', link: '/nl/manual/sessions' },
      { text: 'Engagement', link: '/nl/manual/engagement' },
      { text: 'Custom Events', link: '/nl/manual/custom-events' },
      { text: 'Analytics & trendanalyse', link: '/nl/manual/analytics-trends' },
      { text: 'Attributie', link: '/nl/manual/attribution' },
      { text: 'Trechteranalyse', link: '/nl/manual/funnels' },
      { text: 'Cohorten', link: '/nl/manual/cohorts' },
      { text: 'User Journey', link: '/nl/manual/user-journey' },
      { text: 'Performance', link: '/nl/manual/performance' },
      { text: 'Foutopsporing', link: '/nl/manual/error-tracking' },
      { text: 'Data & export', link: '/nl/manual/data-export' },
    ],
  },
  {
    text: 'Configuratie',
    items: [
      { text: 'Instellingen', link: '/nl/manual/settings' },
      { text: 'Beheer', link: '/nl/manual/administration' },
      { text: 'Datumbereik & annotaties', link: '/nl/manual/date-range-annotations' },
    ],
  },
  {
    text: 'Server SDK\'s',
    items: [
      { text: 'Overzicht', link: '/nl/manual/server-sdks' },
      { text: 'PHP SDK', link: '/nl/manual/sdk-php' },
      { text: 'Node.js SDK', link: '/nl/manual/sdk-node' },
      { text: 'Python SDK', link: '/nl/manual/sdk-python' },
      { text: '.NET SDK', link: '/nl/manual/sdk-dotnet' },
    ],
  },
  {
    text: 'Referentie',
    items: [
      { text: 'API-referentie', link: '/nl/manual/api-reference' },
      { text: 'Server-Side API', link: '/nl/manual/server-side-api' },
      { text: 'Databaseschema', link: '/nl/manual/database-schema' },
      { text: 'CLI-commando\'s', link: '/nl/manual/cli-commands' },
    ],
  },
  {
    text: 'Deployment',
    items: [
      { text: 'Deployment Handleiding', link: '/nl/manual/deployment' },
    ],
  },
]

export default withMermaid(defineConfig({
  title: 'Usage Tracker',
  description: 'Self-hosted web analytics platform',
  base: '/docs/',

  srcExclude: ['html/**'],

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/docs/favicon.svg' }],
  ],

  locales: {
    en: {
      label: 'English',
      lang: 'en',
      link: '/en/',
      themeConfig: {
        nav: [
          { text: 'Overview', link: '/en/overview/' },
          { text: 'Manual', link: '/en/manual/getting-started' },
          { text: 'Pitch', link: '/en/pitch/' },
          { text: 'One-Pager', link: '/en/one-pager' },
          { text: 'Pitch Deck', link: '/en/pitch-deck' },
        ],
        sidebar: {
          '/en/manual/': manualSidebarEn,
          '/en/overview/': overviewSidebarEn,
          '/en/pitch/': pitchSidebarEn,
        },
      },
    },
    nl: {
      label: 'Nederlands',
      lang: 'nl',
      link: '/nl/',
      themeConfig: {
        outlineTitle: 'Op deze pagina',
        nav: [
          { text: 'Overzicht', link: '/nl/overview/' },
          { text: 'Handleiding', link: '/nl/manual/getting-started' },
          { text: 'Pitch', link: '/nl/pitch/' },
          { text: 'Samenvatting', link: '/nl/one-pager' },
          { text: 'Pitch Deck', link: '/nl/pitch-deck' },
        ],
        sidebar: {
          '/nl/manual/': manualSidebarNl,
          '/nl/overview/': overviewSidebarNl,
          '/nl/pitch/': pitchSidebarNl,
        },
      },
    },
  },

  themeConfig: {
    search: {
      provider: 'local',
      options: {
        locales: {
          nl: {
            translations: {
              button: { buttonText: 'Zoeken', buttonAriaLabel: 'Zoeken' },
              modal: {
                noResultsText: 'Geen resultaten voor',
                resetButtonTitle: 'Zoekopdracht wissen',
                footer: {
                  selectText: 'Selecteren',
                  navigateText: 'Navigeren',
                  closeText: 'Sluiten',
                },
              },
            },
          },
        },
      },
    },
    socialLinks: [],
  },
}))
