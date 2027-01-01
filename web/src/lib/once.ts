const ids = new Map<string, string>()

/** Saves with the same ID on every try, so a tap that is repeated after a lost answer never counts twice. */
export async function once<T>(name: string, save: (id: string) => Promise<T>): Promise<T> {
  const id = ids.get(name) ?? crypto.randomUUID()
  ids.set(name, id)
  const answer = await save(id)
  ids.delete(name)
  return answer
}
