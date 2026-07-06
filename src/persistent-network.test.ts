import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import {
  loadDiscordCacheFile,
  loadPersistentRiotNetwork,
} from "./persistent-network"
import { writeDiscordCacheSqlite } from "./sqlite-discord-cache"
import { runNetworkTranscript } from "./network"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true })))
})

describe("persistent RIOT network", () => {
  test("loads Discord bot cache and assigns stable X.121 addresses", async () => {
    const dir = await tempDir()
    const cachePath = join(dir, "discord-cache.json")
    const storePath = join(dir, "x121-addresses.json")
    await writeFile(cachePath, JSON.stringify({
      guilds: [
        discordGuildFixture("100", "Night Market", "announcements", "booth packets accepted"),
        discordGuildFixture("200", "Miliways", "orders", "lunch queue is open"),
      ],
    }))

    const firstNetwork = await loadPersistentRiotNetwork({ cachePath, storePath })
    expect(firstNetwork.directory()).toEqual([
      "020600  RIOT DISCORD READONLY BRIDGE  Night Market  discord:100",
      "020601  RIOT DISCORD READONLY BRIDGE  Miliways  discord:200",
    ])

    await writeFile(cachePath, JSON.stringify({
      guilds: [
        discordGuildFixture("200", "Miliways Updated", "orders", "dinner queue is open"),
        discordGuildFixture("100", "Night Market Updated", "announcements", "booth packets still accepted"),
      ],
    }))

    const secondNetwork = await loadPersistentRiotNetwork({ cachePath, storePath })
    expect(secondNetwork.directory()).toEqual([
      "020600  RIOT DISCORD READONLY BRIDGE  Night Market Updated  discord:100",
      "020601  RIOT DISCORD READONLY BRIDGE  Miliways Updated  discord:200",
    ])
  })

  test("serves cached Discord channel messages through Packet Clearing", async () => {
    const dir = await tempDir()
    const cachePath = join(dir, "discord-cache.json")
    const storePath = join(dir, "x121-addresses.json")
    await writeFile(cachePath, JSON.stringify({
      guilds: [
        discordGuildFixture("100", "Night Market", "announcements", "booth packets accepted"),
      ],
    }))

    const network = await loadPersistentRiotNetwork({ cachePath, storePath })

    expect(runNetworkTranscript(network, ["CALL 020600", "CHANNELS", "READ ANNOUNCEMENTS 1", "QUIT"])).toEqual([
      "OMNIDAT PACKET CLEARING READY",
      "OMNIDAT PACKET CLEARING CONNECTED 020600",
      "ANNOUNCEMENTS # announcements",
      "[20:00] vendor desk: booth packets accepted",
      "CLR RIOT DISCORD READONLY BRIDGE",
    ])
  })

  test("loads Discord bot cache from SQLite and assigns stable X.121 addresses", async () => {
    const dir = await tempDir()
    const cacheDbPath = join(dir, "discord-cache.sqlite")
    const storePath = join(dir, "x121-addresses.json")
    await writeDiscordCacheSqlite(cacheDbPath, {
      guilds: [
        discordGuildFixture("100", "Night Market", "announcements", "booth packets accepted"),
      ],
    })

    const network = await loadPersistentRiotNetwork({ cacheDbPath, storePath })

    expect(network.directory()).toEqual([
      "020600  RIOT DISCORD READONLY BRIDGE  Night Market  discord:100",
    ])
    expect(runNetworkTranscript(network, ["CALL 020600", "READ ANNOUNCEMENTS 1", "QUIT"])).toContain(
      "[20:00] vendor desk: booth packets accepted",
    )
  })

  test("rejects cache files with duplicate Discord guild ids", async () => {
    const dir = await tempDir()
    const cachePath = join(dir, "discord-cache.json")
    await writeFile(cachePath, JSON.stringify({
      guilds: [
        discordGuildFixture("100", "Night Market", "announcements", "one"),
        discordGuildFixture("100", "Night Market Copy", "announcements", "two"),
      ],
    }))

    expect(loadDiscordCacheFile(cachePath)).rejects.toThrow("Duplicate Discord guild id: 100")
  })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "riot-persistent-network-"))
  tempDirs.push(dir)
  return dir
}

function discordGuildFixture(id: string, name: string, channelName: string, content: string) {
  return {
    id,
    name,
    channels: [
      {
        id: `${id}-channel-1`,
        name: channelName,
        messages: [
          {
            id: `${id}-message-1`,
            author: "vendor desk",
            timestamp: "2028-06-24T20:00:00.000Z",
            content,
            contentAvailable: true,
          },
        ],
      },
    ],
  }
}
