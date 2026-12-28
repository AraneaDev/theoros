# Custom events

Count what matters to your application, such as a signup or an order.

```js
Theoros.track('signup', { plan: 'pro' });
```

The tab lists every event name with its count, the change from the period before, a trend, and the values of its properties. In this example you would see how many signups chose each plan.

![Custom events with their trend and the values of their properties](../images/dashboard/custom-events.png)

A custom event can also be a [goal](overview.md#below-the-figures) or a step in a [funnel](funnels.md). See [the browser script](../sdk/browser.md#your-own-events) for sending them, or [the event API](../reference/ingest-api.md) to send them from a server.

> [!WARNING]
> Do not put names, email addresses or other personal data in the properties. The filter in the browser catches the common ones, and it cannot know them all.
