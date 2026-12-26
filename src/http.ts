import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { APIResponse } from '@playwright/test';
import type { Reply } from './config.ts';

export type RawRequest = {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
};

/**
 * Sends the path exactly as written. fetch() and Playwright tidy up paths such as `//admin` and
 * `/x/../admin` before sending, which would hide the bugs we are looking for.
 * Redirects are returned, not followed.
 */
export function sendRaw(
  baseURL: string,
  path: string,
  { method = 'GET', headers = {}, body }: RawRequest = {},
): Promise<Reply> {
  const { protocol, hostname, port } = new URL(baseURL);
  const send = protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const outgoing = send(
      {
        // WHATWG URLs keep the brackets around IPv6 hosts. Node's request does not want them.
        hostname: hostname.replace(/^\[|\]$/g, ''),
        port,
        path,
        method,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }),
        },
        timeout: 15_000,
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('error', reject);
        incoming.on('end', () => {
          const flat = Object.entries(incoming.headers).map(([name, value]) => [
            name,
            Array.isArray(value) ? value.join('\n') : (value ?? ''),
          ]);
          resolve({
            status: incoming.statusCode ?? 0,
            headers: Object.fromEntries(flat),
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    outgoing.on('timeout', () => outgoing.destroy(new Error(`${method} ${path} timed out`)));
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

export async function toReply(result: APIResponse | Reply): Promise<Reply> {
  if (typeof result.status === 'number') return result as Reply;
  const response = result as APIResponse;
  return {
    status: response.status(),
    headers: response.headers(),
    body: await response.text().catch(() => ''),
  };
}

export const isSuccess = (reply: Reply): boolean => reply.status >= 200 && reply.status < 300;
