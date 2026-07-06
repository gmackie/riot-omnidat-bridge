export interface DiscordBackfillConfig {
  guilds: BackfillGuildConfig[]
  messageLimit?: number
}

export interface BackfillGuildConfig {
  id: string
  name: string
  channels: BackfillChannelConfig[]
}

export interface BackfillChannelConfig {
  id: string
}

export interface DiscordCacheFile {
  guilds: DiscordCacheGuild[]
}

export interface DiscordCacheGuild {
  id: string
  name: string
  channels: DiscordCacheChannel[]
}

export interface DiscordCacheChannel {
  id: string
  name: string
  messages: DiscordCacheMessage[]
}

export interface DiscordCacheMessage {
  id: string
  author: string
  timestamp: string
  content: string
  contentAvailable: boolean
}

export type DiscordFetch = (url: string, init?: RequestInit) => Promise<Response>

export interface DiscordBackfillOptions {
  token: string
  config: DiscordBackfillConfig
  fetcher?: DiscordFetch
}

interface DiscordChannelResponse {
  id: string
  name: string
  type: number
}

interface DiscordMessageResponse {
  id: string
  content: string
  timestamp: string
  author: {
    username?: string
    global_name?: string | null
  }
}

const DISCORD_API_BASE_URL = "https://discord.com/api/v10"
const TEXT_CHANNEL_TYPES = new Set([0, 5, 10, 11, 12, 15, 16])

export async function backfillDiscordCache(options: DiscordBackfillOptions): Promise<DiscordCacheFile> {
  const fetcher = options.fetcher ?? fetch
  const messageLimit = clampMessageLimit(options.config.messageLimit ?? 50)
  const guilds: DiscordCacheGuild[] = []

  for (const guild of options.config.guilds) {
    const channels = await discordRequest<DiscordChannelResponse[]>(fetcher, options.token, `/guilds/${guild.id}/channels`)
    const allowedChannelIds = new Set(guild.channels.map((channel) => channel.id))
    const cacheChannels: DiscordCacheChannel[] = []

    for (const channel of channels) {
      if (!allowedChannelIds.has(channel.id) || !TEXT_CHANNEL_TYPES.has(channel.type)) {
        continue
      }

      const messages = await discordRequest<DiscordMessageResponse[]>(fetcher, options.token, `/channels/${channel.id}/messages?limit=${messageLimit}`)
      cacheChannels.push({
        id: channel.id,
        name: channel.name,
        messages: [...messages].reverse().map(toCacheMessage),
      })
    }

    guilds.push({
      id: guild.id,
      name: guild.name,
      channels: cacheChannels,
    })
  }

  return { guilds }
}

export async function loadBackfillConfigFile(path: string): Promise<DiscordBackfillConfig> {
  const parsed = JSON.parse(await Bun.file(path).text()) as unknown
  return parseBackfillConfig(parsed)
}

export async function writeDiscordCacheFile(path: string, cache: DiscordCacheFile): Promise<void> {
  await Bun.write(path, `${JSON.stringify(cache, null, 2)}\n`)
}

async function discordRequest<T>(fetcher: DiscordFetch, token: string, path: string): Promise<T> {
  const response = await fetcher(`${DISCORD_API_BASE_URL}${path}`, {
    headers: {
      Authorization: `Bot ${token}`,
    },
  })

  if (!response.ok) {
    throw new Error(`Discord request failed ${response.status} for ${path}`)
  }

  return await response.json() as T
}

function toCacheMessage(message: DiscordMessageResponse): DiscordCacheMessage {
  return {
    id: message.id,
    author: message.author.global_name || message.author.username || "unknown",
    timestamp: message.timestamp,
    content: message.content,
    contentAvailable: message.content.trim().length > 0,
  }
}

function parseBackfillConfig(candidate: unknown): DiscordBackfillConfig {
  if (!isRecord(candidate) || !Array.isArray(candidate.guilds)) {
    throw new Error("Backfill config must contain a guilds array")
  }

  return {
    guilds: candidate.guilds.map(parseGuildConfig),
    ...(typeof candidate.messageLimit === "number" ? { messageLimit: candidate.messageLimit } : {}),
  }
}

function parseGuildConfig(candidate: unknown): BackfillGuildConfig {
  if (!isRecord(candidate) || typeof candidate.id !== "string" || typeof candidate.name !== "string" || !Array.isArray(candidate.channels)) {
    throw new Error("Backfill guild must include id, name, and channels")
  }

  return {
    id: candidate.id,
    name: candidate.name,
    channels: candidate.channels.map(parseChannelConfig),
  }
}

function parseChannelConfig(candidate: unknown): BackfillChannelConfig {
  if (!isRecord(candidate) || typeof candidate.id !== "string") {
    throw new Error("Backfill channel must include id")
  }

  return {
    id: candidate.id,
  }
}

function clampMessageLimit(limit: number): number {
  return Math.max(1, Math.min(Math.trunc(limit), 100))
}

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null
}
