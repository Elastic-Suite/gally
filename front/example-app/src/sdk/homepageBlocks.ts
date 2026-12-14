// Homepage hero and promo cards per sample shop, keyed by catalog code. Only what does not
// translate lives here - product photo paths (relative to the media base, resolved with
// mediaUrl()) and category ids, which belong to the catalog and so serve all three languages.
// The text is in category.json under homepage.blocks.<catalog>.<key>.
// A catalog with no entry keeps the plain text hero. See docs/specs/feature-homepage-blocks.md.

export interface PromoCard {
  key: string // text under homepage.blocks.<catalog>.cards.<key>
  image: string
  categoryId: string
}

export interface HomepageBlocks {
  heroImages: string[]
  cards: PromoCard[]
}

export const HOMEPAGE_BLOCKS: Record<string, HomepageBlocks> = {
  fashion: {
    heroImages: [
      '/fashion/f/s/fsh-fro-rs-003.jpg',
      '/fashion/f/s/fsh-fro-rs-002.jpg',
      '/fashion/f/s/fsh-fro-rl-008.jpg',
    ],
    cards: [
      {
        key: 'bags',
        image: '/fashion/f/s/fsh-mab-bg-007.jpg',
        categoryId: 'cat_fsh_50',
      },
      {
        key: 'shoes',
        image: '/fashion/f/s/fsh-cha-mu-006.jpg',
        categoryId: 'cat_fsh_44',
      },
    ],
  },
  toolbox: {
    heroImages: [
      '/toolbox/t/b/tbx-elp-po-001.jpg',
      '/toolbox/t/b/tbx-elp-po-002.jpg',
      '/toolbox/t/b/tbx-elp-po-004.jpg',
    ],
    cards: [
      {
        key: 'handTools',
        image: '/toolbox/t/b/tbx-oam-cl-001.jpg',
        categoryId: 'cat_tbx_2',
      },
      {
        key: 'smartHome',
        image: '/toolbox/t/b/tbx-ele-dm-005.jpg',
        categoryId: 'cat_tbx_47',
      },
    ],
  },
  papershop: {
    heroImages: [
      '/papershop/p/a/pap-pap-plu-002.jpg',
      '/papershop/p/a/pap-pap-enc-004.jpg',
      '/papershop/p/a/pap-pap-age-003.jpg',
    ],
    cards: [
      {
        key: 'artBooks',
        image: '/papershop/p/a/pap-liv-art-005.jpg',
        categoryId: 'cat_pap_36',
      },
      {
        key: 'deskLamps',
        image: '/papershop/p/a/pap-mob-lam-006.jpg',
        categoryId: 'cat_pap_50',
      },
    ],
  },
}
