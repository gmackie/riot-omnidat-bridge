import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { runCacheCli } from "./cache-cli"
import { loadDiscordCacheSqlite } from "./sqlite-discord-cache"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true })))
})

describe("cache CLI", () => {
  test("imports a JSON Discord cache into SQLite", async () => {
    const dir = await tempDir()
    const jsonPath = join(dir, "cache.json")
    const dbPath = join(dir, "cache.sqlite")
    await writeFile(jsonPath, JSON.stringify(cacheFixture()))

    const lines = await runCacheCli(["import-json", "--json", jsonPath, "--db", dbPath])

    expect(lines).toEqual(["IMPORTED 1 guild(s), 1 channel(s), 1 message(s) -> " + dbPath])
    expect(await loadDiscordCacheSqlite(dbPath)).toEqual(cacheFixture())
  })

  test("exports a SQLite Discord cache into JSON", async () => {
    const dir = await tempDir()
    const jsonPath = join(dir, "cache.json")
    const dbPath = join(dir, "cache.sqlite")
    await runCacheCli(["import-json", "--json", await writeJsonFixture(dir), "--db", dbPath])

    const lines = await runCacheCli(["export-json", "--db", dbPath, "--json", jsonPath])

    expect(lines).toEqual(["EXPORTED 1 guild(s), 1 channel(s), 1 message(s) -> " + jsonPath])
    expect(JSON.parse(await Bun.file(jsonPath).text())).toEqual(cacheFixture())
  })

  test("reports SQLite cache status", async () => {
    const dir = await tempDir()
    const dbPath = join(dir, "cache.sqlite")
    await runCacheCli(["import-json", "--json", await writeJsonFixture(dir), "--db", dbPath])

    expect(await runCacheCli(["status", "--db", dbPath])).toEqual([
      "DISCORD CACHE " + dbPath,
      "GUILDS 1",
      "CHANNELS 1",
      "MESSAGES 1",
    ])
  })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "riot-cache-cli-"))
  tempDirs.push(dir)
  return dir
}

async function writeJsonFixture(dir: string): Promise<string> {
  const path = join(dir, `cache-${Math.random().toString(16).slice(2)}.json`)
  await writeFile(path, JSON.stringify(cacheFixture()))
  return path
}

function cacheFixture() {
  return {
    guilds: [
      {
        id: "guild-1",
        name: "Night Market",
        channels: [
          {
            id: "chan-1",
            name: "announcements",
            messages: [
              {
                id: "message-1",
                author: "vendor desk",
                timestamp: "2028-06-24T20:00:00.000Z",
                content: "booth packets accepted",
                contentAvailable: true,
              },
            ],
          },
        ],
      },
    ],
  }
}
