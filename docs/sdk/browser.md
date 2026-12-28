# Browser script

`t.js` records what happens on a page. It has no dependencies and sets no cookies.

```html
<script src="https://stats.example.com/t.js" data-key="YOUR_PROJECT_KEY"></script>
```

## What it records

- Page views, including route changes in single-page apps
- Clicks, and clicks on links to other websites
- Scroll depth at 25, 50, 75, 90 and 100 percent
- Forms: started, changed and sent, without what was typed
- Uncaught errors and rejected promises
- Load time and [Web Vitals](../dashboard/performance.md)
- Once for each session: referrer, UTM parameters, language, screen size and time zone

## Your own events

```js
Theoros.track('signup', { plan: 'pro' });
```

`track` works as soon as the script has loaded. Report an error that you caught yourself in the same way:

```js
try {
  await pay(order);
} catch (error) {
  Theoros.track('error', {
    message: error.message,
    stack: error.stack,
    error_class: error.name,
    source: 'client',
    severity: 'error',
  });
}
```

## Options

Leave out `data-key` and call `init` to change how the script works:

```html
<script src="https://stats.example.com/t.js"></script>
<script>
  const tracker = Theoros.init({ apiKey: 'YOUR_PROJECT_KEY', formTracking: false });
</script>
```

| Option | Default | What it does |
|---|---|---|
| `apiKey` | | The project key. Required. |
| `endpoint` | the server `t.js` came from | Where events are sent |
| `flushInterval` | `30000` | Milliseconds between two batches |
| `batchSize` | `50` | Events that trigger a batch earlier |
| `scrollTracking` | `true` | Scroll depth |
| `errorTracking` | `true` | Errors |
| `performanceTracking` | `true` | Web Vitals |
| `formTracking` | `true` | Forms |
| `outboundTracking` | `true` | Links to other websites |
| `piiFilter` | `true` | Removes personal data before sending |
| `respectDnt` | `true` | Stays off when the browser sends Do Not Track or Global Privacy Control |
| `visitorTracking` | `false` | Recognises visitors on another day |
| `enabled` | `true` | `false` waits until you call `tracker.enable()` |
| `persistConsent` | `true` | Remembers that choice |
| `consentStorageKey` | `tracker_consent` | Name of that choice in `localStorage` |
| `requireHttps` | `true` | Refuses a plain `http://` address, except `localhost` |
| `debug` | `false` | Writes what happens to the console |

## Ask for consent first

```html
<script src="https://stats.example.com/t.js"></script>
<script>
  const tracker = Theoros.init({ apiKey: 'YOUR_PROJECT_KEY', enabled: false });
  document.querySelector('#accept').addEventListener('click', () => tracker.enable());
</script>
```

Nothing is recorded until `enable()` runs. The choice is remembered, so later pages start by themselves.

## Recognise returning visitors

By default a random visitor ID lives in `sessionStorage` and is gone when the tab closes. With `visitorTracking: true` it stays in `localStorage`, and [cohorts](../dashboard/cohorts.md) and returning visitors become meaningful. Combine it with `enabled: false`, because storing an ID needs consent in most of Europe. [Privacy](../concepts/privacy.md) has more about this.

## Content Security Policy

If your website has one, allow your Theoros address in `script-src` and `connect-src`.

The dashboard can add an `integrity` attribute to the script tag, so that the browser refuses a changed file. The value is also at `/api/v1/sdk/sri`. It changes with a new version of Theoros. **The browser then refuses the script until you update the tag**, so use it only when you control both.

## In a bundle

For a project with a build step, add the package instead of the script tag:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh -s -- browser
```

```js
import { init } from '@araneadev/theoros';

const tracker = init({ apiKey: 'YOUR_PROJECT_KEY', endpoint: 'https://stats.example.com/ingest' });
```
