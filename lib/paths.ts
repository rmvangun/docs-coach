// Path helpers for the hooks module, which has no Node `path` module.
// They work on POSIX paths only.

// Gives the absolute, normal form of `path`. A relative path starts at
// `base`. A leading `~` is `home`.
export const resolvePath = (base: string, path: string, home: string): string => {
  let full = path
  if (full === '~' || full.startsWith('~/')) full = home + full.slice(1)
  else if (!full.startsWith('/')) full = `${base}/${full}`
  const parts: string[] = []
  for (const part of full.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

// True when `path` is `folder` or is under it. Both are absolute and
// normal.
export const isUnder = (path: string, folder: string): boolean => {
  const root = folder.endsWith('/') ? folder.slice(0, -1) : folder
  return path === root || path.startsWith(`${root}/`)
}

// Gives a file name for a draft of `path`: the last 120 characters of
// the path, with each run of characters that are not letters or digits
// changed to `-`, then a hash of the full path. The hash keeps two paths
// that give the same characters, such as `/a/b-c.md` and `/a-b/c.md`,
// apart.
export const draftName = (path: string): string => {
  const readable = path.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(-120)
  return `${readable || 'draft'}-${hashText(path)}`
}

// Gives the 32-bit FNV-1a hash of `text` as eight hex digits.
export const hashText = (text: string): string => {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

// The part of `$.fs` that `realPathOf` uses.
export type Look = {
  stat: (path: string, options: { resolve: boolean }) => Promise<{ realPath?: string }>
  exists: (path: string) => Promise<boolean>
}

// Gives where `abs` lands with each symbolic link followed, or undefined
// when the file system does not tell. `abs` is absolute and normal. A
// path that does not exist lands under the nearest folder above it that
// exists. A path that exists but does not resolve, or that a hook
// refuses, gives undefined, and a caller MUST then refuse it.
export const realPathOf = async (look: Look, abs: string): Promise<string | undefined> => {
  let head = abs
  let tail = ''
  for (;;) {
    const stat = await look.stat(head, { resolve: true }).catch(() => undefined)
    if (stat !== undefined) {
      if (stat.realPath === undefined) return undefined
      if (tail === '') return stat.realPath
      return `${stat.realPath.replace(/\/+$/, '')}/${tail}`
    }
    if (head === '/' || (await look.exists(head).catch(() => true))) return undefined
    const cut = head.lastIndexOf('/')
    const name = head.slice(cut + 1)
    tail = tail === '' ? name : `${name}/${tail}`
    head = cut <= 0 ? '/' : head.slice(0, cut)
  }
}
