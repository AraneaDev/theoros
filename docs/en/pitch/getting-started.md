---
title: Get Started
description: Quick deployment guide, infrastructure requirements, and team collaboration features
---

# Get Started

## Get Started in Minutes

Usage Tracker is designed for rapid deployment. Go from zero to a fully operational analytics platform in under 15 minutes, with no complex configuration or external dependencies to manage.

### Step 1: Start the server

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
docker compose up -d
```

### Step 2: Add tracking to your website

```html
<script src="https://your-server.com/t.js"
        data-key="your-api-key">
</script>
```

After creating a project, an interactive **setup wizard** walks you through integration step by step: copy the snippet, send a test event, and watch for the first real event from your website. Everything is verified in real time via WebSocket, so you know the moment it is working.

The SDK automatically detects everything that matters:

- **Page views**, including SPA navigation
- **Clicks**, with element position and interaction data
- **Scroll depth** at 25%, 50%, 75%, 90%, and 100%
- **Form interactions** (focus, blur, submit, no content captured)
- **JavaScript errors** with full stack traces
- **Core Web Vitals** (LCP, FCP, CLS)
- **Session information** including duration, referrer, and UTM parameters
- **Outbound link clicks** with destination URL, link text, and source page
- **Visitor country** via privacy-safe GeoIP lookup (IP never stored)

### Infrastructure Requirements

<FeatureGrid>
<FeatureCard title="Minimum Requirements" icon="check">
1 vCPU, 1GB RAM, 10GB storage. It runs on any VPS, dedicated server, or cloud instance you already have.
</FeatureCard>
<FeatureCard title="Recommended" icon="check">
2 vCPU, 2GB RAM, 50GB SSD. Comfortably handles sites with 100,000+ page views per day.
</FeatureCard>
</FeatureGrid>

## Team & Collaboration

Usage Tracker supports multiple projects and users with fine-grained permissions. Share insights across your entire team without paying a cent in additional license costs.

<FeatureGrid>
<FeatureCard title="Multi-project" icon="bar-chart">
Manage all your websites from a single installation. Each project gets its own data, settings, and access permissions.
</FeatureCard>
<FeatureCard title="Project Sharing" icon="users">
Invite team members by email and set permissions per user: owner, editor, or viewer. The right people see the right data.
</FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="Project sharing with team members: add members, manage permissions, and collaborate on analyses." />

## Why Usage Tracker

In the age of AI, teams ship web applications faster than ever. Every new product, every prototype, every customer-facing tool needs analytics from day one. Usage Tracker is the single platform that covers all of it — drop in one script tag and you have error tracking, performance monitoring, funnels, and attribution working instantly.

Web analytics no longer has to be a trade-off between functionality and privacy, or between insight and budget. **Usage Tracker** proves that a powerful, all-in-one analytics platform can also be fully privacy-respecting, at a fraction of the cost of fragmented SaaS solutions.

### Ready to take control of your web analytics?

Stop paying thousands per month for fragmented tools that treat your data as theirs. Take control with Usage Tracker today.

<FeatureGrid>
<FeatureCard title="7-in-1" icon="wrench">
Tools replaced
</FeatureCard>
<FeatureCard title="90%+" icon="coins">
Cost savings
</FeatureCard>
<FeatureCard title="0" icon="lock">
Data sent to third parties
</FeatureCard>
<FeatureCard title="15 min" icon="timer">
Deployment time
</FeatureCard>
</FeatureGrid>
