import { stdin as input, stdout as output } from "node:process"
import {
  createRiotNetworkFromGuilds,
  runNetworkTranscript,
  type RiotNetwork,
} from "./network"
import { sampleReadonlyGuild, type MirroredGuild } from "./packet-service"
import { loadPersistentRiotNetwork } from "./persistent-network"

export interface NetworkRuntimeConfig {
  cachePath?: string
  cacheDbPath?: string
  storePath?: string
}

export function runtimeConfigFromEnv(env: NodeJS.ProcessEnv): NetworkRuntimeConfig {
  const config: NetworkRuntimeConfig = {}

  if (env.RIOT_DISCORD_CACHE) {
    config.cachePath = env.RIOT_DISCORD_CACHE
  }

  if (env.RIOT_DISCORD_CACHE_DB) {
    config.cacheDbPath = env.RIOT_DISCORD_CACHE_DB
  }

  if (env.RIOT_X121_STORE) {
    config.storePath = env.RIOT_X121_STORE
  }

  return config
}

export function createDefaultNetwork(): RiotNetwork {
  return createRiotNetworkFromGuilds([
    {
      discordGuildId: "discord:omnidat-field-office",
      guild: {
        ...sampleReadonlyGuild,
        x121Address: "",
      },
    },
    {
      discordGuildId: "discord:night-market",
      guild: {
        name: "Night Market",
        serviceName: "RIOT DISCORD READONLY BRIDGE",
        x121Address: "",
        channels: [
          {
            slug: "ANNOUNCE",
            label: "# announcements",
            messages: [
              message("night-market-1", "vendor desk", "2028-06-24T20:00:00.000Z", "booth packets accepted"),
            ],
          },
        ],
      },
    },
  ])
}

export async function createNetworkFromRuntimeConfig(config: NetworkRuntimeConfig): Promise<RiotNetwork> {
  if ((config.cachePath || config.cacheDbPath) && config.storePath) {
    return await loadPersistentRiotNetwork({
      ...(config.cachePath ? { cachePath: config.cachePath } : {}),
      ...(config.cacheDbPath ? { cacheDbPath: config.cacheDbPath } : {}),
      storePath: config.storePath,
    })
  }

  return createDefaultNetwork()
}

export function runNetworkInputText(network: RiotNetwork, inputText: string): string {
  const commands = inputText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return `${runNetworkTranscript(network, commands).join("\n")}\n`
}

async function main(): Promise<void> {
  const network = await createNetworkFromRuntimeConfig(runtimeConfigFromEnv(process.env))
  output.write(runNetworkInputText(network, await Bun.stdin.text()))
}

if (import.meta.main) {
  await main()
}

function message(id: string, author: string, timestamp: string, content: string): MirroredGuild["channels"][number]["messages"][number] {
  return {
    id,
    author,
    timestamp,
    content,
    contentAvailable: true,
  }
}
