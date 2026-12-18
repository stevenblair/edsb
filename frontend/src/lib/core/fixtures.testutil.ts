// Test-only helper: read fixture files with node:fs without needing @types/node.
// Paths are relative to this file. Never writes anything.
interface MiniFs {
  readFileSync(p: URL, enc: 'utf8'): string
  existsSync(p: URL): boolean
}
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }).process.getBuiltinModule(
  'node:fs',
) as MiniFs

const repo = new URL('../../../../', import.meta.url)

export function fixturePath(rel: string): URL {
  return new URL(rel, repo)
}

export function readFixture(rel: string): string {
  return fs.readFileSync(fixturePath(rel), 'utf8')
}

export function fixtureExists(rel: string): boolean {
  return fs.existsSync(fixturePath(rel))
}
