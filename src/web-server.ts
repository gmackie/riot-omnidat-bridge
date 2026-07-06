import { createWebUi, type WebUiPaths } from "./web-ui"

export interface WebServerConfig {
  port: number
  paths: WebUiPaths
}

export function webServerConfigFromEnv(env: NodeJS.ProcessEnv): WebServerConfig {
  return {
    port: Number.parseInt(env.RIOT_WEB_PORT ?? "8787", 10),
    paths: {
      cachePath: env.RIOT_DISCORD_CACHE ?? "var/discord-cache.json",
      cacheDbPath: env.RIOT_DISCORD_CACHE_DB ?? "var/discord-cache.sqlite",
      storePath: env.RIOT_X121_STORE ?? "var/x121-addresses.json",
      allowlistPath: env.RIOT_BACKFILL_CONFIG ?? "var/discord-backfill.allowlist.json",
    },
  }
}

async function main(): Promise<void> {
  const config = webServerConfigFromEnv(process.env)
  const app = createWebUi(config.paths)
  const server = Bun.serve({
    port: config.port,
    fetch: app.fetch,
  })

  console.log(`RIOT web UI listening on http://127.0.0.1:${server.port}`)
}

if (import.meta.main) {
  await main()
}
