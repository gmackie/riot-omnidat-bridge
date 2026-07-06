# Guild Owner Onboarding

RIOT lets a Discord guild publish selected read-only channels onto the OMNIDAT X.25 network. Each onboarded Discord guild receives its own X.121 address. Packet terminals can call that address, list approved channels, and read cached channel messages.

This service is read-only. It does not let X.25 callers send Discord messages, react, pin, edit, delete, or access DMs.

## What You Need

- A Discord guild where you can approve a bot installation.
- Channel IDs for the channels you want mirrored.
- A clear decision about which channels are safe to show on shared packet terminals.
- An OMNIDAT operator or web UI session authorized through OmniAuth SAML.

The bot must be able to view every mirrored channel. For useful message bodies, the bot also needs Discord message content access. If Discord returns empty message bodies, RIOT marks those records as content unavailable.

## What OMNIDAT Provides

- A read-only Discord bridge bot.
- A stable X.121 address for your guild.
- A Packet Clearing directory entry.
- A cached, redacted, terminal-friendly channel view.
- A verification call you can run from a terminal before announcing the address.

## Onboarding Flow

1. Sign in to the RIOT guild-owner portal with OmniAuth SAML.
2. Register your Discord guild name and Discord guild ID.
3. Install the RIOT bridge bot into that guild.
4. Select channels to mirror.
5. Confirm the retention and redaction policy.
6. Request or accept the assigned X.121 address.
7. Run a test Packet Clearing call.
8. Publish the X.121 address to your guild, camp, or event directory.

## Web UI Flow

Operators can run the lightweight portal with:

```sh
RIOT_DISCORD_CACHE=var/discord-cache.json \
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
RIOT_BACKFILL_CONFIG=var/discord-backfill.allowlist.json \
bun run web
```

The UI is intentionally small for the first deploy. It writes the same cache, allowlist, and X.121 assignment state used by the packet daemon. SQLite is the recommended cache backend via `RIOT_DISCORD_CACHE_DB`; JSON remains useful for fixtures and manual inspection. A trusted OmniAuth/SAML proxy must provide `x-omniauth-subject`; otherwise the app returns `401 OmniAuth SAML identity required`.

Guild owners use the UI to:

- create a guild record,
- add channel IDs to the allowlist,
- see the assigned X.121 address,
- run a verification call through Packet Clearing.

## Discord Bot Setup

The RIOT bridge bot should be installed by a guild owner or administrator. It should request the smallest useful permission set:

- View Channels for each mirrored channel.
- Read Message History for each mirrored channel.
- Message Content access where Discord policy allows it.

Do not grant send, manage, pin, reaction, or moderation permissions for the read-only bridge.

## Channel Allowlist

Only explicitly allowlisted channels are mirrored. Private channels, moderation channels, DMs, and staff-only channels should stay out of the allowlist unless the guild owner intentionally wants them visible on OMNIDAT terminals.

Current allowlist file shape:

```json
{
  "messageLimit": 50,
  "guilds": [
    {
      "id": "DISCORD_GUILD_ID",
      "name": "Night Market",
      "channels": [
        { "id": "DISCORD_CHANNEL_ID" }
      ]
    }
  ]
}
```

For local operations:

```sh
cp examples/discord-backfill.allowlist.sample.json var/discord-backfill.allowlist.json
```

Edit `var/discord-backfill.allowlist.json` with real guild and channel IDs.

## Cache Backfill

Run the read-only backfill job:

```sh
DISCORD_BOT_TOKEN=... \
RIOT_BACKFILL_CONFIG=var/discord-backfill.allowlist.json \
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
bun run backfill
```

The output cache is then consumed by Packet Clearing:

```sh
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
bun run network
```

For a long-running local TCP listener:

```sh
RIOT_DISCORD_CACHE_DB=var/discord-cache.sqlite \
RIOT_X121_STORE=var/x121-addresses.json \
RIOT_PACKET_PORT=2625 \
bun run serve
```

## X.121 Assignment

RIOT stores X.121 assignments separately from the Discord cache. That means your guild keeps the same X.121 address when:

- channels are added or removed,
- channel names change,
- the cache refreshes,
- the guild appears in a different order in the cache file.

Example generated store:

```json
{
  "nextServiceNumber": 602,
  "assignments": [
    { "discordGuildId": "omnidat-field-office", "x121Address": "020600" },
    { "discordGuildId": "night-market", "x121Address": "020601" }
  ]
}
```

Operators can reserve or edit assignments in the store for local testing. In production, the web UI should write the assignment through Packet Clearing rather than editing JSON by hand.

## Verification Call

From Packet Clearing transcript mode:

```text
DIRECTORY
CALL 020601
CHANNELS
READ ANNOUNCEMENTS 1
QUIT
```

Expected response shape:

```text
OMNIDAT PACKET CLEARING READY
020601  RIOT DISCORD READONLY BRIDGE  Night Market  discord:night-market
OMNIDAT PACKET CLEARING CONNECTED 020601
[20:00] vendor desk: booth packets accepted
CLR RIOT DISCORD READONLY BRIDGE
```

If `READ` returns `ERR MESSAGE CONTENT NOT AVAILABLE`, the bot can see message metadata but not message bodies. Check Discord message content access and channel permissions.

## Cache Operations

Operators can import a fixture or legacy JSON cache into SQLite:

```sh
bun run cache -- import-json \
  --json examples/discord-cache.sample.json \
  --db var/discord-cache.sqlite
```

Check the current cache size:

```sh
bun run cache -- status --db var/discord-cache.sqlite
```

Export a copy for review:

```sh
bun run cache -- export-json \
  --db var/discord-cache.sqlite \
  --json var/discord-cache.export.json
```

## Guild Owner Checklist

- Confirm the guild owner approves a read-only public or semi-public mirror.
- Confirm every mirrored channel is safe for terminal readers.
- Install the RIOT bridge bot.
- Set bot permissions per channel, not globally, when possible.
- Configure the channel allowlist.
- Run a backfill.
- Confirm the X.121 assignment.
- Run a verification call.
- Publish the X.121 address only after verification.

## Operational Notes

- RIOT is not a Discord archive export tool. It is an operational bridge for terminal access.
- Message content is cached. Do not mirror channels with sensitive content.
- Channel deletion or permission loss should remove new data at the next backfill, but previously cached data must be governed by the configured retention policy.
- Future live ingestion should use the same allowlist and redaction policy as backfill.
