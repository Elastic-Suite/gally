// Forwards a chat turn to the Gally conversation endpoint and streams its answer back unchanged.
// CHAT_STREAM_URL is the full stream URL (http://router/api/conversation/stream). Off when unset (.env.local).
// See front/example-app/docs/specs/feature-chat-panel-poc.md.
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 100_000

export async function POST(request: Request) {
  const target = process.env.CHAT_STREAM_URL
  if (!target) return new Response('Not found', { status: 404 })

  const body = await request.text()
  if (body.length > MAX_BODY_BYTES)
    return Response.json({ error: 'request too large' }, { status: 413 })

  let upstream: Response
  try {
    upstream = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: request.signal,
    })
  } catch {
    return Response.json({ error: 'chat server unreachable' }, { status: 502 })
  }

  // Varnish in front of the app cuts a response that is silent for 2 s
  // (docker/varnish/default.vcl.template, between_bytes_timeout), and a turn is silent while
  // the model thinks. An SSE comment line every second keeps it open; clients ignore it.
  const source = upstream.body
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setInterval> | undefined
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      timer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'))
        } catch {
          clearInterval(timer)
        }
      }, 1000)
      try {
        if (source) {
          const reader = source.getReader()
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            controller.enqueue(value)
          }
        }
        controller.close()
      } catch (e) {
        controller.error(e)
      } finally {
        clearInterval(timer)
      }
    },
    cancel() {
      clearInterval(timer)
      source?.cancel().catch(() => {})
    },
  })

  return new Response(stream, {
    status: upstream.status,
    headers: {
      'Content-Type':
        upstream.headers.get('Content-Type') ??
        'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  })
}
