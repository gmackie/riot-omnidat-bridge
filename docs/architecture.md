# Architecture

## Shape

```text
Discord guild
  -> RIOT bridge bot
  -> cache and redaction policy
  -> packet command service
  -> OMNIDAT Packet Clearing
  -> X.25, XOT, PAD, web terminal, POTS paths
```

The current implementation is the packet command service with fixture data. It proves the terminal verb contract before adding live Discord credentials or OMNIDAT network registration.

## Runtime Boundaries

Discord side:

- installable bot, not a user-token client
- allowlisted guild channels only
- no DMs
- no Discord writes
- message-content unavailable is a first-class state

OMNIDAT side:

- read-only packet services
- one X.121 address per Discord guild/server mirror
- local fixtures start at `020600` in the open service namespace
- responses are line-oriented for 80-column terminals
- session cursor is local to a call

## Data We Expect To Store

- `discord_installations`: guild id, guild name, installer, status
- `discord_channel_mirrors`: channel id, slug, label, allowlist flag, retention
- `discord_messages`: message id, channel id, author display name, timestamp, redacted body
- `discord_sync_cursors`: gateway sequence, newest id, oldest cached id
- `packet_calls`: X.121 source/destination, command counts, errors, timing

## Near-Term Build Order

1. Add a Discord bot backfill command for allowlisted channels.
2. Add Gateway live ingestion.
3. Register the app in OMNIDAT Packet Clearing as a service directory publisher.
4. Add a web/admin setup flow for guild install, channel selection, and test packet call.

## Packet Clearing Transcript

The current local service runner accepts newline-delimited commands:

- `DIRECTORY`: list all registered Discord server packet services
- `CALL <X121>`: attach to one Discord server mirror
- any read-only RIOT packet command once a call is active

```text
DIRECTORY
CALL 020601
CHANNELS
READ ANNOUNCE 1
QUIT
```

## Local Daemon

`src/network-daemon.ts` is the local long-running service wrapper. It listens on `127.0.0.1` and keeps a Packet Clearing session per TCP connection.

Default command:

```sh
RIOT_PACKET_PORT=2625 bun run serve
```

This is intentionally not the final OMNIDAT production adapter. The production adapter should attach the same `createNetworkSession()` boundary to Packet Clearing/XOT, with X.121 assignments persisted instead of fixture-backed.

## Cache And Address Persistence

The current persistent runtime uses two files:

- `RIOT_DISCORD_CACHE_DB`: bot-written SQLite cache of guilds, allowlisted channels, and redacted messages
- `RIOT_DISCORD_CACHE`: JSON fixture/export cache of guilds, allowlisted channels, and redacted messages
- `RIOT_X121_STORE`: generated map of Discord guild ids to X.121 addresses

The address store is separate from the Discord cache so a cache refresh cannot renumber packet services. The loader rejects duplicate Discord guild ids before assigning addresses.

The `bun run cache` command provides operator maintenance for the SQLite cache:

- `import-json`: migrate fixtures or exported JSON into SQLite
- `export-json`: produce a readable JSON copy of SQLite cache state
- `status`: report guild, channel, and message counts

## Discord Backfill

`src/discord-backfill.ts` is the first Discord integration boundary. It uses bot-token REST calls only:

- `GET /guilds/{guild.id}/channels`
- `GET /channels/{channel.id}/messages?limit=N`

The backfill job filters to configured channel IDs and text-like channel types, reverses Discord's newest-first message response into terminal-friendly oldest-first order, and writes `RIOT_DISCORD_CACHE_DB` when configured. JSON output through `RIOT_DISCORD_CACHE` is retained for fixtures and debugging.

Required runtime inputs:

- `DISCORD_BOT_TOKEN`: Discord bot token
- `RIOT_BACKFILL_CONFIG`: guild/channel allowlist
- `RIOT_DISCORD_CACHE_DB`: output SQLite cache consumed by Packet Clearing
- `RIOT_DISCORD_CACHE`: optional JSON output cache consumed by Packet Clearing

The backfill job is read-only. It does not send messages, react, edit, pin, or manage channels.
