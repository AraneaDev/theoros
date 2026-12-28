---
title: What is Usage Tracker?
description: Usage Tracker - Self-hosted web analytics platform with real-time insights, privacy-by-design and full control over your data
---

# What is Usage Tracker?

## Overview

**Usage Tracker** is a fully self-hosted web analytics platform that lets you understand how people use your websites and web applications. You don't depend on any external service, and you keep full control over every piece of data you collect.

The platform is built on four building blocks that work together as a complete analytics system:

<FeatureGrid>
  <FeatureCard icon="code" iconColor="purple" title="Browser SDK">
    Lightweight tracking script (~10 KB gzipped) that automatically captures pageviews, clicks, scroll behavior, form interactions, errors and performance. No dependencies.
  </FeatureCard>
  <FeatureCard icon="server" iconColor="blue" title="Server & API">
    Fast Fastify server with PostgreSQL database. Processes events, provides a comprehensive REST API, WebSocket real-time updates, and powerful analytical queries.
  </FeatureCard>
  <FeatureCard icon="layout-dashboard" iconColor="green" title="Dashboard">
    Modern Vue 3 SPA with specialized tabs: real-time statistics, session analysis, engagement, attribution, custom events, funnel analysis, trend charts, journey maps, performance monitoring, error analysis, cohort analysis, data management and project settings.
  </FeatureCard>
  <FeatureCard icon="container" iconColor="orange" title="Docker Infrastructure">
    One Docker container with PostgreSQL inside. One command starts the entire platform on your own servers.
  </FeatureCard>
</FeatureGrid>

The dashboard supports both a **dark and light theme**, switchable via a toggle in the header. On first visit, it automatically picks up your operating system's preference.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Both themes - automatic system preference detection with manual toggle in the header" />

### Core Values

<FeatureGrid>
  <FeatureCard icon="lock" iconColor="green" title="Fully GDPR/AVG Compliant">
    Automatic PII filtering, DNT/GPC support, built-in data subject rights API, opt-in visitor tracking, automatic data retention, and no cookie banner needed. Full GDPR/AVG compliance out of the box.
  </FeatureCard>
  <FeatureCard icon="home" iconColor="blue" title="100% Self-hosted">
    All data stays on your own servers. No external dependencies, no SaaS risks, no vendor lock-in. You own your data.
  </FeatureCard>
  <FeatureCard icon="zap" iconColor="orange" title="Real-time Insights">
    WebSocket-based live updates. See new events, sessions, and errors appear instantly in the dashboard without page refresh.
  </FeatureCard>
  <FeatureCard icon="bar-chart" iconColor="purple" title="In-depth Analytics">
    From high-level overviews to individual session timelines, user journey flows, funnel analysis, click pattern detection, and Core Web Vitals. Everything lives in one platform.
  </FeatureCard>
</FeatureGrid>

### More Built-in Capabilities

Beyond the core building blocks, the platform includes a wide range of analytics, automation, and operational tools:

<FeatureGrid>
  <FeatureCard icon="save" iconColor="indigo" title="Saved Views">
    Save and restore complete dashboard configurations including the active tab, date range, and filter settings. Quickly switch between different analysis perspectives without reconfiguring each time.
  </FeatureCard>
  <FeatureCard icon="users" iconColor="teal" title="Visitor Analytics">
    Get insights into new versus returning visitors with dedicated trend charts and behavior comparisons. Understand audience loyalty and acquisition patterns at a glance.
  </FeatureCard>
  <FeatureCard icon="bell-ring" iconColor="orange" title="Anomaly Detection">
    Automatically spots unusual patterns in traffic volume, conversion rates, and page performance, not just error spikes. You get alerts when metrics deviate significantly from expected baselines.
  </FeatureCard>
  <FeatureCard icon="calendar" iconColor="blue" title="Scheduled Reports">
    Set up automated daily, weekly, or monthly digest reports delivered via webhooks. Keep stakeholders informed with regular analytics summaries without any manual effort.
  </FeatureCard>
  <FeatureCard icon="monitor" iconColor="purple" title="Server-Side Event API">
    Ingest events directly from your backend systems through a dedicated server-side endpoint with batch support. Track server-rendered pages, API usage, and backend workflows alongside client-side data.
  </FeatureCard>
  <FeatureCard icon="activity" iconColor="green" title="Pipeline Health Dashboard">
    Monitor the real-time health of the data ingestion pipeline from the Admin panel. View queue depths, processing rates, and system status to make sure data collection is running smoothly.
  </FeatureCard>
  <FeatureCard icon="shield" iconColor="red" title="SRI for SDK">
    The SDK script tag supports a Subresource Integrity (SRI) hash, ensuring that the loaded script has not been tampered with. Strengthens supply-chain security for all tracked sites.
  </FeatureCard>
  <FeatureCard icon="mouse-pointer-click" iconColor="pink" title="Click Pattern Detection">
    Automatically detects rage clicks (frustrated repeated clicks), dead clicks (clicks on non-interactive elements), and quick clicks. These patterns surface UX problems before they impact conversion rates.
  </FeatureCard>
  <FeatureCard icon="users" iconColor="cyan" title="Cohort Analysis & Retention">
    Weekly retention cohort matrix with segmentation by acquisition week, traffic source, and device type. Color-coded retention percentages and summary cards for week 1-4 retention rates.
  </FeatureCard>
  <FeatureCard icon="alert-triangle" iconColor="red" title="Error Spike Detection">
    Automatic detection of error rate spikes with dedicated error detail pages per fingerprint. Because errors are captured alongside all analytics data, you see exactly where the user was and what they were doing — eliminating the need to ask users to reproduce issues. View error trends, affected sessions, related errors, stack traces, and save structured bug reports with status tracking and Markdown export directly from the dashboard.
  </FeatureCard>
</FeatureGrid>
