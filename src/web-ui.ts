import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { loadPersistentRiotNetwork } from "./persistent-network"
import { runNetworkTranscript } from "./network"
import { loadDiscordCacheSqlite, writeDiscordCacheSqlite } from "./sqlite-discord-cache"

export interface WebUiPaths {
  cachePath: string
  cacheDbPath?: string
  storePath: string
  allowlistPath: string
}

export interface WebUiApp {
  fetch: (request: Request) => Promise<Response>
}

interface WebIdentity {
  subject: string
  email: string
  groups: string[]
}

interface CacheFile {
  guilds: CacheGuild[]
}

interface CacheGuild {
  id: string
  name: string
  channels: CacheChannel[]
}

interface CacheChannel {
  id: string
  name: string
  messages: CacheMessage[]
}

interface CacheMessage {
  id: string
  author: string
  timestamp: string
  content: string
  contentAvailable: boolean
}

interface AllowlistFile {
  messageLimit: number
  guilds: AllowlistGuild[]
}

interface AllowlistGuild {
  id: string
  name: string
  channels: AllowlistChannel[]
}

interface AllowlistChannel {
  id: string
}

export function createWebUi(paths: WebUiPaths): WebUiApp {
  return {
    async fetch(request) {
      const identity = readIdentity(request.headers)
      if (!identity) {
        return htmlResponse("OmniAuth SAML identity required", 401)
      }

      const url = new URL(request.url)

      if (request.method === "GET" && url.pathname === "/") {
        return renderDirectory(paths, identity)
      }

      if (request.method === "POST" && url.pathname === "/guilds") {
        return registerGuild(paths, request)
      }

      const guildMatch = url.pathname.match(/^\/guilds\/([^/]+)$/)
      if (request.method === "GET" && guildMatch?.[1]) {
        return renderGuildDetail(paths, decodeURIComponent(guildMatch[1]), identity)
      }

      const channelsMatch = url.pathname.match(/^\/guilds\/([^/]+)\/channels$/)
      if (request.method === "POST" && channelsMatch?.[1]) {
        return addChannel(paths, decodeURIComponent(channelsMatch[1]), request)
      }

      const verifyMatch = url.pathname.match(/^\/guilds\/([^/]+)\/verify$/)
      if (request.method === "POST" && verifyMatch?.[1]) {
        return verifyGuild(paths, decodeURIComponent(verifyMatch[1]), identity)
      }

      return htmlResponse("Not found", 404)
    },
  }
}

async function renderDirectory(paths: WebUiPaths, identity: WebIdentity): Promise<Response> {
  const cache = await loadCache(paths.cachePath, paths.cacheDbPath)
  const network = await loadNetwork(paths)
  const directory = network.directory()

  const guildRows = cache.guilds.map((guild) => {
    const entry = directory.find((line) => line.endsWith(`discord:${guild.id}`))
    const x121 = entry?.split(/\s+/)[0] ?? "unassigned"
    return `<tr><td><a href="/guilds/${encodeURIComponent(guild.id)}">${escapeHtml(guild.name)}</a></td><td>${escapeHtml(guild.id)}</td><td>${escapeHtml(x121)}</td><td>${guild.channels.length}</td></tr>`
  }).join("")

  return htmlResponse(layout("RIOT Guild Onboarding", `
    <section class="toolbar">
      <div>
        <h1>RIOT Guild Onboarding</h1>
        <p>Signed in through OmniAuth SAML as ${escapeHtml(identity.email || identity.subject)}.</p>
      </div>
    </section>
    <section>
      <h2>Packet Directory</h2>
      <table>
        <thead><tr><th>Guild</th><th>Discord Guild ID</th><th>X.121</th><th>Channels</th></tr></thead>
        <tbody>${guildRows || `<tr><td colspan="4">No guilds registered.</td></tr>`}</tbody>
      </table>
    </section>
    <section>
      <h2>Register Discord Guild</h2>
      <form method="post" action="/guilds">
        <label>Discord guild ID <input name="guildId" required></label>
        <label>Display name <input name="guildName" required></label>
        <button type="submit">Register</button>
      </form>
    </section>
  `))
}

async function registerGuild(paths: WebUiPaths, request: Request): Promise<Response> {
  const form = await request.formData()
  const guildId = requiredField(form, "guildId")
  const guildName = requiredField(form, "guildName")
  const cache = await loadCache(paths.cachePath, paths.cacheDbPath)
  const allowlist = await loadAllowlist(paths.allowlistPath)

  upsertCacheGuild(cache, guildId, guildName)
  upsertAllowlistGuild(allowlist, guildId, guildName)

  await saveCache(paths.cachePath, cache, paths.cacheDbPath)
  await saveAllowlist(paths.allowlistPath, allowlist)
  await loadNetwork(paths)

  return redirect(`/guilds/${encodeURIComponent(guildId)}`)
}

async function renderGuildDetail(paths: WebUiPaths, guildId: string, identity: WebIdentity): Promise<Response> {
  const cache = await loadCache(paths.cachePath, paths.cacheDbPath)
  const network = await loadNetwork(paths)
  const guild = cache.guilds.find((candidate) => candidate.id === guildId)
  if (!guild) {
    return htmlResponse("Guild not found", 404)
  }

  const entry = network.directory().find((line) => line.endsWith(`discord:${guild.id}`))
  const x121 = entry?.split(/\s+/)[0] ?? "unassigned"
  const rows = guild.channels.map((channel) => (
    `<tr><td>${escapeHtml(channel.name)}</td><td>${escapeHtml(channel.id)}</td><td>${channel.messages.length}</td></tr>`
  )).join("")

  return htmlResponse(layout(`${guild.name} ${x121}`, `
    <nav><a href="/">Directory</a></nav>
    <section class="toolbar">
      <div>
        <h1>${escapeHtml(guild.name)}</h1>
        <p>Discord guild <code>${escapeHtml(guild.id)}</code> is assigned X.121 <strong>${escapeHtml(x121)}</strong>.</p>
        <p>Signed in as ${escapeHtml(identity.email || identity.subject)}.</p>
      </div>
      <form method="post" action="/guilds/${encodeURIComponent(guild.id)}/verify">
        <button type="submit">Run Verification Call</button>
      </form>
    </section>
    <section>
      <h2>Allowlisted Channels</h2>
      <table>
        <thead><tr><th>Name</th><th>Discord Channel ID</th><th>Cached Messages</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="3">No channels allowlisted.</td></tr>`}</tbody>
      </table>
    </section>
    <section>
      <h2>Add Channel</h2>
      <form method="post" action="/guilds/${encodeURIComponent(guild.id)}/channels">
        <label>Discord channel ID <input name="channelId" required></label>
        <label>Channel name <input name="channelName" required></label>
        <button type="submit">Allowlist Channel</button>
      </form>
    </section>
  `))
}

async function addChannel(paths: WebUiPaths, guildId: string, request: Request): Promise<Response> {
  const form = await request.formData()
  const channelId = requiredField(form, "channelId")
  const channelName = requiredField(form, "channelName")
  const cache = await loadCache(paths.cachePath, paths.cacheDbPath)
  const allowlist = await loadAllowlist(paths.allowlistPath)
  const guild = cache.guilds.find((candidate) => candidate.id === guildId)
  const allowlistGuild = allowlist.guilds.find((candidate) => candidate.id === guildId)

  if (!guild || !allowlistGuild) {
    return htmlResponse("Guild not found", 404)
  }

  if (!guild.channels.some((channel) => channel.id === channelId)) {
    guild.channels.push({
      id: channelId,
      name: channelName,
      messages: [],
    })
  }

  if (!allowlistGuild.channels.some((channel) => channel.id === channelId)) {
    allowlistGuild.channels.push({ id: channelId })
  }

  await saveCache(paths.cachePath, cache, paths.cacheDbPath)
  await saveAllowlist(paths.allowlistPath, allowlist)
  return redirect(`/guilds/${encodeURIComponent(guildId)}`)
}

async function verifyGuild(paths: WebUiPaths, guildId: string, identity: WebIdentity): Promise<Response> {
  const cache = await loadCache(paths.cachePath, paths.cacheDbPath)
  const network = await loadNetwork(paths)
  const guild = cache.guilds.find((candidate) => candidate.id === guildId)
  if (!guild) {
    return htmlResponse("Guild not found", 404)
  }

  const entry = network.directory().find((line) => line.endsWith(`discord:${guild.id}`))
  const x121 = entry?.split(/\s+/)[0]
  if (!x121) {
    return htmlResponse("X.121 address not assigned", 409)
  }

  const commands = [`CALL ${x121}`, "CHANNELS", "QUIT"]
  const transcript = runNetworkTranscript(network, commands)

  return htmlResponse(layout(`Verification ${guild.name}`, `
    <nav><a href="/guilds/${encodeURIComponent(guild.id)}">Back to guild</a></nav>
    <section>
      <h1>Verification Call</h1>
      <p>Ran as ${escapeHtml(identity.email || identity.subject)}.</p>
      <pre>${escapeHtml(["DIRECTORY", ...commands, "", ...transcript].join("\n"))}</pre>
    </section>
  `))
}

async function loadNetwork(paths: WebUiPaths) {
  await ensureRuntimeCache(paths)
  return await loadPersistentRiotNetwork({
    ...(paths.cacheDbPath ? { cacheDbPath: paths.cacheDbPath } : { cachePath: paths.cachePath }),
    storePath: paths.storePath,
  })
}

async function ensureRuntimeCache(paths: WebUiPaths): Promise<void> {
  if (paths.cacheDbPath) {
    try {
      await loadDiscordCacheSqlite(paths.cacheDbPath)
    } catch (error) {
      throw error
    }
    return
  }

  try {
    await readFile(paths.cachePath, "utf8")
  } catch (error) {
    if (isNotFound(error)) {
      await saveCache(paths.cachePath, { guilds: [] })
      return
    }
    throw error
  }
}

async function loadCache(path: string, dbPath?: string): Promise<CacheFile> {
  if (dbPath) {
    return await loadDiscordCacheSqlite(dbPath)
  }

  try {
    return JSON.parse(await readFile(path, "utf8")) as CacheFile
  } catch (error) {
    if (isNotFound(error)) {
      return { guilds: [] }
    }
    throw error
  }
}

async function saveCache(path: string, cache: CacheFile, dbPath?: string): Promise<void> {
  if (dbPath) {
    await writeDiscordCacheSqlite(dbPath, cache)
    return
  }

  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(cache, null, 2)}\n`)
}

async function loadAllowlist(path: string): Promise<AllowlistFile> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as AllowlistFile
  } catch (error) {
    if (isNotFound(error)) {
      return { messageLimit: 50, guilds: [] }
    }
    throw error
  }
}

async function saveAllowlist(path: string, allowlist: AllowlistFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(allowlist, null, 2)}\n`)
}

function upsertCacheGuild(cache: CacheFile, guildId: string, guildName: string): void {
  const existing = cache.guilds.find((guild) => guild.id === guildId)
  if (existing) {
    existing.name = guildName
    return
  }

  cache.guilds.push({
    id: guildId,
    name: guildName,
    channels: [],
  })
}

function upsertAllowlistGuild(allowlist: AllowlistFile, guildId: string, guildName: string): void {
  const existing = allowlist.guilds.find((guild) => guild.id === guildId)
  if (existing) {
    existing.name = guildName
    return
  }

  allowlist.guilds.push({
    id: guildId,
    name: guildName,
    channels: [],
  })
}

function readIdentity(headers: Headers): WebIdentity | null {
  const subject = headers.get("x-omniauth-subject")?.trim()
  if (!subject) {
    return null
  }

  return {
    subject,
    email: headers.get("x-omniauth-email")?.trim() ?? "",
    groups: (headers.get("x-omniauth-groups") ?? "").split(",").map((group) => group.trim()).filter(Boolean),
  }
}

function requiredField(form: FormData, key: string): string {
  const value = form.get(key)
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing required field: ${key}`)
  }
  return value.trim()
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #f4f1e8; color: #1e2320; }
    body { margin: 0; }
    main { max-width: 1040px; margin: 0 auto; padding: 28px; }
    section { border-top: 2px solid #1e2320; padding: 20px 0; }
    h1, h2 { letter-spacing: 0; margin: 0 0 12px; }
    table { width: 100%; border-collapse: collapse; background: #fffdf5; }
    th, td { border: 1px solid #3d443f; padding: 8px; text-align: left; vertical-align: top; }
    label { display: block; margin: 12px 0; }
    input { width: min(100%, 520px); box-sizing: border-box; padding: 8px; border: 1px solid #3d443f; font: inherit; background: #fffdf5; }
    button { border: 1px solid #1e2320; background: #1e2320; color: #fffdf5; padding: 8px 12px; font: inherit; cursor: pointer; }
    nav { margin-bottom: 18px; }
    a { color: #183f5f; }
    pre { background: #101511; color: #d7f7cf; padding: 16px; overflow: auto; }
    .toolbar { display: flex; justify-content: space-between; gap: 20px; align-items: start; }
  </style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  })
}

function redirect(location: string): Response {
  return new Response("", {
    status: 303,
    headers: { Location: location },
  })
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;")
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT"
}
