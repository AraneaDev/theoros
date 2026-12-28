<!-- aranea-top:start -->
<div align="center">

<h1><picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/banner-light.svg">
  <img src="docs/images/banner.svg" alt="Theoros: See what visitors do, without following them." width="100%">
</picture></h1>

[Install](#install) · [Documentation](https://theoros.aranea.dev) · [Tool page](https://aranea.dev/tools/theoros)

[![Release](https://img.shields.io/github/v/release/AraneaDev/theoros?label=release&labelColor=191d26&color=00744a)](https://github.com/AraneaDev/theoros/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/AraneaDev/theoros/ci.yml?branch=main&label=CI&labelColor=191d26)](https://github.com/AraneaDev/theoros/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/AraneaDev/theoros?label=license&labelColor=191d26&color=5b3fe0)](LICENSE)

</div>
<!-- aranea-top:end -->

Theoros shows what visitors do on your website and which errors they run into. It runs on your own server, in one container with its own database. It sets no cookies, stores no IP addresses and makes no recordings of the screen.

![Overview of a project with visitors, bounce rate and session duration above the trend of the last days](docs/images/dashboard/overview.png)

## Install

On Linux, macOS or WSL, with [Docker](https://docs.docker.com/engine/install/):

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install.sh | sh
```

It makes a folder `theoros` where you run it and puts everything in there; `--dir` chooses another place. It also makes the secrets, starts the container and prints the address and your password. Run the same line in the same place to update. You can [read the script first](docs/get-started/install.md#read-the-script-first) or pass [options](docs/get-started/install.md#options), such as the public address.

## Track a website

Create a project in the dashboard and put its key in your pages:

```html
<script src="https://stats.example.com/t.js" data-key="YOUR_PROJECT_KEY"></script>
```

Page views, clicks, scroll depth, forms, errors and loading times are recorded from then on, also in single-page apps. Count your own events with one line:

```js
Theoros.track('signup', { plan: 'pro' });
```

To send errors from Node.js, PHP, Python or .NET as well, run this in the folder of that project:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh
```

## What you can see

- **Visitors**: pages, sessions, devices, countries, referrers and campaigns
- **Behaviour**: scroll depth, clicks that lead nowhere, abandoned forms, funnels and the paths between pages
- **Errors**: from browsers and servers in one list, with the visit they happened in
- **Speed**: loading times as visitors had them
- **Alerts**: error spikes, silence and reached goals, sent to Slack, Discord, Teams, Google Chat or your own webhook

Whether you need consent from visitors depends on your country and settings. [Privacy](docs/concepts/privacy.md) lists what is recorded.

[HTTPS and backups](docs/operate/server.md) · [Browser script](docs/sdk/browser.md) · [Server SDKs](docs/sdk/servers.md) · [Move from Usage Tracker](docs/operate/moving.md) · [All pages](docs/README.md)

<!-- aranea-end:start -->

---

[Documentation](https://theoros.aranea.dev) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [License](LICENSE)

See the other [Aranea tools](https://aranea.dev/tools).

<!-- aranea-end:end -->
