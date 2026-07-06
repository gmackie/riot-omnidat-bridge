# Riot OMNIDAT Bridge

Read-only Discord server views for the OMNIDAT X.25 network.

This repo is the bot-backed OMNIDAT version of the RIOT idea. It exposes approved Discord guild channels through a packet-terminal command surface instead of using personal Discord tokens on shared terminals.

The intended deployment context is a camp-scale packet network for TORC Camp 2028, ToorCamp-adjacent installations, and potentially CCCamp 2027. The goal is to let Discord guilds publish selected read-only channels as callable X.121 services on an old-digital OMNIDAT network.

## Status

This is an early operational slice. It currently includes:

- a read-only packet command service,
- one X.121 address per Discord guild mirror,
- SQLite-backed Discord cache storage,
- JSON import/export tooling for cache inspection,
- a local Packet Clearing TCP daemon,
- a lightweight OmniAuth/SAML-header web UI for guild onboarding,
- tests covering the packet service, backfill, cache, daemon, web UI, and network routing.

It is not yet a production Discord bot or a production OMNIDAT Packet Clearing adapter.

## First Slice

- static fixture-backed packet service
- terminal verbs for `HELP`, `CHANNELS`, `READ`, `MORE`, `BEFORE`, `INFO`, and `QUIT`
- read-only behavior by construction

The live Discord bot, OMNIDAT Packet Clearing registration, XOT terminal adapter, and event operator workflow come next.

## Commands

```sh
bun install
bun test
bun run typecheck
bun run backfill
bun run cache
bun run start
bun run network
bun run serve
bun run web
```

## Example

```text
OMNIDAT PACKET CLEARING CONNECTED 020666
TYPE HELP FOR RIOT DISCORD READONLY BRIDGE
> CHANNELS
GENERAL       # general
MARKET        # night-market
OPS           # field-ops
> READ MARKET 2
[23:04] ava: line is moving again, booth 12 has noodles
[23:05] miliways: dinner queue now 18 orders
> MORE
[23:07] sam: terminal at south gate is back online
[23:09] boz: looking for a null modem cable
> QUIT
CLR RIOT DISCORD READONLY BRIDGE
```

## Packet Clearing Mode

Each Discord server gets its own X.121 address. The current local registry fixture assigns:

- `020600` to `discord:omnidat-field-office`
- `020601` to `discord:night-market`

Run a Packet Clearing transcript:

```sh
printf 'DIRECTORY\nCALL 020601\nREAD ANNOUNCE 1\nQUIT\n' | bun run network
```

Expected shape:

```text
OMNIDAT PACKET CLEARING READY
020600  RIOT DISCORD READONLY BRIDGE  OMNIDAT Field Office  discord:omnidat-field-office
020601  RIOT DISCORD READONLY BRIDGE  Night Market  discord:night-market
OMNIDAT PACKET CLEARING CONNECTED 020601
[20:00] vendor desk: booth packets accepted
CLR RIOT DISCORD READONLY BRIDGE
```

## Local TCP Service

Run a local Packet Clearing listener:

```sh
RIOT_PACKET_PORT=2625 bun run serve
```

Connect with any TCP client and send line-oriented commands:

```text
DIRECTORY
CALL 020601
CHANNELS
READ ANNOUNCE 1
QUIT
```

The daemon is a local development stand-in for the OMNIDAT XOT/PAD attachment point. It preserves call state per TCP connection.

## Persistent Cache Mode

The service can boot from a SQLite Discord cache and a generated X.121 assignment store:

```sh
mkdir -p var
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
bun run network <<'EOF'
DIRECTORY
CALL 020600
CHANNELS
QUIT
EOF
```

JSON cache files are still supported for fixtures, export, and quick inspection:

```sh
mkdir -p var
RIOT_DISCORD_CACHE=examples/discord-cache.sample.json \
RIOT_X121_STORE=var/x121-addresses.json \
bun run network <<'EOF'
DIRECTORY
CALL 020601
READ ANNOUNCEMENTS 1
QUIT
EOF
```

Use the same variables for the TCP daemon:

```sh
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
RIOT_PACKET_PORT=2625 \
bun run serve
```

`RIOT_X121_STORE` is runtime state. Once a Discord guild receives an address, later cache refreshes keep that address even if guild order changes.

The cache schema stores the same logical shape in SQLite tables:

- `discord_guilds`: Discord guild id and display name
- `discord_channels`: allowlisted channel id, guild id, display name, and order
- `discord_messages`: cached, redacted, terminal-ready message records and order

The JSON fixture/export format is intentionally close to what a Discord bot backfill job can write:

- `guilds[].id`: Discord guild id
- `guilds[].name`: display name for the Packet Clearing directory
- `guilds[].channels[].name`: channel name, converted to an uppercase packet slug
- `guilds[].channels[].messages[]`: cached, redacted, read-only message records

## Cache Operations

Import an existing JSON cache into SQLite:

```sh
bun run cache -- import-json \
  --json examples/discord-cache.sample.json \
  --db var/discord-cache.sqlite
```

Inspect cache counts:

```sh
bun run cache -- status --db var/discord-cache.sqlite
```

Export SQLite back to JSON for review or fixtures:

```sh
bun run cache -- export-json \
  --db var/discord-cache.sqlite \
  --json var/discord-cache.export.json
```

## Discord Bot Backfill

Create an allowlist file from the sample:

```sh
cp examples/discord-backfill.allowlist.sample.json var/discord-backfill.allowlist.json
```

Fill in real Discord guild and channel IDs, then run:

```sh
DISCORD_BOT_TOKEN=... \
RIOT_BACKFILL_CONFIG=var/discord-backfill.allowlist.json \
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
bun run backfill
```

Then run Packet Clearing from that cache:

```sh
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
bun run network
```

The bot must be installed in the guild and must be able to see allowlisted channels. Discord's REST endpoint for channel messages requires `VIEW_CHANNEL`; missing `READ_MESSAGE_HISTORY` returns no messages. If the bot lacks `MESSAGE_CONTENT`, message body fields can be empty, and RIOT marks those messages as content-unavailable for terminal reads.

## Guild Owner Onboarding

Guild-owner setup is documented in [docs/guild-owner-onboarding.md](docs/guild-owner-onboarding.md).

That runbook covers:

- installing the read-only Discord bridge bot,
- choosing safe mirrored channels,
- running backfill,
- preserving a stable X.121 address,
- verifying the Packet Clearing call before publishing the service.

The proposed lightweight web UI and OmniAuth SAML integration are documented in [docs/web-ui-omniauth-saml-plan.md](docs/web-ui-omniauth-saml-plan.md).

## Lightweight Web UI

Run the guild-owner UI against local runtime files:

```sh
RIOT_DISCORD_CACHE=var/discord-cache.json \
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
RIOT_BACKFILL_CONFIG=var/discord-backfill.allowlist.json \
RIOT_WEB_PORT=8787 \
bun run web
```

The app expects a trusted OmniAuth/SAML front door to set identity headers:

- `x-omniauth-subject`
- `x-omniauth-email`
- `x-omniauth-groups`

For local smoke testing without a proxy:

```sh
curl -H 'x-omniauth-subject: local-owner' \
  -H 'x-omniauth-email: owner@example.test' \
  -H 'x-omniauth-groups: riot-guild-owners' \
  http://127.0.0.1:8787/
```

From the UI, a guild owner can register a Discord guild, add allowlisted channels, receive a stable X.121 address, and run a packet verification call that shows raw terminal output in a `<pre>` block. When `RIOT_DISCORD_CACHE_DB` is set, the UI writes guilds and channels into SQLite; the JSON cache path remains available for fixture mode.

## Discord Integration Direction

Use a Discord bot as the runtime reader:

- guild admin installs the bot with Discord's bot authorization flow
- bot permissions must include `VIEW_CHANNEL` for mirrored channels
- bot needs `READ_MESSAGE_HISTORY` for history backfill
- live ingestion uses Discord Gateway intents, including `GUILD_MESSAGES`
- useful message bodies require Discord's `MESSAGE_CONTENT` privileged intent

Do not use personal Discord user tokens or self-bot behavior for OMNIDAT shared terminals. OAuth belongs in the admin setup flow, not in packet-session runtime.

## OMNIDAT Direction

Packet Clearing owns:

- X.121 address allocation
- directory registration
- call accounting
- terminal session lifecycle
- access policy for public versus account-gated mirrors

This app owns:

- Discord bot ingestion
- channel allowlist and retention policy
- read-only packet command handling
- formatting for low-bandwidth terminals
