import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createWebUi } from "./web-ui"
import { loadDiscordCacheSqlite } from "./sqlite-discord-cache"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true })))
})

describe("RIOT web UI", () => {
  test("requires OmniAuth SAML trusted identity headers", async () => {
    const app = createWebUi(await webPaths())

    const response = await app.fetch(new Request("http://riot.test/"))

    expect(response.status).toBe(401)
    expect(await response.text()).toContain("OmniAuth SAML identity required")
  })

  test("renders guild directory with X.121 addresses for an authenticated owner", async () => {
    const paths = await webPaths()
    await writeFile(paths.cachePath, JSON.stringify({
      guilds: [
        {
          id: "night-market",
          name: "Night Market",
          channels: [{ id: "announcements", name: "announcements", messages: [] }],
        },
      ],
    }))

    const app = createWebUi(paths)
    const response = await app.fetch(authenticatedRequest("http://riot.test/"))
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(html).toContain("RIOT Guild Onboarding")
    expect(html).toContain("Night Market")
    expect(html).toContain("020600")
    expect(html).toContain("Register Discord Guild")
  })

  test("renders an empty authenticated directory before runtime files exist", async () => {
    const app = createWebUi(await webPaths())

    const response = await app.fetch(authenticatedRequest("http://riot.test/"))
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(html).toContain("No guilds registered.")
    expect(html).toContain("Register Discord Guild")
  })

  test("renders an empty authenticated directory before the SQLite cache exists", async () => {
    const paths = await webPaths()
    const app = createWebUi({
      ...paths,
      cacheDbPath: join(paths.cachePath, "..", "missing", "discord-cache.sqlite"),
    })

    const response = await app.fetch(authenticatedRequest("http://riot.test/"))
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(html).toContain("No guilds registered.")
    expect(html).toContain("Register Discord Guild")
  })


  test("registers a guild and persists an X.121 assignment", async () => {
    const paths = await webPaths()
    const app = createWebUi(paths)

    const response = await app.fetch(authenticatedRequest("http://riot.test/guilds", {
      method: "POST",
      body: formBody({
        guildId: "camp-radio",
        guildName: "Camp Radio",
      }),
    }))

    expect(response.status).toBe(303)
    expect(response.headers.get("Location")).toBe("/guilds/camp-radio")

    const detail = await app.fetch(authenticatedRequest("http://riot.test/guilds/camp-radio"))
    const html = await detail.text()

    expect(html).toContain("Camp Radio")
    expect(html).toContain("020600")
    expect(JSON.parse(await Bun.file(paths.allowlistPath).text())).toEqual({
      messageLimit: 50,
      guilds: [{ id: "camp-radio", name: "Camp Radio", channels: [] }],
    })
  })

  test("registers a guild into the SQLite Discord cache when configured", async () => {
    const paths = await webPaths()
    const sqlitePaths = {
      ...paths,
      cacheDbPath: join(paths.cachePath, "..", "discord-cache.sqlite"),
    }
    const app = createWebUi(sqlitePaths)

    const response = await app.fetch(authenticatedRequest("http://riot.test/guilds", {
      method: "POST",
      body: formBody({
        guildId: "camp-radio",
        guildName: "Camp Radio",
      }),
    }))

    expect(response.status).toBe(303)
    expect(await loadDiscordCacheSqlite(sqlitePaths.cacheDbPath)).toEqual({
      guilds: [{ id: "camp-radio", name: "Camp Radio", channels: [] }],
    })
  })

  test("adds an allowlisted channel and verifies packet output", async () => {
    const paths = await webPaths()
    const app = createWebUi(paths)

    await app.fetch(authenticatedRequest("http://riot.test/guilds", {
      method: "POST",
      body: formBody({ guildId: "camp-radio", guildName: "Camp Radio" }),
    }))
    await app.fetch(authenticatedRequest("http://riot.test/guilds/camp-radio/channels", {
      method: "POST",
      body: formBody({ channelId: "ops-channel", channelName: "ops" }),
    }))

    const verify = await app.fetch(authenticatedRequest("http://riot.test/guilds/camp-radio/verify", {
      method: "POST",
    }))
    const html = await verify.text()

    expect(verify.status).toBe(200)
    expect(html).toContain("CALL 020600")
    expect(html).toContain("OPS           # ops")
    expect(html).toContain("CLR RIOT DISCORD READONLY BRIDGE")
  })
})

async function webPaths() {
  const dir = await mkdtemp(join(tmpdir(), "riot-web-ui-"))
  tempDirs.push(dir)
  return {
    cachePath: join(dir, "discord-cache.json"),
    storePath: join(dir, "x121-addresses.json"),
    allowlistPath: join(dir, "allowlist.json"),
  }
}

function authenticatedRequest(url: string, init?: RequestInit): Request {
  const headers = new Headers(init?.headers)
  headers.set("x-omniauth-subject", "user-1")
  headers.set("x-omniauth-email", "owner@example.test")
  headers.set("x-omniauth-groups", "riot-guild-owners")
  return new Request(url, { ...init, headers })
}

function formBody(fields: Record<string, string>): URLSearchParams {
  const body = new URLSearchParams()
  for (const [key, value] of Object.entries(fields)) {
    body.set(key, value)
  }
  return body
}
