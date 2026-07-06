import { describe, expect, test } from "bun:test"
import { runPacketInputText, runPacketTranscript } from "./cli"
import { createRiotPacketService, sampleReadonlyGuild } from "./packet-service"

describe("packet CLI transcript", () => {
  test("adds a connect banner and evaluates commands in order", () => {
    const service = createRiotPacketService(sampleReadonlyGuild)

    expect(runPacketTranscript(service, ["INFO", "QUIT"])).toEqual([
      "OMNIDAT PACKET CLEARING CONNECTED 020666",
      "RIOT DISCORD READONLY BRIDGE 020666",
      "OMNIDAT Field Office",
      "Discord bot-backed cache; channel mirrors are administrator allowlisted.",
      "CLR RIOT DISCORD READONLY BRIDGE",
    ])
  })

  test("evaluates newline-delimited packet input for piped sessions", () => {
    const service = createRiotPacketService(sampleReadonlyGuild)

    expect(runPacketInputText(service, "CHANNELS\nQUIT\n")).toContain("CLR RIOT DISCORD READONLY BRIDGE")
  })
})
