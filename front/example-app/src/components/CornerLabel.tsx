'use client'

import { useTranslation } from 'react-i18next'

// The corner label: the sustainability mark for `pap_is_eco` products on the paper shop
// (docs/specs/feature-eco-badge.md) and the leather label for `fsh_is_leather` products on the
// fashion shop (docs/specs/feature-leather-label.md). No shop sets both flags.
//
// Deliberately NOT one of getProductBadges()'s entries. A card draws exactly one badge, and 23 of
// papershop's 104 eco products already win that slot with a sale or new pill; a fourth badge would
// go missing from the very listing this label exists to explain. So it anchors to the opposite
// corner and never competes.
//
// Text, no glyph - the same shape as the sale, new and material pills. The colour classifies and
// the word names; the longer wording is the tooltip, so the pill can be terse without being vague.
//
// Shared by the card and the product page on purpose: two copies of this is how the two surfaces
// start disagreeing about what a labelled product looks like.
export type CornerLabelKind = 'eco' | 'leather'

export default function CornerLabel({ kind }: { kind: CornerLabelKind }) {
  const { t } = useTranslation('product')

  return (
    <div className="product-card-badges product-card-badges--corner">
      {/* The visible word is the accessible name; `title` only elaborates on it. No aria-label -
          one that disagreed with the text would be worse than none. */}
      <span
        className={`product-card-badge product-card-badge--${kind}`}
        title={t(`card.${kind}`)}
      >
        {t(`card.${kind}Short`)}
      </span>
    </div>
  )
}
