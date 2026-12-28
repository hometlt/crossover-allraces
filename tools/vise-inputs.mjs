// ViseAI plays the PvP 2 computers. Its mods are generated from crossover-library for every build:
// ViseAIData holds the profile schema the race mods depend on, ViseAI holds the scripts.
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const OPTIONS = new Map([['ViseAIData.SC2Mod', '--vise-data'], ['ViseAI.SC2Mod', '--vise']])

export function generateViseMods(install, modkit, folder, names = [...OPTIONS.keys()]) {
  const generator = path.join(install, 'Mods', 'crossover-library', 'tools', 'ai', 'mods', 'make-ai-switch.mjs')
  const env = { ...process.env, MODKIT_ROOT: modkit, MODKITX_SC2_ROOT: install }
  for (const name of names)
    execFileSync(process.execPath, [generator, folder, OPTIONS.get(name)], { stdio: 'inherit', env })
  return names
}
