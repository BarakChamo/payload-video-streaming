This directory defines the high-level concepts, business logic, and architecture of this project using markdown. It is managed by [lat.md](https://www.npmjs.com/package/lat.md) — a tool that anchors source code to these definitions. Install the `lat` command with `npm i -g lat.md` and run `lat --help`.

Statements are verified against code, docs or tests unless marked *Inferred:*, which flags intent read from structure rather than stated anywhere.

- [[overview]] — purpose, package entry points, dependency policy, Payload 3/4 compatibility
- [[architecture]] — plugin wiring, video service, provider registry, collection, endpoints, admin and frontend layers
- [[providers]] — the `VideoProvider` contract, capabilities and their validation, Cloudflare/Mux/Bunny specifics
- [[lifecycle]] — status model, uploads and replacement, status sync and webhooks, settings push, hooks, deletion and orphans
- [[playback]] — playback URLs, signed playback and token lifetime, plugin-signed URLs, storyboards, who can watch
- [[access]] — plugin access functions, member uploads, status endpoint access
- [[operations]] — viewing stats, CLI, jobs, environment configuration, migration from payload-cf-stream
- [[testing]] — provider fakes, test suites, key test intent, adding a provider
- [[tests]] — key test specs; each is tied to its test by a `// @lat:` comment, enforced by `lat check`
