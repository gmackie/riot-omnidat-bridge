import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { createRiotNetwork, type RiotNetwork } from "./network"
import type { MirroredGuild, MirroredMessage } from "./packet-service"
import { loadDiscordCacheSqlite } from "./sqlite-discord-cache"

export interface PersistentNetworkOptions {
  cachePath?: string
  cacheDbPath?: string
  storePath: string
}

interface DiscordCacheFile {
  guilds: DiscordCacheGuild[]
}

interface DiscordCacheGuild {
  id: string
  name: string
  channels: DiscordCacheChannel[]
}

interface DiscordCacheChannel {
  id: string
  name: string
  messages: DiscordCacheMessage[]
}

interface DiscordCacheMessage {
  id: string
  author: string
  timestamp: string
  content: string
  contentAvailable: boolean
}

interface AddressStoreFile {
  nextServiceNumber: number
  assignments: AddressAssignment[]
}

interface AddressAssignment {
  discordGuildId: string
  x121Address: string
}

const ADDRESS_PREFIX = "020"
const FIRST_SERVICE_NUMBER = 600

export async function loadPersistentRiotNetwork(options: PersistentNetworkOptions): Promise<RiotNetwork> {
  const cache = await loadDiscordCache(options)
  const addressStore = await loadAddressStore(options.storePath)
  const assignments = new Map(addressStore.assignments.map((item) => [item.discordGuildId, item.x121Address]))
  let nextServiceNumber = addressStore.nextServiceNumber

  for (const guild of cache.guilds) {
    if (!assignments.has(guild.id)) {
      assignments.set(guild.id, allocateAddress(nextServiceNumber))
      nextServiceNumber += 1
    }
  }

  await saveAddressStore(options.storePath, {
    nextServiceNumber,
    assignments: Array.from(assignments.entries()).map(([discordGuildId, x121Address]) => ({
      discordGuildId,
      x121Address,
    })),
  })

  const network = createRiotNetwork({
    addressPrefix: ADDRESS_PREFIX,
    firstServiceNumber: FIRST_SERVICE_NUMBER,
  })

  for (const guild of cache.guilds) {
    const x121Address = assignments.get(guild.id)
    if (!x121Address) {
      throw new Error(`Missing X.121 assignment for Discord guild ${guild.id}`)
    }

    network.registerDiscordServer({
      discordGuildId: `discord:${guild.id}`,
      guild: toMirroredGuild(guild, x121Address),
    })
  }

  return network
}

async function loadDiscordCache(options: PersistentNetworkOptions): Promise<DiscordCacheFile> {
  if (options.cacheDbPath) {
    return await loadDiscordCacheSqlite(options.cacheDbPath)
  }

  if (!options.cachePath) {
    throw new Error("RIOT_DISCORD_CACHE or RIOT_DISCORD_CACHE_DB is required")
  }

  return await loadDiscordCacheFile(options.cachePath)
}

export async function loadDiscordCacheFile(path: string): Promise<DiscordCacheFile> {
  const parsed = JSON.parse(await readFile(path, "utf8")) as unknown
  const cache = parseDiscordCache(parsed)
  const seen = new Set<string>()

  for (const guild of cache.guilds) {
    if (seen.has(guild.id)) {
      throw new Error(`Duplicate Discord guild id: ${guild.id}`)
    }
    seen.add(guild.id)
  }

  return cache
}

async function loadAddressStore(path: string): Promise<AddressStoreFile> {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as Partial<AddressStoreFile>
    return {
      nextServiceNumber: typeof parsed.nextServiceNumber === "number" ? parsed.nextServiceNumber : FIRST_SERVICE_NUMBER,
      assignments: Array.isArray(parsed.assignments) ? parsed.assignments.filter(isAddressAssignment) : [],
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {
        nextServiceNumber: FIRST_SERVICE_NUMBER,
        assignments: [],
      }
    }

    throw error
  }
}

async function saveAddressStore(path: string, store: AddressStoreFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(store, null, 2)}\n`)
}

function parseDiscordCache(candidate: unknown): DiscordCacheFile {
  if (!isRecord(candidate) || !Array.isArray(candidate.guilds)) {
    throw new Error("Discord cache must contain a guilds array")
  }

  return {
    guilds: candidate.guilds.map(parseGuild),
  }
}

function parseGuild(candidate: unknown): DiscordCacheGuild {
  if (!isRecord(candidate) || typeof candidate.id !== "string" || typeof candidate.name !== "string" || !Array.isArray(candidate.channels)) {
    throw new Error("Discord cache guild must include id, name, and channels")
  }

  return {
    id: candidate.id,
    name: candidate.name,
    channels: candidate.channels.map(parseChannel),
  }
}

function parseChannel(candidate: unknown): DiscordCacheChannel {
  if (!isRecord(candidate) || typeof candidate.id !== "string" || typeof candidate.name !== "string" || !Array.isArray(candidate.messages)) {
    throw new Error("Discord cache channel must include id, name, and messages")
  }

  return {
    id: candidate.id,
    name: candidate.name,
    messages: candidate.messages.map(parseMessage),
  }
}

function parseMessage(candidate: unknown): DiscordCacheMessage {
  if (
    !isRecord(candidate)
    || typeof candidate.id !== "string"
    || typeof candidate.author !== "string"
    || typeof candidate.timestamp !== "string"
    || typeof candidate.content !== "string"
    || typeof candidate.contentAvailable !== "boolean"
  ) {
    throw new Error("Discord cache message must include id, author, timestamp, content, and contentAvailable")
  }

  return {
    id: candidate.id,
    author: candidate.author,
    timestamp: candidate.timestamp,
    content: candidate.content,
    contentAvailable: candidate.contentAvailable,
  }
}

function toMirroredGuild(guild: DiscordCacheGuild, x121Address: string): MirroredGuild {
  return {
    name: guild.name,
    serviceName: "RIOT DISCORD READONLY BRIDGE",
    x121Address,
    channels: guild.channels.map((channel) => ({
      slug: slugifyChannelName(channel.name),
      label: `# ${channel.name}`,
      messages: channel.messages.map(toMirroredMessage),
    })),
  }
}

function toMirroredMessage(message: DiscordCacheMessage): MirroredMessage {
  return {
    id: message.id,
    author: message.author,
    timestamp: message.timestamp,
    content: message.content,
    contentAvailable: message.contentAvailable,
  }
}

function slugifyChannelName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase()
}

function allocateAddress(serviceNumber: number): string {
  return `${ADDRESS_PREFIX}${String(serviceNumber).padStart(3, "0")}`
}

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null
}

function isAddressAssignment(candidate: unknown): candidate is AddressAssignment {
  return isRecord(candidate)
    && typeof candidate.discordGuildId === "string"
    && typeof candidate.x121Address === "string"
}
