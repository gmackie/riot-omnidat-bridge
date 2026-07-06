import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { runDiscordBackfillCli } from "./discord-backfill-cli"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true })))
})

describe("Discord backfill CLI", () => {
  test("writes cache file from allowlist config", async () => {
    const dir = await tempDir()
    const configPath = join(dir, "allowlist.json")
    const cachePath = join(dir, "cache.json")
    await writeFile(configPath, JSON.stringify({
      guilds: [
        {
          id: "guild-1",
          name: "Night Market",
          channels: [{ id: "chan-1" }],
        },
      ],
      messageLimit: 1,
    }))

    const lines = await runDiscordBackfillCli({
      token: "bot-token",
      configPath,
      cachePath,
      fetcher: async (url) => {
        if (url.endsWith("/guilds/guild-1/channels")) {
          return jsonResponse([{ id: "chan-1", name: "announcements", type: 0 }])
        }
        return jsonResponse([
          {
            id: "m1",
            content: "booth packets accepted",
            timestamp: "2028-06-24T20:00:00.000Z",
            author: { username: "vendor desk" },
          },
        ])
      },
    })

    expect(lines).toEqual(["WROTE DISCORD CACHE 1 guild(s) -> " + cachePath])
    expect(JSON.parse(await Bun.file(cachePath).text())).toMatchObject({
      guilds: [
        {
          id: "guild-1",
          channels: [
            {
              id: "chan-1",
              messages: [{ id: "m1", content: "booth packets accepted" }],
            },
          ],
        },
      ],
    })
  })

  test("writes cache to SQLite when a cache database path is configured", async () => {
    const dir = await tempDir()
    const configPath = join(dir, "allowlist.json")
    const cacheDbPath = join(dir, "cache.sqlite")
    await writeFile(configPath, JSON.stringify({
      guilds: [
        {
          id: "guild-1",
          name: "Night Market",
          channels: [{ id: "chan-1" }],
        },
      ],
      messageLimit: 1,
    }))

    const lines = await runDiscordBackfillCli({
      token: "bot-token",
      configPath,
      cacheDbPath,
      fetcher: async (url) => {
        if (url.endsWith("/guilds/guild-1/channels")) {
          return jsonResponse([{ id: "chan-1", name: "announcements", type: 0 }])
        }
        return jsonResponse([
          {
            id: "m1",
            content: "booth packets accepted",
            timestamp: "2028-06-24T20:00:00.000Z",
            author: { username: "vendor desk" },
          },
        ])
      },
    })

    expect(lines).toEqual(["WROTE DISCORD CACHE 1 guild(s) -> " + cacheDbPath])
    expect(await Bun.file(cacheDbPath).exists()).toBe(true)
  })


  test("fails before network access when bot token is missing", async () => {
    await expect(runDiscordBackfillCli({
      token: "",
      configPath: "missing.json",
      cachePath: "cache.json",
      fetcher: async () => {
        throw new Error("should not fetch")
      },
    })).rejects.toThrow("DISCORD_BOT_TOKEN is required")
  })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "riot-discord-backfill-cli-"))
  tempDirs.push(dir)
  return dir
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  })
}
