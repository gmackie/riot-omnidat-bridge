import {
  createPacketSession,
  createRiotPacketService,
  type MirroredGuild,
  type RiotPacketService,
} from "./packet-service"

export interface RiotNetworkOptions {
  addressPrefix?: string
  firstServiceNumber?: number
}

export interface DiscordServerRegistration {
  discordGuildId: string
  guild: MirroredGuild
}

export interface RiotNetworkServiceRecord {
  discordGuildId: string
  x121Address: string
  service: RiotPacketService
}

export interface RiotNetwork {
  registerDiscordServer: (registration: DiscordServerRegistration) => RiotNetworkServiceRecord
  directory: () => string[]
  call: (x121Address: string) => RiotNetworkServiceRecord | null
}

export interface RiotNetworkSession {
  banner: () => string[]
  handle: (commandLine: string) => string[]
}

const DEFAULT_ADDRESS_PREFIX = "020"
const DEFAULT_FIRST_SERVICE_NUMBER = 600

export function createRiotNetwork(options: RiotNetworkOptions = {}): RiotNetwork {
  const addressPrefix = options.addressPrefix ?? DEFAULT_ADDRESS_PREFIX
  const firstServiceNumber = options.firstServiceNumber ?? DEFAULT_FIRST_SERVICE_NUMBER
  const recordsByDiscordGuild = new Map<string, RiotNetworkServiceRecord>()
  const recordsByAddress = new Map<string, RiotNetworkServiceRecord>()

  return {
    registerDiscordServer(registration) {
      const existing = recordsByDiscordGuild.get(registration.discordGuildId)
      const x121Address = existing?.x121Address
        ?? (registration.guild.x121Address || allocateAddress(addressPrefix, firstServiceNumber, recordsByAddress.size))
      const guild = {
        ...registration.guild,
        serviceName: registration.guild.serviceName || "RIOT DISCORD READONLY BRIDGE",
        x121Address,
      }
      const record = {
        discordGuildId: registration.discordGuildId,
        x121Address,
        service: createRiotPacketService(guild),
      }

      recordsByDiscordGuild.set(registration.discordGuildId, record)
      recordsByAddress.set(x121Address, record)
      return record
    },
    directory() {
      return Array.from(recordsByAddress.values())
        .sort((left, right) => left.x121Address.localeCompare(right.x121Address))
        .map((record) => (
          `${record.x121Address}  ${record.service.guild.serviceName}  ${record.service.guild.name}  ${record.discordGuildId}`
        ))
    },
    call(x121Address) {
      return recordsByAddress.get(x121Address) ?? null
    },
  }
}

export function createRiotNetworkFromGuilds(registrations: DiscordServerRegistration[]): RiotNetwork {
  const network = createRiotNetwork()

  for (const registration of registrations) {
    network.registerDiscordServer(registration)
  }

  return network
}

export function runNetworkTranscript(network: RiotNetwork, commands: string[]): string[] {
  const session = createNetworkSession(network)
  const lines = session.banner()

  for (const commandLine of commands) {
    lines.push(...session.handle(commandLine))
  }

  return lines
}

export function createNetworkSession(network: RiotNetwork): RiotNetworkSession {
  let activeSession: ReturnType<typeof createPacketSession> | null = null

  return {
    banner() {
      return ["OMNIDAT PACKET CLEARING READY"]
    },
    handle(commandLine) {
      const tokens = commandLine.trim().split(/\s+/).filter(Boolean)
      const command = tokens[0]?.toUpperCase()

      if (activeSession) {
        const response = activeSession.handle(commandLine)
        if (response.some((line) => line.startsWith("CLR "))) {
          activeSession = null
        }
        return response
      }

      if (command === "DIRECTORY") {
        return network.directory()
      }

      if (command === "CALL") {
        const x121Address = tokens[1] ?? ""
        const record = network.call(x121Address)
        if (!record) {
          return ["ERR NO SUCH X121 ADDRESS"]
        }

        activeSession = createPacketSession(record.service)
        return [`OMNIDAT PACKET CLEARING CONNECTED ${record.x121Address}`]
      }

      return ["ERR NO ACTIVE CALL"]
    },
  }
}

function allocateAddress(addressPrefix: string, firstServiceNumber: number, offset: number): string {
  return `${addressPrefix}${String(firstServiceNumber + offset).padStart(3, "0")}`
}
