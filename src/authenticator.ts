import { createHmac } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(text: string): Buffer {
  let bits = '';
  for (const char of text.toUpperCase().replace(/[\s=-]/g, '')) {
    const value = alphabet.indexOf(char);
    if (value === -1)
      throw new Error(`"${char}" is not a base32 character. Is this a TOTP secret?`);
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

export function encodeBase32(bytes: Buffer): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((chunk) => alphabet.charAt(parseInt(chunk.padEnd(5, '0'), 2)))
    .join('');
}

/** RFC 6238 with SHA-1 and six digits, which is what authenticator apps use. */
export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0xf;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

export const stepAt = (time: number, periodSeconds: number): number =>
  Math.floor(time / 1000 / periodSeconds);

/** A pretend authenticator app. It never hands out the same code twice. */
export class Authenticator {
  readonly #period: number;
  readonly #lastStep = new Map<string, number>();

  constructor(periodSeconds: number) {
    this.#period = periodSeconds;
  }

  /** The current code. Waits for the next one when the current code was already used. */
  async code(secret: string): Promise<string> {
    let step = stepAt(Date.now(), this.#period);
    const used = this.#lastStep.get(secret) ?? -1;
    if (step <= used) {
      await sleep((used + 1) * this.#period * 1000 - Date.now() + 50);
      step = stepAt(Date.now(), this.#period);
    }
    this.#lastStep.set(secret, step);
    return totpAt(secret, step);
  }

  /** The code from `stepsAgo` periods back. */
  oldCode(secret: string, stepsAgo: number): string {
    return totpAt(secret, stepAt(Date.now(), this.#period) - stepsAgo);
  }

  /** A well-formed code that is not valid now or close to now. */
  wrongCode(secret: string): string {
    const now = stepAt(Date.now(), this.#period);
    const near = new Set([-3, -2, -1, 0, 1, 2, 3].map((shift) => totpAt(secret, now + shift)));
    for (let candidate = 0; ; candidate++) {
      const code = String(candidate).padStart(6, '0');
      if (!near.has(code)) return code;
    }
  }
}
