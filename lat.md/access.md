# Access Control

Access is layered: Payload collection access first, then plugin-level checks for specific operations, then signatures for endpoints providers or players call.

## Plugin Access Functions

`access.upload`, `access.playback`, `access.manage` and `access.stats` are optional extra checks on top of collection access. Unset means allowed.

They run through `checkExtraAccess` in [[src/service/serviceStats.ts#ServiceStats]]; any truthy return allows. Endpoints apply them after collection access in [[src/endpoints/shared.ts#authorize]]. `access.playback` also decides who receives URLs on reads ([[playback#Playback URLs]]).

Unreadable documents answer 404 rather than 403 on every endpoint, so callers can't probe for existence.

## Member Uploads

Opt-in support for site users uploading their own videos: ownership, moderation, upload rules and a drop-in `VideoUploader` form.

- `ownership` adds an owner field (default `owner`, relating to the admin user collection); `canAssign` controls who may set it. `moderation` adds a review field; unapproved videos are excluded from embedded reads.
- Options are resolved by [[src/options/members.ts#resolveMembers]].
- Access helpers in [[src/access.ts]] (`ownerOr`, `approvedOrOwner`, `isVideoOwner`, `anyOf`) are **not applied by default**; users compose them into `collection.access`. They return Payload `where` constraints, combined with `or`.
- Owner-scoped access is honoured by every endpoint: others' videos answer 404, others' replacements are refused, and `POST /sync-pending` only touches documents the caller may update.

Covered by [[test/int/member-uploads.test.ts]], [[test/int/member-uploads-rules.test.ts]], [[test/int/member-uploads-hooks.test.ts]] and [[test/int/access-where.test.ts]].

## Status Endpoints

`GET /webhooks/status` and `GET /signing/status` require unrestricted `update` access (not a where-constrained one) and are never cached.

Implemented by `statusEndpoint` in [[src/endpoints/system.ts]]. The rule means owner-scoped members can't see account-wide setup.
