/** Splits template text around its {{1}} / {{name}} placeholders. */
export function splitVariables(text: string): { text: string; variable: boolean }[] {
  return text
    .split(/(\{\{[^{}]+\}\})/)
    .filter(Boolean)
    .map((part) => ({ text: part, variable: part.startsWith('{{') && part.endsWith('}}') }))
}

/** One card per template name: the translations together, in the list's order. */
export function groupByName<T extends { name: string }>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.name)
    if (group) group.push(row)
    else groups.set(row.name, [row])
  }
  return [...groups.values()]
}

/** A free name for a copy: welcome → welcome_copy → welcome_copy_2. */
export function copyName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  // Meta's limit is 512 characters; leave room for the suffix.
  const base = `${name.slice(0, 500)}_copy`
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}_${n}`)) n += 1
  return `${base}_${n}`
}
