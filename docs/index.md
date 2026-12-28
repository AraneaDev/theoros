---
layout: home
title: Theoros documentation
titleTemplate: false
hero:
  name: Theoros
  text: "See what visitors do on your website"
  tagline: "Statistics and errors on your own server, in one container. No cookies, no recordings of the screen, and no company in between."
  actions:
    - theme: brand
      text: Install
      link: /get-started/install
    - theme: alt
      text: Track a website
      link: /get-started/projects
---

<div class="kn-frame">
<img src="./images/dashboard/overview.png" width="1440" height="900" alt="Overview of a project with visitors, bounce rate and session duration above the trend of the last days">
</div>
<div class="kn-caption">
<span>The overview of a project. It updates while visitors are on the website.</span>
<a href="./dashboard/overview">What each figure means</a>
</div>

## Install

On a machine with Docker, run one line:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install.sh | sh
```

It makes the secrets, starts the container and prints your login. The same line updates Theoros later. You can [read the script first](./get-started/install.md#read-the-script-first).

Then put one tag in your pages:

```html
<script src="https://stats.example.com/t.js" data-key="YOUR_PROJECT_KEY"></script>
```

<div class="kn-tiles">
<div class="kn-tile">
<h3 class="kn-tile-title"><span aria-hidden="true" class="glyph">!</span>Errors</h3>
<img loading="lazy" src="./images/dashboard/errors.png" alt="Errors tab with the number of errors and their trend, split into client and server">
<p>Errors from the browser and from your servers in one list, with the visit they happened in.</p>
<a class="kn-more" href="./dashboard/errors">Find an error →</a>
</div>
<div class="kn-tile">
<h3 class="kn-tile-title"><span aria-hidden="true" class="glyph">≡</span>Sessions</h3>
<img loading="lazy" src="./images/dashboard/sessions-expanded.png" alt="One session opened, with its events in order">
<p>One visit from event to event, to see what somebody did before it went wrong.</p>
<a class="kn-more" href="./dashboard/sessions">Follow a visit →</a>
</div>
<div class="kn-tile">
<h3 class="kn-tile-title"><span aria-hidden="true" class="glyph">▽</span>Funnels</h3>
<img loading="lazy" src="./images/dashboard/funnels.png" alt="A funnel with the number of visitors at each step">
<p>The step of a signup or checkout where visitors drop out.</p>
<a class="kn-more" href="./dashboard/funnels">Make a funnel →</a>
</div>
<div class="kn-tile">
<h3 class="kn-tile-title"><span aria-hidden="true" class="glyph">■</span>Performance</h3>
<img loading="lazy" src="./images/dashboard/performance.png" alt="Performance tab with Web Vitals and the slowest pages">
<p>Loading times as visitors had them, by page and by device.</p>
<a class="kn-more" href="./dashboard/performance">Find slow pages →</a>
</div>
</div>

## What stays with you

Events are in a PostgreSQL database in your own folder. Personal data is filtered out in the browser, IP addresses are not stored, and events are deleted after 90 days unless you choose otherwise. [Privacy](./concepts/privacy.md) lists exactly what is recorded, and what that means for consent.

## Where to go next

- [Track your first website](./get-started/projects.md)
- [Send errors from Node.js, PHP, Python or .NET](./sdk/servers.md)
- [Put HTTPS in front of it, and make backups](./operate/server.md)
- [Move from Usage Tracker](./operate/moving.md)
- [All pages](./README.md)
