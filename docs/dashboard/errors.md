# Errors

Errors from the browser and from your servers in one list, with the visit they happened in.

![Errors tab with the number of errors and their trend, split into client and server](../images/dashboard/errors.png)

Uncaught errors in the browser are recorded by [the script](../sdk/browser.md). For a server, add one of the [server SDKs](../sdk/servers.md).

## Find an error

**Source** at the end of the filter bar switches between client and server errors. In the list you can search in the message, or filter by page, session, severity, runtime, error class or HTTP status. A filter appears when there is something to filter.

**Errors by page** also shows how many sessions and visitors were affected, and the errors for each page view. **Errors by endpoint** does the same for server routes.

![Server errors with their endpoint and runtime](../images/dashboard/errors-server.png)

## How errors are grouped

Errors with the same class, file, line and source are one group. The browser script sends the same message at most once in 5 seconds.

If one problem ends up in many groups, for example because file names contain a hash, add a [fingerprint rule](../reference/api.md#fingerprint-rules).

## One error in detail

Open an error for its trend, the sessions it happened in, similar errors and the stack trace. For minified code, upload [source maps](../reference/api.md#source-maps) to see the original file and line.

![Details of an error with its stack trace](../images/dashboard/errors-detail.png)

## Bug reports

**Save Bug Report** writes the message, stack trace, environment and number of occurrences to a report in Markdown. Reports are listed at the bottom of the tab, with a status: open, in progress, resolved or won't fix. Download one to paste it in your issue tracker.

![A saved bug report with its sessions and status](../images/dashboard/bug-report-expanded.png)

## What is removed before sending

The browser script replaces email addresses, file paths, IP addresses and anything that looks like a key or password in messages and stack traces. The server SDKs send a message as it is, so keep personal data out of your exceptions.
