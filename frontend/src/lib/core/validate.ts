import { isAxisKey, isHalfAxisKey, keyId, keyRefEquals } from './keys'
import { NO_DEVICE, type BindingsDoc, type ButtonBinding, type KeyRef } from './types'
import { parseXml } from './xml'

const XML_NAME = /^[A-Za-z_][A-Za-z0-9_.\-]*$/

function checkRef(where: string, k: KeyRef, problems: string[]) {
  if (!k.device || k.device === NO_DEVICE) problems.push(`${where}: has key "${k.key}" but no device`)
  if (!k.key) problems.push(`${where}: device ${k.device} has no key`)
}

/**
 * Problems that would make the game reject or misread the file. Empty array = fine.
 * Messages are plain English and start with the action name.
 */
export function validateDoc(doc: BindingsDoc): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const name of doc.order) {
    if (seen.has(name)) problems.push(`${name}: listed twice in order`)
    seen.add(name)
    if (!doc.actions[name]) problems.push(`${name}: in order but has no state`)
  }
  for (const name of Object.keys(doc.actions)) {
    if (!seen.has(name)) problems.push(`${name}: has state but is missing from order`)
    const st = doc.actions[name]
    if (st.name !== name) problems.push(`${name}: state is named "${st.name}"`)
    if (!XML_NAME.test(name)) problems.push(`${name}: not a valid element name`)
    if (st.kind === 'axis') {
      if (st.binding) {
        checkRef(`${name} axis`, st.binding, problems)
        if (st.binding.key && !isAxisKey(st.binding.key)) {
          problems.push(
            `${name}: axis action bound to ${isHalfAxisKey(st.binding.key) ? 'half-axis' : 'button'} key ${st.binding.key}`,
          )
        }
      }
      if (!Number.isFinite(st.deadzone) || st.deadzone < 0 || st.deadzone > 1) {
        problems.push(`${name}: deadzone ${st.deadzone} is outside 0..1`)
      }
    } else if (st.kind === 'button') {
      for (const slot of ['primary', 'secondary'] as const) {
        const b: ButtonBinding | null = st[slot]
        if (!b) continue
        const where = `${name} ${slot}`
        checkRef(where, b, problems)
        if (isAxisKey(b.key)) problems.push(`${where}: button action bound to full axis ${b.key} (use Pos_/Neg_)`)
        const mods = new Set<string>()
        for (const m of b.modifiers) {
          checkRef(`${where} modifier`, m, problems)
          if (keyRefEquals(m, b)) problems.push(`${where}: ${b.key} is its own modifier`)
          if (isAxisKey(m.key)) problems.push(`${where}: modifier ${m.key} is a full axis`)
          if (mods.has(keyId(m))) problems.push(`${where}: modifier ${m.key} listed twice`)
          mods.add(keyId(m))
        }
      }
    }
  }
  return problems
}

/** Cheap well-formedness check before writing. null when OK, else a message with line/column. */
export function validateXml(xml: string): string | null {
  try {
    const d = parseXml(xml)
    if (d.root.name !== 'Root') return `Root element is <${d.root.name}>, expected <Root>`
    return null
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}
