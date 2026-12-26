import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const derive = (password: string, salt: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, 32, (error, key) => (error ? reject(error) : resolve(key)));
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derive(password, salt)).toString('hex')}`;
}

export async function matchesPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split(':');
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'));
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const mac = (content: string, secret: string) =>
  createHmac('sha256', secret).update(content).digest('base64url');

export function signJwt(claims: object, secret: string): string {
  const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${content}.${mac(content, secret)}`;
}

type Flaws = { readonly allowNone: boolean; readonly skipSignature: boolean };

export function verifyJwt(
  token: string,
  secret: string,
  flaws: Flaws,
): Record<string, unknown> | undefined {
  const [head = '', payload = '', signature = ''] = token.split('.');
  try {
    const { alg } = JSON.parse(Buffer.from(head, 'base64url').toString());
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (flaws.skipSignature || (flaws.allowNone && /^none$/i.test(alg))) return claims;
    const expected = Buffer.from(mac(`${head}.${payload}`, secret));
    const given = Buffer.from(signature);
    if (alg !== 'HS256' || given.length !== expected.length) return undefined;
    if (!timingSafeEqual(given, expected)) return undefined;
    return typeof claims.exp === 'number' && claims.exp * 1000 < Date.now() ? undefined : claims;
  } catch {
    return undefined;
  }
}
