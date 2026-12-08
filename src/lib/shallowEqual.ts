/** One-level-deep equality for plain objects/arrays (nested objects compared by key). */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!Object.is(a[i], b[i]) && !shallowEqualPlain(a[i], b[i])) return false
    }
    return true
  }

  return shallowEqualPlain(a, b)
}

function shallowEqualPlain(a: object, b: object): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  const bRec = b as Record<string, unknown>
  const aRec = a as Record<string, unknown>
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false
    if (!Object.is(aRec[key], bRec[key])) return false
  }
  return true
}
