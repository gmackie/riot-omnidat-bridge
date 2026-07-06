export interface MirroredMessage {
  id: string
  author: string
  timestamp: string
  content: string
  contentAvailable: boolean
}

export interface MirroredChannel {
  slug: string
  label: string
  messages: MirroredMessage[]
}

export interface MirroredGuild {
  name: string
  serviceName: string
  x121Address: string
  channels: MirroredChannel[]
}

interface ReadCursor {
  channelSlug: string
  nextOffset: number
  pageSize: number
}

export interface RiotPacketService {
  guild: MirroredGuild
  listChannels: () => string[]
  readChannel: (slug: string, limit: number, offset?: number) => ReadResult
  readBefore: (messageId: string, limit: number) => ReadResult
}

interface ReadResult {
  lines: string[]
  nextOffset: number
  pageSize: number
}

const READ_ONLY_COMMANDS = new Set([
  "ADD",
  "DELETE",
  "EDIT",
  "PIN",
  "REACT",
  "REPLY",
  "SEND",
  "UNPIN",
  "WRITE",
])

export const sampleReadonlyGuild: MirroredGuild = {
  name: "OMNIDAT Field Office",
  serviceName: "RIOT DISCORD READONLY BRIDGE",
  x121Address: "020666",
  channels: [
    {
      slug: "GENERAL",
      label: "# general",
      messages: [
        message("m1", "ava", "2028-06-24T23:04:00.000Z", "line is moving again, booth 12 has noodles"),
        message("m2", "miliways", "2028-06-24T23:05:00.000Z", "dinner queue now 18 orders"),
      ],
    },
    {
      slug: "MARKET",
      label: "# night-market",
      messages: [
        message("m3", "ava", "2028-06-24T23:04:00.000Z", "line is moving again, booth 12 has noodles"),
        message("m4", "miliways", "2028-06-24T23:05:00.000Z", "dinner queue now 18 orders"),
        message("m5", "sam", "2028-06-24T23:07:00.000Z", "terminal at south gate is back online"),
        message("m6", "boz", "2028-06-24T23:09:00.000Z", "looking for a null modem cable"),
      ],
    },
    {
      slug: "OPS",
      label: "# field-ops",
      messages: [
        message("m7", "operator", "2028-06-24T23:11:00.000Z", "bridged from Discord; read-only service"),
      ],
    },
  ],
}

export function createRiotPacketService(guild: MirroredGuild): RiotPacketService {
  return {
    guild,
    listChannels: () => guild.channels.map((channel) => (
      `${channel.slug.padEnd(13, " ")} ${channel.label}`
    )),
    readChannel: (slug, limit, offset = 0) => readChannel(guild, slug, limit, offset),
    readBefore: (messageId, limit) => readBefore(guild, messageId, limit),
  }
}

export function createPacketSession(service: RiotPacketService) {
  let cursor: ReadCursor | null = null

  return {
    handle(input: string): string[] {
      const tokens = input.trim().split(/\s+/).filter(Boolean)
      const command = tokens[0]?.toUpperCase() ?? ""

      if (READ_ONLY_COMMANDS.has(command)) {
        return ["ERR READ ONLY SERVICE"]
      }

      if (command === "HELP") {
        return [
          "HELP CHANNELS READ <CHANNEL> [COUNT] MORE BEFORE <MESSAGE-ID> [COUNT] INFO QUIT",
          "READ ONLY: Discord writes are disabled on this X.25 service",
        ]
      }

      if (command === "INFO") {
        return [
          `${service.guild.serviceName} ${service.guild.x121Address}`,
          `${service.guild.name}`,
          "Discord bot-backed cache; channel mirrors are administrator allowlisted.",
        ]
      }

      if (command === "CHANNELS") {
        return service.listChannels()
      }

      if (command === "READ") {
        const channelSlug = tokens[1]?.toUpperCase()
        if (!channelSlug) {
          return ["ERR USAGE READ <CHANNEL> [COUNT]"]
        }

        const pageSize = parseLimit(tokens[2])
        const result = service.readChannel(channelSlug, pageSize)
        cursor = {
          channelSlug,
          nextOffset: result.nextOffset,
          pageSize: result.pageSize,
        }
        return result.lines
      }

      if (command === "MORE") {
        if (!cursor) {
          return ["ERR NO ACTIVE READ CURSOR"]
        }

        const result = service.readChannel(cursor.channelSlug, cursor.pageSize, cursor.nextOffset)
        cursor = {
          ...cursor,
          nextOffset: result.nextOffset,
        }
        return result.lines
      }

      if (command === "BEFORE") {
        const messageId = tokens[1]
        if (!messageId) {
          return ["ERR USAGE BEFORE <MESSAGE-ID> [COUNT]"]
        }

        return service.readBefore(messageId, parseLimit(tokens[2])).lines
      }

      if (command === "QUIT") {
        return ["CLR RIOT DISCORD READONLY BRIDGE"]
      }

      return ["ERR UNKNOWN COMMAND"]
    },
  }
}

function readBefore(guild: MirroredGuild, messageId: string, limit: number): ReadResult {
  for (const channel of guild.channels) {
    const index = channel.messages.findIndex((message) => message.id === messageId)
    if (index === -1) {
      continue
    }

    const offset = Math.max(0, index - limit)
    return readChannel(guild, channel.slug, limit, offset)
  }

  return {
    lines: ["ERR NO SUCH MESSAGE"],
    nextOffset: 0,
    pageSize: limit,
  }
}

function readChannel(guild: MirroredGuild, slug: string, limit: number, offset: number): ReadResult {
  const channel = guild.channels.find((candidate) => candidate.slug === slug.toUpperCase())
  if (!channel) {
    return {
      lines: ["ERR NO SUCH CHANNEL"],
      nextOffset: offset,
      pageSize: limit,
    }
  }

  const page = channel.messages.slice(offset, offset + limit)
  if (page.some((item) => !item.contentAvailable)) {
    return {
      lines: ["ERR MESSAGE CONTENT NOT AVAILABLE"],
      nextOffset: offset,
      pageSize: limit,
    }
  }

  return {
    lines: page.map(formatMessage),
    nextOffset: offset + page.length,
    pageSize: limit,
  }
}

function formatMessage(item: MirroredMessage): string {
  return `[${formatTerminalTime(item.timestamp)}] ${item.author}: ${item.content}`
}

function formatTerminalTime(timestamp: string): string {
  const date = new Date(timestamp)
  const hours = String(date.getUTCHours()).padStart(2, "0")
  const minutes = String(date.getUTCMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

function parseLimit(value: string | undefined): number {
  if (!value) {
    return 10
  }

  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) {
    return 10
  }

  return Math.max(1, Math.min(parsed, 50))
}

function message(id: string, author: string, timestamp: string, content: string): MirroredMessage {
  return {
    id,
    author,
    timestamp,
    content,
    contentAvailable: true,
  }
}
