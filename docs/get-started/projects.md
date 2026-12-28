# Track your first website

A project is one website or application. It has its own key, settings and members.

## Create a project

1. Choose **New Project** and give it a name.
2. Copy the script tag and put it in the `<head>` of every page:

   ```html
   <script src="https://stats.example.com/t.js" data-key="YOUR_PROJECT_KEY"></script>
   ```

3. Open your website. The setup wizard waits for the first event and says when it arrives.

Page views, clicks, scroll depth, forms, errors and loading times are collected from then on. To count your own events or ask for consent first, see [the browser script](../sdk/browser.md). To collect errors from a server, see [server SDKs](../sdk/servers.md).

> [!NOTE]
> Browsers send events to an `https://` address or to `localhost` only. On any other plain `http://` address the script stays silent.

## Share a project

**Share** gives another user access to one project.

| Role | See statistics | Export, delete events, edit goals | Settings, key, members |
|---|---|---|---|
| Viewer | Yes | No | No |
| Editor | Yes | Yes | No |
| Owner | Yes | Yes | Yes |

Administrators have the rights of an owner in every project.

![The share window with the members of a project and their roles](../images/dashboard/share-modal.png)

## Is it still sending?

The dot next to a project tells when the last event came in.

| Dot | Meaning |
|---|---|
| Green | Events arrived recently |
| Yellow | No events for longer than the silence threshold |
| Grey | No events for more than a day |

The threshold is 6 hours unless you change it in the [project settings](../operate/project-settings.md).
