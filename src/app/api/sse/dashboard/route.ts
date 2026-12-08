// T051: GET /api/sse/dashboard — SSE stream for real-time dashboard updates
import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireSession } from '@/lib/session-guard';
import { ensureInit } from '@/lib/ensure-init';
import { SseManager } from '@/lib/sse';

export const dynamic = 'force-dynamic';

export async function GET(request?: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  await ensureInit();
  const clientId = uuidv4();
  const sseManager = SseManager.getInstance();
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    sseManager.removeClient(clientId);
  };

  const stream = new ReadableStream({
    start(controller) {
      sseManager.addClient(clientId, controller);
      request?.signal?.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      });

      // Send initial connection event
      const encoder = new TextEncoder();
      controller.enqueue(
        encoder.encode(`event: connected\ndata: ${JSON.stringify({ clientId })}\n\n`),
      );
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
