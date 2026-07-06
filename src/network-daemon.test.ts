import { describe, expect, test } from "bun:test"
import { connect } from "node:net"
import { createDefaultNetwork } from "./network-cli"
import { startPacketClearingDaemon } from "./network-daemon"

describe("Packet Clearing TCP daemon", () => {
  test("serves a routed Discord mirror session over TCP", async () => {
    const daemon = await startPacketClearingDaemon({
      network: createDefaultNetwork(),
      port: 0,
    })

    try {
      const transcript = await tcpTranscript(daemon.port, "DIRECTORY\nCALL 020601\nREAD ANNOUNCE 1\nQUIT\n")

      expect(transcript).toContain("OMNIDAT PACKET CLEARING READY")
      expect(transcript).toContain("020601  RIOT DISCORD READONLY BRIDGE  Night Market  discord:night-market")
      expect(transcript).toContain("OMNIDAT PACKET CLEARING CONNECTED 020601")
      expect(transcript).toContain("[20:00] vendor desk: booth packets accepted")
      expect(transcript).toContain("CLR RIOT DISCORD READONLY BRIDGE")
    } finally {
      await daemon.close()
    }
  })
})

async function tcpTranscript(port: number, input: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const socket = connect({ host: "127.0.0.1", port })
    let output = ""
    const timeout = setTimeout(() => {
      socket.destroy()
      reject(new Error(`Timed out waiting for Packet Clearing response: ${output}`))
    }, 2000)

    socket.setEncoding("utf8")
    socket.on("data", (chunk) => {
      output += chunk
      if (output.includes("CLR RIOT DISCORD READONLY BRIDGE")) {
        clearTimeout(timeout)
        socket.end()
      }
    })
    socket.on("error", (error) => {
      clearTimeout(timeout)
      reject(error)
    })
    socket.on("close", () => {
      clearTimeout(timeout)
      resolve(output)
    })
    socket.on("connect", () => {
      socket.write(input)
    })
  })
}
