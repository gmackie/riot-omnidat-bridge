import { mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import { Database } from "bun:sqlite"
import type { DiscordCacheFile, DiscordCacheMessage } from "./discord-backfill"

interface GuildRow {
  id: string
  name: string
}

interface ChannelRow {
  id: string
  guild_id: string
  name: string
  position: number
}

interface MessageRow {
  id: string
  channel_id: string
  author: string
  timestamp: string
  content: string
  content_available: number
  position: number
}

export async function loadDiscordCacheSqlite(path: string): Promise<DiscordCacheFile> {
  await mkdir(dirname(path), { recursive: true })
  const db = openDiscordCacheDb(path)
  try {
    const guilds = db.query<GuildRow, []>("select id, name from discord_guilds order by rowid").all()
    return {
      guilds: guilds.map((guild) => ({
        id: guild.id,
        name: guild.name,
        channels: db.query<ChannelRow, [string]>(
          "select id, guild_id, name, position from discord_channels where guild_id = ? order by position, rowid",
        ).all(guild.id).map((channel) => ({
          id: channel.id,
          name: channel.name,
          messages: db.query<MessageRow, [string]>(
            "select id, channel_id, author, timestamp, content, content_available, position from discord_messages where channel_id = ? order by position, rowid",
          ).all(channel.id).map(toCacheMessage),
        })),
      })),
    }
  } finally {
    db.close()
  }
}

export async function writeDiscordCacheSqlite(path: string, cache: DiscordCacheFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const db = openDiscordCacheDb(path)
  const write = db.transaction((nextCache: DiscordCacheFile) => {
    db.run("delete from discord_messages")
    db.run("delete from discord_channels")
    db.run("delete from discord_guilds")

    const insertGuild = db.prepare("insert into discord_guilds (id, name) values (?, ?)")
    const insertChannel = db.prepare("insert into discord_channels (id, guild_id, name, position) values (?, ?, ?, ?)")
    const insertMessage = db.prepare(`
      insert into discord_messages (id, channel_id, author, timestamp, content, content_available, position)
      values (?, ?, ?, ?, ?, ?, ?)
    `)

    for (const guild of nextCache.guilds) {
      insertGuild.run(guild.id, guild.name)
      guild.channels.forEach((channel, channelIndex) => {
        insertChannel.run(channel.id, guild.id, channel.name, channelIndex)
        channel.messages.forEach((message, messageIndex) => {
          insertMessage.run(
            message.id,
            channel.id,
            message.author,
            message.timestamp,
            message.content,
            message.contentAvailable ? 1 : 0,
            messageIndex,
          )
        })
      })
    }
  })

  try {
    write(cache)
  } finally {
    db.close()
  }
}

function openDiscordCacheDb(path: string): Database {
  const db = new Database(path)
  db.run("pragma foreign_keys = on")
  db.run(`
    create table if not exists discord_guilds (
      id text primary key,
      name text not null
    )
  `)
  db.run(`
    create table if not exists discord_channels (
      id text primary key,
      guild_id text not null references discord_guilds(id) on delete cascade,
      name text not null,
      position integer not null
    )
  `)
  db.run(`
    create table if not exists discord_messages (
      id text primary key,
      channel_id text not null references discord_channels(id) on delete cascade,
      author text not null,
      timestamp text not null,
      content text not null,
      content_available integer not null,
      position integer not null
    )
  `)
  return db
}

function toCacheMessage(row: MessageRow): DiscordCacheMessage {
  return {
    id: row.id,
    author: row.author,
    timestamp: row.timestamp,
    content: row.content,
    contentAvailable: row.content_available === 1,
  }
}
