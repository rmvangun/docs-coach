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

// Gives a file name for a draft of `path`: the path with each run of
// characters that are not letters or digits changed to `-`.
export const draftName = (path: string): string =>
  path.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(-120) || 'draft'
