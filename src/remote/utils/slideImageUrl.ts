/**
 * Translates Electron's `cscreen-media://deck/<deckId>/<index>` URLs into
 * authenticated LAN HTTP URLs that mobile Safari/Chrome can display.
 */
export function resolveRemoteSlideImageUrl(
  imageUrl: string | undefined,
  token: string | null
): string | null {
  if (!imageUrl) return null
  const deckMatch = /^cscreen-media:\/\/deck\/([^/]+)\/(\d+)$/.exec(imageUrl)
  if (deckMatch) {
    const deckId = deckMatch[1]!
    const index = deckMatch[2]!
    const suffix = token ? `?token=${encodeURIComponent(token)}` : ''
    return `/api/decks/${deckId}/slides/${index}${suffix}`
  }
  return imageUrl
}
