// The look of each sample shop, keyed by catalog code (not the localized code: all languages of
// a shop share it). The colours themselves live in src/styles.css under [data-mood='<mood>'].
// A catalog with no entry gets no mood and keeps the default look, so a client catalog the app
// has never heard of still renders correctly. Two catalogs can share a mood.
// See docs/specs/feature-catalog-mood.md.

export type Mood = 'boutique' | 'workshop' | 'paper'

export const CATALOG_MOODS: Record<string, Mood> = {
  fashion: 'boutique',
  toolbox: 'workshop',
  papershop: 'paper',
}

// The title font each mood sets as --font-display, loaded only on the shops that use it.
// Weights as the catalog-moods mockup loaded them: each mood's heading and button weights.
const MOOD_FONTS: Record<Mood, string> = {
  boutique:
    'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600&display=swap',
  workshop:
    'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&display=swap',
  paper:
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..700&display=swap',
}

export function getCatalogMood(catalogCode: string): Mood | undefined {
  return CATALOG_MOODS[catalogCode]
}

export function getMoodFontUrl(mood: Mood | undefined): string | undefined {
  return mood ? MOOD_FONTS[mood] : undefined
}
