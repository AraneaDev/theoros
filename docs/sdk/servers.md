# Server SDKs

Send errors from a backend to the same project as the website, so that both sides of a problem are in one list.

Run this in the folder of your project:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh
```

It sees which language the project uses, and adds the package with the tool you already use for that. If the folder has files for more than one language, name it: `| sh -s -- php`.

| SDK | Needs | Also catches errors in |
|---|---|---|
| [Node.js](node.md) | Node.js 18 | Express, Fastify |
| [PHP](php.md) | PHP 8.1 with curl | Every uncaught exception and fatal error |
| [Python](python.md) | Python 3.8 | WSGI and ASGI: Flask, Django, FastAPI, Starlette |
| [.NET](dotnet.md) | .NET Standard 2.0 | ASP.NET Core 8 and newer |

## Where the packages come from

They are files of the [releases on GitHub](https://github.com/AraneaDev/theoros/releases), with their checksums in `SHA256SUMS`. They are not on npm, Packagist, PyPI or NuGet. A package with a similar name there is something else.

The installer writes the address of one version in your project, so everyone who installs it gets the same file. To update, run the line again.

## What they have in common

- `endpoint` is the address of your Theoros server.
- Events are sent in batches: after 50 events or 30 seconds.
- When the server is busy, a batch is tried again after 1, 2 and 4 seconds. After that it is dropped, so your application never waits for Theoros.
- The same message is sent at most once in 5 seconds.
- `environment` and `release` are optional labels, such as `production` and `2.1.0`.
- What is left is sent when the application stops. After a crash of the machine it is lost.

> [!WARNING]
> Messages and stack traces are sent as they are. Keep passwords and personal data out of them.

## Another language

Send JSON to [the event API](../reference/ingest-api.md).
