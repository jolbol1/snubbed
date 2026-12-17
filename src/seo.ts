import { SHOWS, type PublicPuzzle } from './game/rules'

export const origin = 'https://snubbed.onbetterstack.com'
export const gameDescription = 'Play free daily film and TV trivia. Name every nominee in an Oscars, Emmys or Golden Globes category, then pick the winner. A new game opens at midnight.'
export const puzzlePath = (date: string) => '/play/' + date

export function puzzleTitle(p: PublicPuzzle) {
  return `${p.year} ${SHOWS[p.show].name} · ${p.category}`
}

export function challenge(p: PublicPuzzle) {
  return `Can you name all ${p.rows.length} nominees and pick the winner?`
}

const site = {
  '@type': 'WebSite',
  '@id': origin + '/#site',
  name: 'Snubbed',
  alternateName: 'Snubbed Game',
  url: origin + '/',
  inLanguage: 'en',
}

export function pageHead(page: 'home' | 'archive' | PublicPuzzle) {
  const puzzle = typeof page === 'object' ? page : undefined
  const archive = page === 'archive'
  const url = origin + (puzzle ? puzzlePath(puzzle.date) : archive ? '/archive' : '/')
  const title = puzzle ? `${puzzleTitle(puzzle)} | Snubbed #${puzzle.number}`
    : archive ? 'Game archive | Snubbed film and TV trivia' : 'Snubbed | Daily film and TV awards trivia'
  const description = puzzle ? `${challenge(puzzle)} Play ${puzzleTitle(puzzle)} in Snubbed #${puzzle.number}. You have 10 misses to complete the ballot.`
    : archive ? 'Catch up on past Snubbed games. Choose an Oscars, Golden Globes or Emmys category, find the nominees and call the winner.' : gameDescription
  const image = origin + '/og/' + (puzzle?.date ?? page) + '.jpg?v=' + import.meta.env.SNUBBED_CARD_VERSION
  const alt = puzzle ? `Snubbed ticket #${puzzle.number} for ${puzzleTitle(puzzle)}. ${challenge(puzzle)}`
    : archive ? 'Snubbed game archive ticket' : 'Snubbed, the daily awards game. Name the nominees. Pick the winner.'
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [site, {
      '@type': archive ? 'CollectionPage' : 'WebPage', '@id': url + '#page', url, name: title, description, image,
      isPartOf: { '@id': site['@id'] },
      ...(!archive && { mainEntity: {
        '@type': 'Game', name: puzzle ? title : 'Snubbed', url, description, image,
        genre: 'Trivia', inLanguage: 'en', isAccessibleForFree: true,
        ...(puzzle && { datePublished: puzzle.date }),
      } }),
    }],
  }
  return {
    links: [{ rel: 'canonical', href: url }],
    meta: [
      { title },
      { name: 'description', content: description },
      { name: 'robots', content: 'index, follow, max-image-preview:large' },
      { property: 'og:site_name', content: site.name },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:type', content: 'image/jpeg' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: alt },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: alt },
      { 'script:ld+json': graph },
    ],
  }
}
