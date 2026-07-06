import { createInterface } from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"
import {
  createPacketSession,
  createRiotPacketService,
  type RiotPacketService,
  sampleReadonlyGuild,
} from "./packet-service"

export function runPacketTranscript(service: RiotPacketService, commands: string[]): string[] {
  const session = createPacketSession(service)
  const lines = [`OMNIDAT PACKET CLEARING CONNECTED ${service.guild.x121Address}`]

  for (const command of commands) {
    lines.push(...session.handle(command))
  }

  return lines
}

export function runPacketInputText(service: RiotPacketService, inputText: string): string {
  const commands = inputText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return `${runPacketTranscript(service, commands).join("\n")}\n`
}

async function main(): Promise<void> {
  const service = createRiotPacketService(sampleReadonlyGuild)
  const session = createPacketSession(service)

  if (!input.isTTY) {
    output.write(runPacketInputText(service, await Bun.stdin.text()))
    return
  }

  const readline = createInterface({ input, output })

  output.write(`OMNIDAT PACKET CLEARING CONNECTED ${service.guild.x121Address}\n`)
  output.write("TYPE HELP FOR RIOT DISCORD READONLY BRIDGE\n")

  for (;;) {
    const command = await readline.question("> ")
    const response = session.handle(command)
    output.write(`${response.join("\n")}\n`)

    if (response.some((line) => line.startsWith("CLR "))) {
      readline.close()
      return
    }
  }
}

if (import.meta.main) {
  await main()
}
