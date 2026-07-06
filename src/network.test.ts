import { describe, expect, test } from "bun:test"
import {
  createRiotNetwork,
  createRiotNetworkFromGuilds,
  runNetworkTranscript,
} from "./network"
import { sampleReadonlyGuild, type MirroredGuild } from "./packet-service"

describe("RIOT OMNIDAT network registry", () => {
  test("allocates one X.121 address per Discord server and lists the packet directory", () => {
    const network = createRiotNetwork({ addressPrefix: "020" })
    const first = network.registerDiscordServer({
      discordGuildId: "guild-omnidat",
      guild: {
        ...sampleReadonlyGuild,
        name: "OMNIDAT Field Office",
        x121Address: "",
      },
    })
    const second = network.registerDiscordServer({
      discordGuildId: "guild-nightmarkt",
      guild: guildFixture("Night Market"),
    })

    expect(first.x121Address).toBe("020600")
    expect(second.x121Address).toBe("020601")
    expect(network.directory()).toEqual([
      "020600  RIOT DISCORD READONLY BRIDGE  OMNIDAT Field Office  guild-omnidat",
      "020601  RIOT DISCORD READONLY BRIDGE  Night Market  guild-nightmarkt",
    ])
  })

  test("keeps the same X.121 address when the same Discord server is registered again", () => {
    const network = createRiotNetwork({ addressPrefix: "020" })

    const first = network.registerDiscordServer({
      discordGuildId: "guild-omnidat",
      guild: withoutAddress(sampleReadonlyGuild),
    })
    const second = network.registerDiscordServer({
      discordGuildId: "guild-omnidat",
      guild: {
        ...sampleReadonlyGuild,
        name: "Updated OMNIDAT Field Office",
        x121Address: "",
      },
    })

    expect(second.x121Address).toBe(first.x121Address)
    expect(network.directory()).toEqual([
      "020600  RIOT DISCORD READONLY BRIDGE  Updated OMNIDAT Field Office  guild-omnidat",
    ])
  })

  test("routes CALL transcripts by X.121 address to the matching Discord server", () => {
    const network = createRiotNetworkFromGuilds([
      { discordGuildId: "guild-omnidat", guild: withoutAddress(sampleReadonlyGuild) },
      { discordGuildId: "guild-nightmarkt", guild: guildFixture("Night Market") },
    ])

    expect(runNetworkTranscript(network, ["DIRECTORY", "CALL 020601", "CHANNELS", "QUIT"])).toEqual([
      "OMNIDAT PACKET CLEARING READY",
      "020600  RIOT DISCORD READONLY BRIDGE  OMNIDAT Field Office  guild-omnidat",
      "020601  RIOT DISCORD READONLY BRIDGE  Night Market  guild-nightmarkt",
      "OMNIDAT PACKET CLEARING CONNECTED 020601",
      "ANNOUNCE      # announcements",
      "CLR RIOT DISCORD READONLY BRIDGE",
    ])
  })
})

function withoutAddress(guild: MirroredGuild): MirroredGuild {
  return {
    ...guild,
    x121Address: "",
  }
}

function guildFixture(name: string): MirroredGuild {
  return {
    name,
    serviceName: "RIOT DISCORD READONLY BRIDGE",
    x121Address: "",
    channels: [
      {
        slug: "ANNOUNCE",
        label: "# announcements",
        messages: [
          {
            id: "nightmarkt-1",
            author: "vendor desk",
            timestamp: "2028-06-24T20:00:00.000Z",
            content: "booth packets accepted",
            contentAvailable: true,
          },
        ],
      },
    ],
  }
}
