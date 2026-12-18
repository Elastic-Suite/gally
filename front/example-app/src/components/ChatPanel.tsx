'use client'

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import Link from './LocaleLink'
import Icon from './Icon'
import ProductCard from './ProductCard'
import { useCatalog } from '../contexts/CatalogContext'
import { useCart } from '../contexts/CartContext'
import { useProductsBySkus } from '../hooks/useProductsBySkus'
import { useChatPoc } from '../hooks/useChatPoc'
import type { ChatTurn } from '../hooks/useChatPoc'
import type { ICategoryNode } from '../sdk/catalogs'

// Side panel for the conversation search proof of concept. Off unless NEXT_PUBLIC_CHAT_POC=1.
// See front/example-app/docs/specs/feature-chat-panel-poc.md.
export const CHAT_POC_ENABLED = process.env.NEXT_PUBLIC_CHAT_POC === '1'

const ChatPanelContext = createContext<{
  open: boolean
  setOpen: (open: boolean) => void
}>({ open: false, setOpen: () => {} })

export function ChatPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const value = useMemo(() => ({ open, setOpen }), [open])
  return (
    <ChatPanelContext.Provider value={value}>
      {children}
    </ChatPanelContext.Provider>
  )
}

export function ChatToggle() {
  const { t } = useTranslation('common')
  const { open, setOpen } = useContext(ChatPanelContext)
  if (!CHAT_POC_ENABLED) return null
  return (
    <button
      type="button"
      className="chat-toggle"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      <Icon name="sparkles" standalone className="chat-toggle-icon" />
      <span>{t('chat.open')}</span>
    </button>
  )
}

function findCategory(
  nodes: ICategoryNode[],
  id: string
): ICategoryNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = node.children ? findCategory(node.children, id) : null
    if (found) return found
  }
  return null
}

// The page the shopper is on, from the URL: /<locale>/product/<sku> or /<locale>/category/<code>.
function usePageContext() {
  const pathname = usePathname()
  const { categories } = useCatalog()
  const [, , kind, code] = pathname.split('/')
  if (kind === 'product' && code) {
    const sku = decodeURIComponent(code)
    return { kind: 'product' as const, prefix: `[page: produit ${sku}]` }
  }
  if (kind === 'category' && code) {
    const id = decodeURIComponent(code)
    const name = findCategory(categories, id)?.name
    return {
      kind: 'category' as const,
      prefix: name
        ? `[page: catégorie ${id} "${name}"]`
        : `[page: catégorie ${id}]`,
    }
  }
  return { kind: 'other' as const, prefix: '' }
}

function TurnCards({ turn }: { turn: ChatTurn }) {
  const skus = useMemo(() => turn.cards.map((c) => c.sku), [turn.cards])
  const { products } = useProductsBySkus(skus)
  if (products.length === 0) return null
  const reasons = new Map(turn.cards.map((c) => [c.sku, c.reason]))
  return (
    <div className="chat-cards">
      {products.map((p) => (
        <div className="chat-card" key={String(p.sku)}>
          <ProductCard product={p} />
          {reasons.get(String(p.sku)) && (
            <p className="chat-card-reason">{reasons.get(String(p.sku))}</p>
          )}
        </div>
      ))}
    </div>
  )
}

export default function ChatPanel() {
  const { t } = useTranslation('common')
  const { open, setOpen } = useContext(ChatPanelContext)
  const { categories } = useCatalog()
  const { itemCount } = useCart()
  const { turns, busy, send, reset } = useChatPoc()
  const page = usePageContext()
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [turns])

  if (!CHAT_POC_ENABLED || !open) return null

  const submit = (
    message: string,
    filter?: { field: string; value: string } | null
  ) => {
    send(message, { filter, context: page.prefix })
    setText('')
  }
  const last = turns[turns.length - 1]

  return (
    <aside className="chat-panel" aria-label={t('chat.title')}>
      <div className="chat-panel-head">
        <h2 className="chat-panel-title">
          <Icon name="sparkles" standalone /> {t('chat.title')}
        </h2>
        {turns.length > 0 && (
          <button
            type="button"
            className="chat-panel-reset"
            onClick={reset}
            disabled={busy}
          >
            {t('chat.newConversation')}
          </button>
        )}
        <button
          type="button"
          className="chat-panel-close"
          onClick={() => setOpen(false)}
        >
          <Icon name="close" standalone />
          <span className="visually-hidden">{t('actions.close')}</span>
        </button>
      </div>

      <div className="chat-panel-list" ref={listRef} aria-live="polite">
        {turns.length === 0 && (
          <p className="chat-panel-intro">{t('chat.intro')}</p>
        )}
        {turns.map((turn) => (
          <div className="chat-turn" key={turn.id}>
            <p className="chat-bubble chat-bubble--user">{turn.userText}</p>
            <div className="chat-bubble chat-bubble--bot">
              {turn.status && <p className="chat-status">{turn.status}</p>}
              {turn.error && <p className="chat-error">{t('chat.error')}</p>}
              {turn.answer && <p className="chat-answer">{turn.answer}</p>}
              <TurnCards turn={turn} />
              {turn.done && (turn.categoryIds.length > 0 || itemCount > 0) && (
                <div className="chat-links">
                  {turn.categoryIds.map((id) => (
                    <Link
                      key={id}
                      href={`/category/${id}`}
                      className="chat-link"
                    >
                      {t('chat.seeCategory', {
                        name: findCategory(categories, id)?.name ?? id,
                      })}
                    </Link>
                  ))}
                  {itemCount > 0 && turn === last && (
                    <Link href="/cart" className="chat-link">
                      {t('chat.viewCart', { count: itemCount })}
                    </Link>
                  )}
                </div>
              )}
              {turn.question && turn === last && (
                <div className="chat-question">
                  <p>{turn.question.text}</p>
                  <div className="chat-options">
                    {turn.question.options.map((o) => (
                      <button
                        type="button"
                        key={`${o.label}-${o.value}`}
                        className="chat-option"
                        disabled={busy}
                        onClick={() =>
                          submit(
                            o.label,
                            o.value === null
                              ? null
                              : { field: turn.question!.field, value: o.value }
                          )
                        }
                      >
                        {o.label}
                        {o.count ? (
                          <span className="chat-option-count">{o.count}</span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {page.kind !== 'other' && !busy && (
        <div className="chat-suggestions">
          <button
            type="button"
            className="chat-option"
            onClick={() =>
              submit(
                t(
                  page.kind === 'product'
                    ? 'chat.aboutProduct'
                    : 'chat.helpCategory'
                )
              )
            }
          >
            {t(
              page.kind === 'product'
                ? 'chat.aboutProduct'
                : 'chat.helpCategory'
            )}
          </button>
        </div>
      )}

      <form
        className="chat-panel-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit(text)
        }}
      >
        <textarea
          ref={inputRef}
          className="chat-input"
          rows={2}
          maxLength={400}
          value={text}
          placeholder={t('chat.placeholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit(text)
            }
          }}
        />
        <button
          type="submit"
          className="btn-coral chat-send"
          disabled={busy || !text.trim()}
        >
          {busy ? t('chat.thinking') : t('chat.send')}
        </button>
      </form>
    </aside>
  )
}
