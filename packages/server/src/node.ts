import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { LoomHandler } from './handler';

type BodyOverride = Uint8Array | string | undefined;

const HOP_HEADERS = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'expect']);

/**
 * Stops feeding the body stream and lets Node discard the rest of the request.
 * Called once the handler has answered: a body it chose not to read (refused
 * before reading, or over the size limit) would otherwise sit unread and stall
 * the next request on the same connection.
 */
const releases = new WeakMap<IncomingMessage, () => void>();

/**
 * The request body as a web stream. Unlike `Readable.toWeb`, cancelling it does
 * not destroy the socket: the handler cancels when a body is over the size
 * limit, and the 413 response still has to reach the client.
 */
function bodyStream(req: IncomingMessage): ReadableStream<Uint8Array> {
  let finished = false;
  releases.set(req, () => {
    if (finished) return;
    detach();
    req.resume();
  });
  let onData: (chunk: Buffer) => void = () => undefined;
  let onEnd: () => void = () => undefined;
  let onError: (error: unknown) => void = () => undefined;
  const detach = () => {
    finished = true;
    req.off('data', onData);
    req.off('end', onEnd);
    req.off('error', onError);
    req.off('close', onEnd);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      onData = (chunk) => {
        if (finished) return;
        controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
        if ((controller.desiredSize ?? 0) <= 0) req.pause();
      };
      onEnd = () => {
        if (finished) return;
        const complete = req.complete;
        detach();
        if (complete) controller.close();
        else controller.error(new Error('The request was aborted.'));
      };
      onError = (error) => {
        if (finished) return;
        detach();
        controller.error(error);
      };
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('error', onError);
      req.on('close', onEnd);
      req.pause();
    },
    pull() {
      if (!finished) req.resume();
    },
    cancel() {
      detach();
      // Let Node discard whatever is still arriving once the response is out.
      req.resume();
    },
  });
}

function toFetchRequest(req: IncomingMessage, path: string, override?: { body: BodyOverride }): Request {
  const encrypted = (req.socket as { encrypted?: boolean } | undefined)?.encrypted === true;
  const rawHost = typeof req.headers.host === 'string' && /^[A-Za-z0-9.\-_[\]:]+$/.test(req.headers.host) ? req.headers.host : 'localhost';
  // Joined as text on purpose: resolving the path against a base would let `//host/…` replace the host.
  let url: URL;
  const safePath = path.startsWith('/') ? path : '/';
  try {
    url = new URL(`${encrypted ? 'https' : 'http'}://${rawHost}${safePath}`);
  } catch {
    url = new URL(`http://localhost${safePath}`);
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || name.startsWith(':') || HOP_HEADERS.has(name)) continue;
    if (override && name === 'content-length') continue;
    try {
      if (Array.isArray(value)) for (const item of value) headers.append(name, item);
      else headers.set(name, String(value));
    } catch {
      // Header the Fetch API refuses; the handler does not need it.
    }
  }

  const method = (req.method ?? 'GET').toUpperCase();
  const init: RequestInit & { duplex?: 'half' } = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    if (override) {
      if (override.body !== undefined) init.body = override.body as BodyInit;
    } else {
      init.body = bodyStream(req);
      init.duplex = 'half';
    }
  }
  return new Request(url, init);
}

async function sendResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  if (!response.body) {
    res.end();
    return;
  }
  await pipeline(Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream), res);
}

function sendFailure(res: ServerResponse): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.statusCode = 500;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify({ error: { code: 'internal', message: 'Something went wrong.' } }));
}

/**
 * For `http.createServer`. The handler sees the full path, so give
 * `createLoomHandler` a `basePath` when the routes are not at the root.
 */
export function toNodeListener(handler: LoomHandler): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void (async () => {
      try {
        const response = await handler(toFetchRequest(req, req.url ?? '/'));
        releases.get(req)?.();
        await sendResponse(res, response);
      } catch {
        releases.get(req)?.();
        sendFailure(res);
      }
    })();
  };
}

/** The parts of an Express request this adapter uses, so the package does not depend on Express. */
export type ExpressLikeRequest = IncomingMessage & { body?: unknown };

/**
 * Express middleware. Mount it with a path: `app.use('/api/loom', toExpress(handler))`
 * and leave the handler's `basePath` unset, because Express strips the mount
 * path from `req.url`.
 *
 * Works with or without a body parser in front of it. When a parser such as
 * `express.json()` has already read the body, the parsed value is used and
 * that parser's size limit is the one that applies (the handler's limit still
 * applies on top). Uploads must reach it unparsed, so do not put a multipart
 * parser in front.
 */
export function toExpress(
  handler: LoomHandler,
): (req: ExpressLikeRequest, res: ServerResponse, next?: (error?: unknown) => void) => void {
  return (req, res) => {
    void (async () => {
      try {
        let override: { body: BodyOverride } | undefined;
        if (req.readableEnded || req.destroyed) {
          const parsed = req.body;
          if (parsed instanceof Uint8Array) override = { body: parsed };
          else if (typeof parsed === 'string') override = { body: parsed };
          else if (parsed !== undefined && parsed !== null && typeof parsed === 'object') {
            override = { body: JSON.stringify(parsed) };
          } else override = { body: undefined };
        }
        const response = await handler(toFetchRequest(req, req.url ?? '/', override));
        releases.get(req)?.();
        await sendResponse(res, response);
      } catch {
        releases.get(req)?.();
        sendFailure(res);
      }
    })();
  };
}
