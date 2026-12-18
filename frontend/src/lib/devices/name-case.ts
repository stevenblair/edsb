// Hardware names in sentence case: "Rapid-fire pull", "A4 hat up". Only a plain capitalised word
// after the first is lowered; printed legends (LAUNCH BAR, INCR), names with digits (En1, A1) and
// short codes (TDC, POV) stay as they are.

/** "Rapid-fire Pull" -> "Rapid-fire pull"; "LDG GEAR UP" and "Base En1 Up" -> "Base En1 up". */
export function nameCase(name: string): string {
  return name
    .split(' ')
    .map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w))
    .join(' ')
}

/** Every name of a button-name table in sentence case. */
export function nameCaseAll(names: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(names).map(([k, v]) => [k, nameCase(v)]))
}
