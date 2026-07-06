import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createDefaultNetwork, createNetworkFromRuntimeConfig, runNetworkInputText } from "./network-cli"
import { writeDiscordCacheSqlite } from "./sqlite-discord-cache"

describe("network CLI", () => {
  test("runs a Packet Clearing transcript across registered Discord servers", () => {
    const network = createDefaultNetwork()

    expect(runNetworkInputText(network, "DIRECTORY\nCALL 020601\nREAD ANNOUNCE 1\nQUIT\n")).toBe([
      "OMNIDAT PACKET CLEARING READY",
      "020600  RIOT DISCORD READONLY BRIDGE  OMNIDAT Field Office  discord:omnidat-field-office",
      "020601  RIOT DISCORD READONLY BRIDGE  Night Market  discord:night-market",
      "OMNIDAT PACKET CLEARING CONNECTED 020601",
      "[20:00] vendor desk: booth packets accepted",
      "CLR RIOT DISCORD READONLY BRIDGE",
      "",
    ].join("\n"))
  })

  test("loads runtime network from Discord cache and X.121 store paths", async () => {
    const dir = await mkdtemp(join(tmpdir(), "riot-network-cli-"))
    const cachePath = join(dir, "cache.json")
    const storePath = join(dir, "x121.json")
    await writeFile(cachePath, JSON.stringify({
      guilds: [
        {
          id: "300",
          name: "Camp Radio",
          channels: [
            {
              id: "radio-ops",
              name: "ops",
              messages: [
                {
                  id: "radio-message-1",
                  author: "net control",
                  timestamp: "2028-06-24T21:00:00.000Z",
                  content: "packet check complete",
                  contentAvailable: true,
                },
              ],
            },
          ],
        },
      ],
    }))

    const network = await createNetworkFromRuntimeConfig({
      cachePath,
      storePath,
    })

    expect(runNetworkInputText(network, "DIRECTORY\nCALL 020600\nREAD OPS 1\nQUIT\n")).toContain("[21:00] net control: packet check complete")
  })

  test("loads runtime network from SQLite Discord cache and X.121 store paths", async () => {
    const dir = await mkdtemp(join(tmpdir(), "riot-network-cli-sqlite-"))
    const cacheDbPath = join(dir, "cache.sqlite")
    const storePath = join(dir, "x121.json")
    await writeDiscordCacheSqlite(cacheDbPath, {
      guilds: [
        {
          id: "300",
          name: "Camp Radio",
          channels: [
            {
              id: "radio-ops",
              name: "ops",
              messages: [
                {
                  id: "radio-message-1",
                  author: "net control",
                  timestamp: "2028-06-24T21:00:00.000Z",
                  content: "sqlite packet check complete",
                  contentAvailable: true,
                },
              ],
            },
          ],
        },
      ],
    })

    const network = await createNetworkFromRuntimeConfig({
      cacheDbPath,
      storePath,
    })

    expect(runNetworkInputText(network, "DIRECTORY\nCALL 020600\nREAD OPS 1\nQUIT\n")).toContain("[21:00] net control: sqlite packet check complete")
  })
})
