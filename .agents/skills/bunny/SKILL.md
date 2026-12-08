---
name: bunny
description: Use when building or managing CDN infrastructure, video streaming
  platforms, serverless applications, databases, storage systems, or security
  solutions. Reach for this skill when agents need to configure content
  delivery, deploy containers, manage APIs, handle video encoding, or implement
  edge computing.
metadata:
  mintlify-proj: bunny
  version: "1.0"
---

# Bunny.net Skill

## Product summary

Bunny.net is a global platform for content delivery, video streaming, serverless computing, and infrastructure. It provides a unified API and CLI for managing CDN pull zones, video libraries, storage zones, edge scripts, Magic Containers (Docker), databases, and security (Shield). The primary API endpoint is `https://api.bunny.net` with product-specific endpoints for Stream (`https://video.bunnycdn.com`), Storage (`https://{region}.storage.bunnycdn.com`), and others. Authenticate all requests with the `AccessKey` header containing your account API key (found in Account > API in the dashboard). Use the CLI (`bunny` command) for local development and CI/CD workflows, or the REST API for programmatic access.

## When to use

Use this skill when:
- Setting up or managing CDN pull zones to accelerate content delivery globally
- Uploading, encoding, and streaming videos through Bunny Stream
- Storing and serving files via Bunny Storage with S3-compatible or HTTP APIs
- Deploying Docker containers to 40+ regions with Magic Containers
- Writing serverless code that runs at the edge with Edge Scripting (standalone or middleware)
- Creating or querying SQLite databases over HTTP with Bunny Database
- Implementing security features like WAF, rate limiting, or DDoS protection with Shield
- Managing DNS zones and records with Bunny DNS
- Automating infrastructure tasks via API or CLI in CI/CD pipelines
- Migrating from competitors (Mux, Cloudflare Stream, Vimeo, Wistia, S3)

## Quick reference

### Authentication

| Credential | Use Case | Location |
| --- | --- | --- |
| Account API Key | Manage pull zones, storage zones, DNS, Stream libraries, databases | Account > API in dashboard |
| Stream Library API Key | Upload/manage videos in a specific library | Stream library settings |
| Storage Zone Password | Upload/download files via HTTP or S3 API | Storage zone > Access tab |
| Database Auth Token | Query a specific database | Generated per database |

### Core API endpoints

| Product | Base URL | Purpose |
| --- | --- | --- |
| Core Platform | `https://api.bunny.net` | Pull zones, DNS, storage zones, billing, statistics |
| Stream | `https://video.bunnycdn.com` | Video libraries, collections, videos, encoding |
| Storage | `https://{region}.storage.bunnycdn.com` | File upload/download, listing |
| Shield | `https://api.bunny.net` | WAF, rate limiting, DDoS, access lists |
| Scripting | `https://api.bunny.net` | Edge scripts, deployments, variables, secrets |
| Magic Containers | `https://api.bunny.net/mc` | Applications, deployments, regions, volumes |
| Database | `https://api.bunny.net/database` | Database CRUD, tokens, configuration |

### CLI commands

| Command | Purpose |
| --- | --- |
| `bunny login` | Authenticate with browser or API key |
| `bunny stream libraries create` | Create a video library |
| `bunny stream videos upload` | Upload a video file |
| `bunny storage zones create` | Create a storage zone |
| `bunny storage files upload` | Upload a file to storage |
| `bunny scripts deploy` | Deploy an edge script |
| `bunny db create` | Create a database |
| `bunny dns records add` | Add a DNS record |
| `bunny api` | Make raw authenticated API requests |

### Common file paths and config

- CLI config: `~/.bunny/config.json` (profiles, credentials)
- Environment variables: `BUNNYNET_API_KEY`, `BUNNYNET_PROFILE`
- `.env` files: Store library IDs, API keys, storage zone names for CLI commands

## Decision guidance

### When to use CDN vs. Storage vs. Magic Containers

| Use Case | Choose | Why |
| --- | --- | --- |
| Serve static files (images, CSS, JS) | CDN (Pull Zone) | Global caching, fast edge delivery, minimal origin load |
| Store files for programmatic access | Storage Zone | S3-compatible API, FTP, HTTP upload, replication |
| Host a web app or API | Magic Containers | Docker support, autoscaling, multi-region, persistent volumes |
| Deliver video content | Stream + CDN | Automatic encoding, adaptive bitrate, player integration |

### When to use Edge Scripting vs. Magic Containers

| Scenario | Choose | Why |
| --- | --- | --- |
| Lightweight request transformation | Edge Scripting (Middleware) | Runs at edge, modifies headers/body, no origin needed |
| REST API or microservice | Edge Scripting (Standalone) | Serverless, no infrastructure, responds directly |
| Complex app with state | Magic Containers | Full Docker support, persistent volumes, more resources |
| Long-running processes | Magic Containers | Better for background jobs, scheduled tasks |

### When to use Stream vs. raw video files

| Scenario | Choose | Why |
| --- | --- | --- |
| User-uploaded videos | Stream | Automatic encoding, adaptive bitrate, DRM options, analytics |
| Pre-encoded video files | CDN Pull Zone | Simpler, lower cost if encoding already done |
| Live streaming | Stream | Built-in player, encoding pipeline, delivery |

## Workflow

### 1. Set up authentication
- Log in to the dashboard and copy your Account API Key from Account > API
- Store it in `BUNNYNET_API_KEY` environment variable or pass it in the `AccessKey` header
- For CLI: run `bunny login` (browser) or `bunny config init --api-key YOUR_KEY`

### 2. Create a pull zone (CDN)
- In the dashboard, click Add Pull Zone or use the API: `POST /pullzone`
- Enter a name (becomes `{name}.b-cdn.net`)
- Choose origin: URL (your server) or Storage Zone
- Select pricing tier (Standard for small files, High Volume for large files/video)
- Select geographic regions to serve from
- Verify with `curl -I https://{name}.b-cdn.net/path/to/file`

### 3. Upload and serve content
- **Files**: Create a Storage Zone, upload via HTTP/FTP/S3, connect to a Pull Zone
- **Videos**: Create a Stream library, upload video, wait for encoding, embed player
- **Code**: Deploy an Edge Script (standalone or middleware) or Magic Container

### 4. Configure caching and security
- Set cache times via Edge Rules (by file extension, path, or condition)
- Enable token authentication for signed URLs
- Add hotlink protection to prevent unauthorized embedding
- Set up Shield (WAF, rate limiting) if needed

### 5. Monitor and optimize
- Check logs via API or dashboard (Monitoring > Logs)
- Review statistics (bandwidth, requests, cache hit rate)
- Use Edge Rules to optimize cache behavior
- Enable Origin Shield if origin is slow

### 6. Deploy to production
- Test in staging first (use a test pull zone or storage zone)
- Update DNS records to point to your CDN hostname
- Monitor for errors and adjust cache/security rules as needed

## Common gotchas

- **API key in client code**: Never expose your account API key in frontend code. Use product-specific credentials (Stream library key, Storage zone password) or generate temporary tokens instead.
- **Hostname limits**: Pull zones are limited to 10 custom hostnames each. Delete unused hostnames before adding new ones.
- **Storage zone replication is permanent**: Once you enable replication to a region, you cannot remove it. Plan regions carefully.
- **Stream encoding delays**: Free encoding is shared and may be delayed during peak periods. Use Premium Encoding for time-sensitive workflows.
- **Edge Rules execution order**: Cache Layer rules run on every request; Proxy Layer rules only on cache misses. Order matters—rules execute top to bottom.
- **Magic Containers architecture**: Only supports `linux/amd64` images. Build with `--platform linux/amd64` if cross-compiling.
- **Database connections**: Each database auth token is scoped to one database. Generate separate tokens for different databases.
- **Rate limit 429 errors**: If you hit 429, implement exponential backoff and respect the `Retry-After` header.
- **Missing AccessKey header**: All API requests require the `AccessKey` header. Requests without it return 401.
- **Stale cache**: Use Edge Rules to set cache times or purge specific URLs via the API (`POST /pullzone/{id}/purge`).
- **Shield challenges**: WAF, rate limiting, DDoS, and bot detection can all issue challenges. Check Shield event logs to identify which feature is blocking traffic.

## Verification checklist

Before submitting work:

- [ ] API key is stored securely (environment variable, not in code)
- [ ] All API requests include the `AccessKey` header with the correct credential
- [ ] Pull zone origin is reachable and returns 200 OK
- [ ] Cache headers are set correctly (Cache-Control, Vary, etc.)
- [ ] Edge Rules are ordered correctly (Cache Layer before Proxy Layer)
- [ ] Storage zone replication regions are finalized (cannot be changed later)
- [ ] Stream videos are encoded (status = 4) before embedding
- [ ] Magic Container image is built for `linux/amd64` architecture
- [ ] Environment variables and secrets are not hardcoded
- [ ] DNS records point to the correct CDN hostname or endpoint
- [ ] Shield rules (WAF, rate limiting) are tested and not blocking legitimate traffic
- [ ] Logs are enabled and accessible for debugging
- [ ] Staging environment is tested before production deployment

## Resources

- **Comprehensive page listing**: https://bunny.net/docs/llms.txt
- **API Reference**: https://bunny.net/docs/api-reference
- **CDN Quickstart**: https://bunny.net/docs/cdn/quickstart
- **Stream Quickstart**: https://bunny.net/docs/stream/quickstart
- **CLI Quickstart**: https://bunny.net/docs/cli/quickstart

---

> For additional documentation and navigation, see: https://bunny.net/docs/llms.txt