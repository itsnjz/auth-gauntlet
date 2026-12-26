import type { FormFields, GauntletConfig } from './config.ts';

export const defaultFields: FormFields = {
  email: (page) => page.getByLabel(/e-?mail|user ?name/i).first(),
  password: (page) => page.getByLabel(/^password/i).first(),
  submit: (page) => page.getByRole('button', { name: /^(sign|log) ?in|^continue$/i }).first(),
  // Next.js adds its own empty role="alert" element to every page.
  error: (page) => page.locator('[role=alert]:not(#__next-route-announcer__)').first(),
};

/**
 * A `login` for apps with no login endpoint to call, such as Next.js server actions.
 * It is slower than an HTTP call. Use the HTTP call when there is one.
 */
export const loginWithForm =
  (path: string, custom: Partial<FormFields> = {}): GauntletConfig['login'] =>
  async (client, credentials) => {
    const fields = { ...defaultFields, ...custom };
    const values: { readonly email: unknown; readonly password: unknown } = credentials;
    const typed = [values.email ?? '', values.password ?? ''].map((value) => {
      if (typeof value === 'string') return value;
      throw new TypeError('A form can only send text.');
    });
    const page = await client.page();
    const statuses: number[] = [];
    page.on('response', (response) => {
      if (response.request().method() === 'POST') statuses.push(response.status());
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    // An attacker is not held back by the browser's own validation bubbles.
    await page.evaluate(() => {
      for (const form of document.forms) form.noValidate = true;
      for (const input of document.querySelectorAll('input')) input.removeAttribute('maxlength');
    });
    await fields.email(page).fill(typed[0] ?? '');
    await fields.password(page).fill(typed[1] ?? '');
    await fields.submit(page).click();
    await page.waitForLoadState('networkidle');
    const problem = statuses.find((status) => status === 429 || status >= 500);
    return { status: problem ?? 200, headers: {}, body: await page.locator('body').innerText() };
  };
