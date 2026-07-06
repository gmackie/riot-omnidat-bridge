import { loadDiscordCacheFile } from "./persistent-network"
import { loadDiscordCacheSqlite, writeDiscordCacheSqlite } from "./sqlite-discord-cache"

interface CacheCliOptions {
  command: string
  jsonPath?: string
  dbPath?: string
}

export async function runCacheCli(args: string[]): Promise<string[]> {
  const options = parseArgs(args)

  if (options.command === "import-json") {
    const jsonPath = requireOption(options.jsonPath, "--json")
    const dbPath = requireOption(options.dbPath, "--db")
    const cache = await loadDiscordCacheFile(jsonPath)
    await writeDiscordCacheSqlite(dbPath, cache)
    return [`IMPORTED ${formatCounts(cache)} -> ${dbPath}`]
  }

  if (options.command === "export-json") {
    const jsonPath = requireOption(options.jsonPath, "--json")
    const dbPath = requireOption(options.dbPath, "--db")
    const cache = await loadDiscordCacheSqlite(dbPath)
    await Bun.write(jsonPath, `${JSON.stringify(cache, null, 2)}\n`)
    return [`EXPORTED ${formatCounts(cache)} -> ${jsonPath}`]
  }

  if (options.command === "status") {
    const dbPath = requireOption(options.dbPath, "--db")
    const cache = await loadDiscordCacheSqlite(dbPath)
    const counts = countCache(cache)
    return [
      `DISCORD CACHE ${dbPath}`,
      `GUILDS ${counts.guilds}`,
      `CHANNELS ${counts.channels}`,
      `MESSAGES ${counts.messages}`,
    ]
  }

  throw new Error("Usage: bun run cache -- import-json|export-json|status --db <path> [--json <path>]")
}

function parseArgs(args: string[]): CacheCliOptions {
  const [command = ""] = args
  const options: CacheCliOptions = { command }

  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index]
    const next = args[index + 1]
    if (arg === "--json" && next) {
      options.jsonPath = next
      index += 1
      continue
    }
    if (arg === "--db" && next) {
      options.dbPath = next
      index += 1
      continue
    }
    throw new Error(`Unknown or incomplete argument: ${arg}`)
  }

  return options
}

function requireOption(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value
}

function formatCounts(cache: Awaited<ReturnType<typeof loadDiscordCacheSqlite>>): string {
  const counts = countCache(cache)
  return `${counts.guilds} guild(s), ${counts.channels} channel(s), ${counts.messages} message(s)`
}

function countCache(cache: Awaited<ReturnType<typeof loadDiscordCacheSqlite>>) {
  const channels = cache.guilds.reduce((total, guild) => total + guild.channels.length, 0)
  const messages = cache.guilds.reduce(
    (total, guild) => total + guild.channels.reduce((channelTotal, channel) => channelTotal + channel.messages.length, 0),
    0,
  )
  return {
    guilds: cache.guilds.length,
    channels,
    messages,
  }
}

async function main(): Promise<void> {
  const lines = await runCacheCli(Bun.argv.slice(2))
  process.stdout.write(`${lines.join("\n")}\n`)
}

if (import.meta.main) {
  await main()
}
