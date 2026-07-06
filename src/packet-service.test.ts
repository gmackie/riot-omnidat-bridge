import { describe, expect, test } from "bun:test"
import {
  createPacketSession,
  createRiotPacketService,
  sampleReadonlyGuild,
} from "./packet-service"

describe("RIOT OMNIDAT packet service", () => {
  test("lists mirrored channels and reads a bounded page of messages", () => {
    const service = createRiotPacketService(sampleReadonlyGuild)
    const session = createPacketSession(service)

    expect(session.handle("CHANNELS")).toEqual([
      "GENERAL       # general",
      "MARKET        # night-market",
      "OPS           # field-ops",
    ])

    expect(session.handle("READ MARKET 2")).toEqual([
      "[23:04] ava: line is moving again, booth 12 has noodles",
      "[23:05] miliways: dinner queue now 18 orders",
    ])

    expect(session.handle("MORE")).toEqual([
      "[23:07] sam: terminal at south gate is back online",
      "[23:09] boz: looking for a null modem cable",
    ])
  })

  test("rejects write-style commands before they can reach Discord", () => {
    const service = createRiotPacketService(sampleReadonlyGuild)
    const session = createPacketSession(service)

    expect(session.handle("SEND MARKET hello from packet land")).toEqual([
      "ERR READ ONLY SERVICE",
    ])
    expect(session.handle("REACT MARKET m1 :thumbsup:")).toEqual([
      "ERR READ ONLY SERVICE",
    ])
  })

  test("reports message content unavailable when Discord did not grant content", () => {
    const service = createRiotPacketService({
      ...sampleReadonlyGuild,
      channels: [
        {
          slug: "META",
          label: "# metadata-only",
          messages: [
            {
              id: "m-empty",
              author: "discord",
              timestamp: "2028-06-24T23:00:00.000Z",
              content: "",
              contentAvailable: false,
            },
          ],
        },
      ],
    })
    const session = createPacketSession(service)

    expect(session.handle("READ META 1")).toEqual([
      "ERR MESSAGE CONTENT NOT AVAILABLE",
    ])
  })

  test("reads messages before a known message id for historical paging", () => {
    const service = createRiotPacketService(sampleReadonlyGuild)
    const session = createPacketSession(service)

    expect(session.handle("BEFORE m5 2")).toEqual([
      "[23:04] ava: line is moving again, booth 12 has noodles",
      "[23:05] miliways: dinner queue now 18 orders",
    ])
  })
})
