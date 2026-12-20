// The addresses of the files that the page loads on demand. The server
// accepts a request only with the token, and an `import()` of a bare path
// carries no query, so the page builds each address with the token.

export type Asset = 'mermaid.js' | 'dictionary.js'

export const assetUrl = (name: Asset, search: string = typeof location === 'undefined' ? '' : location.search): string => {
  const token = new URLSearchParams(search).get('t') ?? ''
  return `/${name}?t=${encodeURIComponent(token)}`
}

// Loads one built chunk as a module. The address is not a literal, so the
// build leaves the call as it is.
export const importAsset = (name: Asset): Promise<unknown> => import(/* @vite-ignore */ assetUrl(name))
