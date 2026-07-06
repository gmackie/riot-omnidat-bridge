# Web UI And OmniAuth SAML Plan

The current RIOT service can be configured through JSON files. The next operational step is a lightweight web UI for guild owners and OMNIDAT operators.

## Goals

- Let guild owners onboard a Discord guild without editing JSON.
- Let OMNIDAT operators approve or override X.121 assignments.
- Keep Packet Clearing as the authority for service identity and directory status.
- Authenticate users through OmniAuth SAML.
- Keep the Discord bridge read-only by default.

## Roles

- Guild owner: can register their guild, install the bot, select allowlisted channels, and run verification calls for their own guild.
- OMNIDAT operator: can approve guilds, assign or reserve X.121 addresses, suspend mirrors, and inspect sync errors.
- Viewer: can see public directory metadata but cannot configure guilds.

## OmniAuth SAML Integration

The web UI should trust OmniAuth SAML as the identity front door. The application should not implement its own password login.

Expected SAML attributes:

- stable subject ID,
- display name,
- email,
- group or role claims,
- optional Discord identity claim if OmniAuth later provides one.

Role mapping should be explicit:

- SAML group `omnidat-operators` maps to OMNIDAT operator.
- SAML group `riot-guild-owners` can create guild onboarding records.
- Per-guild ownership should still be confirmed through Discord bot install or an operator grant.

## Screens

### Guild Directory

Shows all configured guild mirrors:

- guild name,
- Discord guild ID,
- X.121 address,
- sync status,
- channel count,
- last backfill time,
- public/private state,
- verification status.

### Guild Setup

Guided setup for one guild:

1. Enter Discord guild ID and display name.
2. Generate or show the bot install link.
3. Confirm bot installation.
4. Load visible channels.
5. Select channels to mirror.
6. Preview cache policy and redaction policy.
7. Request X.121 address.
8. Run verification call.

### Channel Policy

For each channel:

- enabled or disabled,
- retention window,
- message limit,
- redaction mode,
- content availability status,
- last successful message fetch.

### Packet Verification

Runs the same session commands the terminal will use:

```text
DIRECTORY
CALL 020601
CHANNELS
READ ANNOUNCEMENTS 1
QUIT
```

The UI should show raw terminal output in a preformatted block.

### Operator Panel

Operator-only controls:

- reserve X.121 address,
- reassign X.121 address before launch,
- suspend service,
- force backfill,
- inspect Discord permission errors,
- inspect Packet Clearing call status.

## Data Model

Minimum persistent tables:

- users: SAML subject, display name, email, last login.
- guilds: Discord guild ID, display name, owner user ID, status.
- guild_channels: Discord channel ID, guild ID, name, allowlisted flag, retention policy.
- x121_assignments: Discord guild ID, X.121 address, assigned by, assigned at.
- backfill_runs: guild ID, status, started at, finished at, error summary.
- packet_verifications: guild ID, transcript, status, created by, created at.

## API Shape

Initial web API:

- `GET /guilds`
- `POST /guilds`
- `GET /guilds/:id`
- `POST /guilds/:id/channels/sync`
- `POST /guilds/:id/channels/:channelId/enable`
- `POST /guilds/:id/backfill`
- `POST /guilds/:id/x121/request`
- `POST /guilds/:id/verify`

Operator-only:

- `POST /operator/guilds/:id/x121/assign`
- `POST /operator/guilds/:id/suspend`
- `POST /operator/guilds/:id/backfill`

## Current V1 Slice

The repo now includes a lightweight server-rendered Bun UI:

- `GET /` shows the configured guild directory and registration form.
- `POST /guilds` creates or updates a guild, writes the backfill allowlist, and allocates a stable X.121 address.
- `GET /guilds/:id` shows the guild detail, X.121 assignment, channels, and verification action.
- `POST /guilds/:id/channels` adds an allowlisted channel to both the cache and allowlist files.
- `POST /guilds/:id/verify` runs a Packet Clearing transcript and displays raw terminal output in a `<pre>` block.

Run it with:

```sh
RIOT_DISCORD_CACHE=var/discord-cache.json \
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
RIOT_BACKFILL_CONFIG=var/discord-backfill.allowlist.json \
RIOT_WEB_PORT=8787 \
bun run web
```

`RIOT_DISCORD_CACHE_DB` is the preferred V1 runtime cache. JSON cache files remain supported for fixtures, export, and quick debugging.

For V1, OmniAuth/SAML is enforced by trusted reverse-proxy headers:

- `x-omniauth-subject`
- `x-omniauth-email`
- `x-omniauth-groups`

The app rejects requests that do not include a subject header.

## Build Approach

Recommended first implementation:

1. Keep the existing Bun service core.
2. Add a small web app that writes the SQLite cache, allowlist, and assignment state.
3. Put OmniAuth SAML in front of the app as a reverse-proxy/auth layer for the first version.
4. Move to a database once the flow is proven.

This keeps the V1 small while preserving the path to the real OMNIDAT web app.

## Open Decisions

- Whether the first web UI should live in this repo or inside the broader OMNIDAT web app.
- Whether OmniAuth SAML is enforced by reverse proxy headers or by an in-app SAML callback.
- Whether X.121 assignment is self-serve for trusted guild owners or operator-approved for all guilds.
- Whether public terminal access is default, or whether some guild mirrors require an OMNIDAT account session.
