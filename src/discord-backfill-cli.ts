import {
  backfillDiscordCache,
  type DiscordFetch,
  loadBackfillConfigFile,
  writeDiscordCacheFile,
} from "./discord-backfill"
import { writeDiscordCacheSqlite } from "./sqlite-discord-cache"

export interface DiscordBackfillCliOptions {
  token: string
  configPath: string
  cachePath?: string
  cacheDbPath?: string
  fetcher?: DiscordFetch
}

export async function runDiscordBackfillCli(options: DiscordBackfillCliOptions): Promise<string[]> {
  if (!options.token.trim()) {
    throw new Error("DISCORD_BOT_TOKEN is required")
  }

  const config = await loadBackfillConfigFile(options.configPath)
  const backfillOptions = {
    token: options.token,
    config,
    ...(options.fetcher ? { fetcher: options.fetcher } : {}),
  }
  const cache = await backfillDiscordCache(backfillOptions)

  const cacheDestination = options.cacheDbPath ?? options.cachePath
  if (!cacheDestination) {
    throw new Error("RIOT_DISCORD_CACHE or RIOT_DISCORD_CACHE_DB is required")
  }

  if (options.cacheDbPath) {
    await writeDiscordCacheSqlite(options.cacheDbPath, cache)
  } else {
    await writeDiscordCacheFile(cacheDestination, cache)
  }

  return [`WROTE DISCORD CACHE ${cache.guilds.length} guild(s) -> ${cacheDestination}`]
}

async function main(): Promise<void> {
  const lines = await runDiscordBackfillCli({
    token: process.env.DISCORD_BOT_TOKEN ?? "",
    configPath: process.env.RIOT_BACKFILL_CONFIG ?? "examples/discord-backfill.allowlist.sample.json",
    cachePath: process.env.RIOT_DISCORD_CACHE ?? "var/discord-cache.json",
    cacheDbPath: process.env.RIOT_DISCORD_CACHE_DB ?? "var/discord-cache.sqlite",
  })

  process.stdout.write(`${lines.join("\n")}\n`)
}

if (import.meta.main) {
  await main()
}
