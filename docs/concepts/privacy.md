# Privacy

Theoros records behaviour on a page and leaves out who the visitor is. Everything stays on your own server.

## What is recorded

| Recorded | Not recorded |
|---|---|
| Address of the page and the referrer, without sensitive parameters | Cookies. There are none. |
| Clicks, with the element and its text | What somebody types in a field |
| Names and types of form fields | Passwords, card numbers |
| Scroll depth, loading times, errors | The screen, or a replay of a visit |
| Browser, screen size, language, time zone | IP addresses |
| Country, when you turn that on | City or location |
| A random ID for the session and the visitor | A fingerprint of the device |

An IP address is used in memory for the country and for rate limits, and is not stored with an event.

## The filter in the browser

Before anything is sent, the script removes values that look personal: email addresses, phone numbers, card numbers, passwords, identity numbers and bank details. It knows the usual field names in English, Dutch, French, German and Spanish. A form with sensitive fields is skipped as a whole.

A filter works on patterns and misses what it does not recognise. A page address such as `/customers/jane-doe` passes, and so does anything you put in a [custom event](../dashboard/custom-events.md).

## What is stored in the browser

| Name | Where | Until |
|---|---|---|
| Session ID | `sessionStorage` | The tab closes |
| Visitor ID | `sessionStorage` | The tab closes |
| Visitor ID with `visitorTracking: true` | `localStorage` | The visitor clears it |
| The choice for consent | `localStorage` | The visitor clears it |

## Do you need consent?

That depends on your country, your website and how you set Theoros up, and only you or your legal adviser can decide it. Some facts for that decision:

- The rules for cookies in Europe also cover `sessionStorage` and `localStorage`. Some countries make an exception for statistics with little effect on privacy, others do not.
- With `visitorTracking: true`, visitors are recognised on another day. Count on needing consent.
- [Start after consent](../sdk/browser.md#ask-for-consent-first) if you are not sure.
- By default the script stays off for browsers that send Do Not Track or Global Privacy Control.
- Employees on an internal tool have rights too. Tell them what you record and why.

You run the server, so you are the controller of the data. The makers of Theoros never receive it.

## Requests from visitors

A visitor can ask what you have, or ask you to delete it. The [API](../reference/api.md#requests-from-visitors) finds and deletes all events of one session or visitor ID.

A visitor finds that ID in the storage of their browser, under `tracker_session_id` or `tracker_visitor_id`. Without it there is no way to tell which events are theirs.

## How long data stays

Events are deleted after 90 days, unless an administrator [changes that](../operate/users.md#data-retention). Backups are deleted after 30 days, so deleted events can remain in a backup for that long.

## Why there are no heatmaps or recordings

A heatmap is only right when everyone saw the same layout, and on a responsive website they do not. Doing it well needs a copy of the page as each visitor saw it, which is close to recording the visit. Page views, scroll depth and clicked elements answer most of the same questions without that.
