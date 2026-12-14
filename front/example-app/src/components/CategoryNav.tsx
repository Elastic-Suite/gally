'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import Link from './LocaleLink'
import { useCatalog } from '../contexts/CatalogContext'
import { ICategoryNode } from '../sdk/catalogs'
import { findTrail } from '../sdk/categoryTree'

// No activeCode prop: this renders from the Header, in the app shell, above every route
// segment - so no [code] reaches it as a prop. Reading the route directly keeps it correct on
// every page, the ones with no active category included.
export default function CategoryNav() {
  const { categories } = useCatalog()
  const params = useParams()
  const activeCode = Array.isArray(params.code) ? params.code[0] : params.code

  // The whole ancestor chain, not just the active id: a top-level item has to light up while
  // one of its subcategories is being viewed, and the active row inside a submenu can sit at
  // any depth. Same function the route guard and the JSON-LD breadcrumb use.
  const trail = useMemo(
    () =>
      new Set(
        (activeCode ? findTrail(categories, activeCode) : null)?.map((n) =>
          String(n.id)
        )
      ),
    [categories, activeCode]
  )

  if (categories.length === 0) return null

  return (
    <nav className="category-nav">
      <ul className="category-nav-list">
        {categories.map((cat) => (
          <CategoryItem
            key={cat.id}
            cat={cat}
            activeCode={activeCode}
            trail={trail}
          />
        ))}
      </ul>
    </nav>
  )
}

// `active` is the category being viewed, `in-trail` an ancestor of it — same pill, and the
// active one is bolder. Both read from the trail so depth never matters.
function linkClass(
  id: string,
  activeCode: string | undefined,
  trail: Set<string>
): string {
  if (activeCode === id) return 'active'
  return trail.has(id) ? 'in-trail' : ''
}

function CategoryItem({
  cat,
  activeCode,
  trail,
}: {
  cat: ICategoryNode
  activeCode?: string
  trail: Set<string>
}) {
  const { t } = useTranslation('common')
  const [open, setOpen] = useState(false)
  const hasChildren = cat.children && cat.children.length > 0

  // Hover handled on the <li>, not on the <a> and the <ul> separately: the flyout is a DOM
  // descendant of the item, so mouseleave does not fire while the pointer moves into the menu.
  // The flyout hangs directly off this item (`top: 100%`) and therefore paints over the nav row
  // underneath when the bar has wrapped — that is deliberate, see the spec.
  return (
    <li
      className={`category-nav-item${hasChildren ? ' has-children' : ''}`}
      onMouseEnter={() => hasChildren && setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <Link
        href={`/category/${cat.id}`}
        className={linkClass(cat.id, activeCode, trail)}
        aria-current={activeCode === cat.id ? 'page' : undefined}
      >
        {/* No count on the top row: it reads as plain navigation in the header now. The
            submenu below keeps its counts. */}
        {cat.name}
      </Link>
      {hasChildren && open && (
        <Submenu
          cat={cat}
          activeCode={activeCode}
          trail={trail}
          seeAll={t('nav.seeAll', { name: cat.name })}
        />
      )}
    </li>
  )
}

// While a third-level panel is open, hovering another row switches to it only after this
// delay. A pointer heading diagonally for the open panel crosses other rows on the way; if it
// reaches the panel within the delay, the switch is cancelled and the panel stays.
const SWITCH_DELAY_MS = 150

// The dropdown. One third-level panel at a time, held here rather than on CSS :hover: with a
// CSS close delay the old panel lingered under the new one while the pointer moved down the list.
// Mounted only while the top item is hovered, so the open row resets each time it closes.
function Submenu({
  cat,
  activeCode,
  trail,
  seeAll,
}: {
  cat: ICategoryNode
  activeCode?: string
  trail: Set<string>
  seeAll: string
}) {
  const [openRow, setOpenRow] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => cancel, [])

  // Nothing open yet, or back on the open row: act now. Otherwise switch after the delay.
  const enter = (id: string) => {
    cancel()
    if (openRow === null || openRow === id) setOpenRow(id)
    else timer.current = setTimeout(() => setOpenRow(id), SWITCH_DELAY_MS)
  }
  // Keyboard focus never waits.
  const focus = (id: string) => {
    cancel()
    setOpenRow(id)
  }

  return (
    <ul className="category-nav-submenu">
      {cat.children!.map((child) => (
        <SubmenuItem
          key={child.id}
          cat={child}
          activeCode={activeCode}
          trail={trail}
          open={openRow === child.id}
          onEnter={() => enter(child.id)}
          onLeave={cancel}
          onFocus={() => focus(child.id)}
        />
      ))}
      <li
        className="category-nav-see-all"
        onMouseEnter={() => enter('')}
        onMouseLeave={cancel}
        onFocus={() => focus('')}
      >
        <Link href={`/category/${cat.id}`}>
          {seeAll}
          <Count cat={cat} />
        </Link>
      </li>
    </ul>
  )
}

// A row of the dropdown, with its children in a second panel beside it while it is the open row.
// The panel is a descendant of this <li> (and of the top <li>), so moving into it fires no
// mouseleave on either. It sits flush with the dropdown (styles.css): a gap would lose it mid-move.
function SubmenuItem({
  cat,
  activeCode,
  trail,
  open,
  onEnter,
  onLeave,
  onFocus,
}: {
  cat: ICategoryNode
  activeCode?: string
  trail: Set<string>
  open: boolean
  onEnter: () => void
  onLeave: () => void
  onFocus: () => void
}) {
  const hasChildren = cat.children && cat.children.length > 0
  const className =
    [hasChildren && 'has-children', hasChildren && open && 'open']
      .filter(Boolean)
      .join(' ') || undefined
  return (
    <li
      className={className}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onFocus}
    >
      <Link
        href={`/category/${cat.id}`}
        className={linkClass(cat.id, activeCode, trail)}
        aria-current={activeCode === cat.id ? 'page' : undefined}
        aria-expanded={hasChildren ? open : undefined}
      >
        {cat.name}
        <Count cat={cat} />
      </Link>
      {hasChildren && open && (
        <ul className="category-nav-submenu category-nav-submenu-nested">
          {cat.children!.map((child) => (
            <li key={child.id}>
              <Link
                href={`/category/${child.id}`}
                className={linkClass(child.id, activeCode, trail)}
                aria-current={activeCode === child.id ? 'page' : undefined}
              >
                {child.name}
                <Count cat={child} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

// No count for a virtual category: the tree's count is always 0 for one.
function Count({ cat }: { cat: ICategoryNode }) {
  if (cat.isVirtual) return null
  return (
    <>
      {' '}
      <span style={{ opacity: 0.5, fontSize: '0.8em' }}>({cat.count})</span>
    </>
  )
}
