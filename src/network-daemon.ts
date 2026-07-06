import { createServer, type Server, type Socket } from "node:net"
import { createInterface } from "node:readline"
import {
  createNetworkSession,
  type RiotNetwork,
} from "./network"
import { createNetworkFromRuntimeConfig, runtimeConfigFromEnv } from "./network-cli"

export interface PacketClearingDaemonOptions {
  network: RiotNetwork
  host?: string
  port: number
}

export interface PacketClearingDaemon {
  host: string
  port: number
  close: () => Promise<void>
}

export async function startPacketClearingDaemon(options: PacketClearingDaemonOptions): Promise<PacketClearingDaemon> {
  const host = options.host ?? "127.0.0.1"
  const server = createServer((socket) => handleSocket(options.network, socket))

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(options.port, host, () => {
      server.off("error", reject)
      resolve()
    })
  })

  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("Packet Clearing daemon did not bind to a TCP address")
  }

  return {
    host,
    port: address.port,
    close: () => closeServer(server),
  }
}

async function main(): Promise<void> {
  const port = Number.parseInt(process.env.RIOT_PACKET_PORT ?? "2625", 10)
  const daemon = await startPacketClearingDaemon({
    network: await createNetworkFromRuntimeConfig(runtimeConfigFromEnv(process.env)),
    port,
  })

  process.stdout.write(`RIOT Packet Clearing daemon listening on ${daemon.host}:${daemon.port}\n`)
}

function handleSocket(network: RiotNetwork, socket: Socket): void {
  const session = createNetworkSession(network)
  socket.write(`${session.banner().join("\r\n")}\r\n`)
  const readline = createInterface({ input: socket })

  readline.on("line", (line) => {
    const response = session.handle(line)
    socket.write(`${response.join("\r\n")}\r\n`)

    if (response.some((item) => item.startsWith("CLR "))) {
      socket.end()
    }
  })

  socket.on("close", () => readline.close())
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error)
        return
      }

      resolve()
    })
  })
}

if (import.meta.main) {
  await main()
}
