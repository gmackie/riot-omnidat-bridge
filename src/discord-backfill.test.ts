import { describe, expect, test } from "bun:test"
import {
  backfillDiscordCache,
  loadBackfillConfigFile,
  type DiscordBackfillConfig,
} from "./discord-backfill"

describe("Discord bot backfill", () => {
  test("fetches allowlisted guild channels and writes terminal cache shape", async () => {
    const calls: string[] = []
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push(`${new Headers(init?.headers).get("Authorization")} ${url}`)

      if (url.endsWith("/guilds/guild-1/channels")) {
        return jsonResponse([
          { id: "chan-1", name: "announcements", type: 0 },
          { id: "chan-2", name: "secret", type: 0 },
        ])
      }

      if (url.endsWith("/channels/chan-1/messages?limit=2")) {
        return jsonResponse([
          {
            id: "m-new",
            content: "newer line",
            timestamp: "2028-06-24T21:00:00.000Z",
            author: { username: "operator", global_name: "Net Control" },
          },
          {
            id: "m-old",
            content: "older line",
            timestamp: "2028-06-24T20:00:00.000Z",
            author: { username: "operator" },
          },
        ])
      }

      return new Response("not found", { status: 404 })
    }

    const cache = await backfillDiscordCache({
      token: "bot-token",
      config: {
        guilds: [
          {
            id: "guild-1",
            name: "Night Market",
            channels: [{ id: "chan-1" }],
          },
        ],
        messageLimit: 2,
      },
      fetcher,
    })

    expect(calls).toEqual([
      "Bot bot-token https://discord.com/api/v10/guilds/guild-1/channels",
      "Bot bot-token https://discord.com/api/v10/channels/chan-1/messages?limit=2",
    ])
    expect(cache).toEqual({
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
                  id: "m-old",
                  author: "operator",
                  timestamp: "2028-06-24T20:00:00.000Z",
                  content: "older line",
                  contentAvailable: true,
                },
                {
                  id: "m-new",
                  author: "Net Control",
                  timestamp: "2028-06-24T21:00:00.000Z",
                  content: "newer line",
                  contentAvailable: true,
                },
              ],
            },
          ],
        },
      ],
    })
  })

  test("marks empty message content unavailable for terminal reads", async () => {
    const cache = await backfillDiscordCache({
      token: "bot-token",
      config: {
        guilds: [
          {
            id: "guild-1",
            name: "Night Market",
            channels: [{ id: "chan-1" }],
          },
        ],
      },
      fetcher: async (url) => {
        if (url.endsWith("/guilds/guild-1/channels")) {
          return jsonResponse([{ id: "chan-1", name: "announcements", type: 0 }])
        }
        return jsonResponse([
          {
            id: "m-empty",
            content: "",
            timestamp: "2028-06-24T21:00:00.000Z",
            author: { username: "operator" },
          },
        ])
      },
    })

    expect(cache.guilds[0]?.channels[0]?.messages[0]).toMatchObject({
      id: "m-empty",
      content: "",
      contentAvailable: false,
    })
  })

  test("loads allowlist config from disk", async () => {
    const path = "/tmp/riot-backfill-config-test.json"
    await Bun.write(path, JSON.stringify({
      guilds: [
        {
          id: "guild-1",
          name: "Night Market",
          channels: [{ id: "chan-1" }],
        },
      ],
      messageLimit: 25,
    } satisfies DiscordBackfillConfig))

    expect(await loadBackfillConfigFile(path)).toEqual({
      guilds: [
        {
          id: "guild-1",
          name: "Night Market",
          channels: [{ id: "chan-1" }],
        },
      ],
      messageLimit: 25,
    })
  })
})

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  })
}

