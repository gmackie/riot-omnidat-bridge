import { describe, expect, test } from "bun:test"
import { webServerConfigFromEnv } from "./web-server"

describe("web server config", () => {
  test("uses var runtime defaults", () => {
    expect(webServerConfigFromEnv({})).toEqual({
      port: 8787,
      paths: {
        cachePath: "var/discord-cache.json",
        cacheDbPath: "var/discord-cache.sqlite",
        storePath: "var/x121-addresses.json",
        allowlistPath: "var/discord-backfill.allowlist.json",
      },
    })
  })

  test("reads explicit RIOT web runtime paths", () => {
    expect(webServerConfigFromEnv({
      RIOT_WEB_PORT: "9090",
      RIOT_DISCORD_CACHE: "/tmp/cache.json",
      RIOT_DISCORD_CACHE_DB: "/tmp/cache.sqlite",
      RIOT_X121_STORE: "/tmp/x121.json",
      RIOT_BACKFILL_CONFIG: "/tmp/allowlist.json",
    })).toEqual({
      port: 9090,
      paths: {
        cachePath: "/tmp/cache.json",
        cacheDbPath: "/tmp/cache.sqlite",
        storePath: "/tmp/x121.json",
        allowlistPath: "/tmp/allowlist.json",
      },
    })
  })
})
