'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useCatalog } from '../contexts/CatalogContext'

// One conversation with the conversation server, through app/api/chat-poc/route.ts. The server streams
// server-sent events: status, search, products, answer, question, done, error.
// See front/example-app/docs/specs/feature-chat-panel-poc.md.

// next.config basePath: a raw fetch() does not add it, unlike <Link> and router.push.
const ENDPOINT = '/example/api/chat-poc'

export interface ChatOption {
  label: string
  value: string | null
  count?: number
}

export interface ChatQuestion {
  text: string
  field: string
  fieldLabel?: string
  options: ChatOption[]
}

export interface ChatCard {
  sku: string
  reason: string
}

export interface ChatTurn {
  id: number
  userText: string
  status: string
  answer: string
  cards: ChatCard[]
  question: ChatQuestion | null
  categoryIds: string[]
  error: string
  done: boolean
}

interface SendOptions {
  filter?: { field: string; value: string } | null
  context?: string
}

export function useChatPoc() {
  const { selectedLocalizedCatalog } = useCatalog()
  const catalog = selectedLocalizedCatalog?.code ?? ''
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [busy, setBusy] = useState(false)
  const conversationId = useRef<string | null>(null)
  const nextId = useRef(1)

  // A conversation is bound to one catalog: a catalog switch starts over.
  const [catalogShown, setCatalogShown] = useState(catalog)
  if (catalogShown !== catalog) {
    setCatalogShown(catalog)
    setTurns([])
  }
  useEffect(() => {
    conversationId.current = null
  }, [catalog])

  const reset = useCallback(() => {
    conversationId.current = null
    setTurns([])
  }, [])

  const send = useCallback(
    async (text: string, { filter = null, context = '' }: SendOptions = {}) => {
      const userText = text.trim()
      if (!userText || busy || !catalog) return
      const id = nextId.current++
      const update = (
        patch: Partial<ChatTurn> | ((t: ChatTurn) => Partial<ChatTurn>)
      ) =>
        setTurns((prev) =>
          prev.map((t) =>
            t.id === id
              ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) }
              : t
          )
        )
      setTurns((prev) => [
        ...prev,
        {
          id,
          userText,
          status: '',
          answer: '',
          cards: [],
          question: null,
          categoryIds: [],
          error: '',
          done: false,
        },
      ])
      setBusy(true)
      try {
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            catalog,
            conversationId: conversationId.current,
            message: context ? `${context} ${userText}` : userText,
            filter,
          }),
        })
        if (!res.ok || !res.body) throw new Error(String(res.status))
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let cut
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, cut)
            buffer = buffer.slice(cut + 2)
            const event = /^event: (.*)$/m.exec(frame)?.[1]
            const raw = /^data: (.*)$/m.exec(frame)?.[1]
            if (!event || raw === undefined) continue
            let data: any
            try {
              data = JSON.parse(raw)
            } catch {
              continue
            }
            if (event === 'status') update({ status: data?.text ?? '' })
            else if (event === 'search') {
              const cat = data?.filters?.category_id
              if (typeof cat === 'string')
                update((t) => ({
                  categoryIds: t.categoryIds.includes(cat)
                    ? t.categoryIds
                    : [...t.categoryIds, cat],
                }))
            } else if (event === 'products')
              update({
                cards: (Array.isArray(data) ? data : [])
                  .filter((c: any) => c?.sku)
                  .map((c: any) => ({
                    sku: String(c.sku),
                    reason: c.reason ?? '',
                  })),
              })
            else if (event === 'answer') update({ answer: data?.text ?? '' })
            else if (event === 'question') update({ question: data ?? null })
            else if (event === 'error') update({ status: data?.message ?? '' })
            else if (event === 'done') {
              if (data?.conversationId)
                conversationId.current = data.conversationId
              update({ done: true, status: '' })
            }
          }
        }
        update({ done: true, status: '' })
      } catch (e) {
        update({
          done: true,
          status: '',
          error: e instanceof Error ? e.message : 'error',
        })
      } finally {
        setBusy(false)
      }
    },
    [busy, catalog]
  )

  return { turns, busy, send, reset }
}
