import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import { sendRaw } from '../src/http.ts';
import { token, untestable, type Kit } from '../src/kit.ts';
import { evilHost, evilOrigin, offSiteRedirects, xssPayload } from '../src/payloads.ts';

async function loginPage(kit: Kit): Promise<Page> {
  const page = await (await kit.client()).page();
  await page.goto(kit.feature('loginForm').path);
  return page;
}

const injected = async (page: Page) =>
  (await page.locator('[data-gauntlet-xss]').count()) > 0 ||
  (await page.evaluate(() => 'gauntletXss' in window));

authCase('WEB-01', async (kit) => {
  const { path, fields, changed } = kit.feature('crossSitePost');
  const user = await kit.newUser();

  // The same form has to work from the app's own origin, or a refusal would prove nothing.
  const own = await kit.signIn(user);
  const sameSite = await own.http.post(path, {
    form: fields,
    headers: { origin: new URL(kit.config.baseURL).origin },
  });
  expect(await changed(own), `the form post itself got ${sameSite.status()}`).toBe(true);

  // The victim logs in with the real form. Only then does the browser store the cookie exactly as
  // the server sent it, including a missing SameSite.
  const victim = await kit.client();
  const page = await victim.page();
  await kit.signInWithForm(page, await kit.newUser());
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input name="${name}" value="${value}">`)
    .join('');
  await page.route(`http://${evilHost}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<form method="post" action="${new URL(path, kit.config.baseURL)}">${inputs}</form>`,
    }),
  );
  await page.goto(`http://${evilHost}/`);
  const posted = page.waitForResponse((response) => response.request().method() === 'POST');
  await page.evaluate(() => document.querySelector('form')?.submit());
  await posted;
  expect(await changed(victim), 'another website changed the data').toBe(false);
});

authCase('WEB-02', async (kit) => {
  const headers = await kit.credentialsOf(await kit.signIn(await kit.newUser()));
  const { host } = new URL(kit.config.baseURL);
  const allowed: string[] = [];
  for (const path of [kit.config.whoamiPath, ...kit.config.protectedRoutes.map((r) => r.path)]) {
    for (const origin of [evilOrigin, 'null', `https://${host}.${evilHost}`]) {
      const reply = await kit.raw(path, { headers: { ...headers, origin } });
      if (reply.headers['access-control-allow-origin'] === origin) {
        allowed.push(`${path} for ${origin}`);
      }
    }
  }
  expect(allowed, 'these origins can read private data').toEqual([]);
});

authCase('WEB-03', async (kit) => {
  const { headers } = await kit.raw(kit.feature('loginForm').path);
  const framing = `${headers['x-frame-options'] ?? ''} ${headers['content-security-policy'] ?? ''}`;
  expect(framing, 'send X-Frame-Options or a frame-ancestors policy').toMatch(
    /DENY|SAMEORIGIN|frame-ancestors/i,
  );
});

authCase('WEB-04', async (kit) => {
  const { baseURL, whoamiPath } = kit.config;
  if (!baseURL.startsWith('https:')) {
    return untestable('This run used plain HTTP. Run the suite against an HTTPS deployment too.');
  }
  const insecure = new URL(baseURL);
  insecure.protocol = 'http:';
  insecure.port = '';
  const reply = await sendRaw(insecure.href, whoamiPath);
  expect(reply.status, 'http:// should redirect').toBeGreaterThanOrEqual(300);
  expect(reply.headers['location'], 'to https://').toMatch(/^https:/);
  const secure = await kit.raw(whoamiPath);
  expect(secure.headers['strict-transport-security'], 'HSTS').toMatch(/max-age=[1-9]/);
});

authCase('WEB-05', async (kit) => {
  const { path } = kit.feature('loginForm');
  const { parameter } = kit.feature('returnTo');
  const user = await kit.newUser();
  const escaped: string[] = [];
  for (const target of offSiteRedirects) {
    const page = await (await kit.client()).page();
    const visited: string[] = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest()) visited.push(request.url());
    });
    await page.route(
      (url) => url.hostname === evilHost,
      (route) => route.fulfill({ body: 'phishing page' }),
    );
    await kit.signInWithForm(page, user, `${path}?${parameter}=${encodeURIComponent(target)}`);
    if (visited.some((url) => new URL(url).hostname === evilHost)) escaped.push(target);
  }
  expect(escaped, 'these values sent the user off the site').toEqual([]);
});

authCase('WEB-06', async (kit) => {
  const { path } = kit.feature('loginForm');
  const { parameter } = kit.feature('returnTo');
  const target = `${kit.config.protectedRoutes[0].path}?gauntlet=${token(4)}`;
  const page = await (await kit.client()).page();
  const url = `${path}?${parameter}=${encodeURIComponent(target)}`;
  await kit.signInWithForm(page, await kit.newUser(), url);
  await expect(page).toHaveURL(new URL(target, kit.config.baseURL).href);
});

authCase('WEB-07', async (kit) => {
  const { path } = kit.feature('loginForm');
  const names = ['error', 'message', 'msg', 'email', 'username', 'next', 'redirect', 'returnTo'];
  const vulnerable: string[] = [];
  const page = await (await kit.client()).page();
  for (const name of [...names, 'callbackUrl', 'q']) {
    await page.goto(`${path}?${name}=${encodeURIComponent(xssPayload)}`);
    if (await injected(page)) vulnerable.push(name);
  }
  expect(vulnerable, 'these parameters inject HTML').toEqual([]);
});

authCase('WEB-08', async (kit) => {
  const { submit, activate } = kit.feature('registration');
  const user = kit.draftUser({ name: xssPayload });
  const client = await kit.client();
  await submit(client, user, {});
  await activate?.(client, user).catch(() => undefined);
  // Refusing the name at sign-up is a fine answer too.
  if (!(await kit.attempt(user)).signedIn) return;
  const page = await (await kit.client()).page();
  await kit.signInWithForm(page, user);
  const vulnerable: string[] = [];
  for (const { path } of kit.config.protectedRoutes) {
    await page.goto(path);
    if (await injected(page)) vulnerable.push(path);
  }
  expect(vulnerable, 'these pages run HTML from the user name').toEqual([]);
});

authCase('FORM-01', async (kit) => {
  const page = await (await kit.client()).page();
  await kit.signInWithForm(page, await kit.newUser());
  await expect(page).toHaveURL(new URL(kit.feature('loginForm').landsOn, kit.config.baseURL).href);
});

authCase('FORM-02', async (kit) => {
  await expect(kit.fields.password(await loginPage(kit))).toHaveAttribute('type', 'password');
});

authCase('FORM-03', async (kit) => {
  const page = await loginPage(kit);
  const user = await kit.newUser();
  await kit.fields.email(page).fill(user.email);
  await kit.fields.password(page).fill(kit.password());
  await kit.fields.submit(page).click();
  await expect(kit.fields.error(page)).toBeVisible();
  await expect(kit.fields.error(page)).toHaveText(/\w/);
});

authCase('FORM-04', async (kit) => {
  const page = await loginPage(kit);
  await kit.fields.submit(page).click();
  // Either the browser's own "fill in this field" bubble or a message from the app.
  await expect
    .poll(async () => {
      const blocked = await page.locator('input:invalid').count();
      return blocked > 0 || (await kit.fields.error(page).isVisible());
    })
    .toBe(true);
});

authCase('FORM-05', async (kit) => {
  const page = await loginPage(kit);
  await expect(kit.fields.email(page)).toHaveAttribute('autocomplete', /\b(username|email)\b/);
  await expect(kit.fields.password(page)).toHaveAttribute('autocomplete', /current-password/);
});

authCase('FORM-06', async (kit) => {
  const page = await loginPage(kit);
  const user = await kit.newUser();
  await kit.fields.email(page).focus();
  await page.keyboard.type(user.email);
  // One extra stop is common, such as a "Forgot password?" link next to the label.
  for (let presses = 0; presses < 3; presses++) {
    await page.keyboard.press('Tab');
    if (await kit.fields.password(page).evaluate((el) => el === document.activeElement)) break;
  }
  await expect(kit.fields.password(page), 'Tab should reach the password field').toBeFocused();
  await page.keyboard.type(user.password);
  await page.keyboard.press('Enter');
  await expect
    .poll(() => kit.identity(page.context()), { message: 'Enter should submit the form' })
    .toBe(user.email);
});

authCase('FORM-07', async (kit) => {
  const [route] = kit.config.protectedRoutes;
  const user = await kit.newUser();
  const client = await kit.client();
  const page = await client.page();
  await kit.signInWithForm(page, user);
  await page.goto(route.path);
  await expect(page.locator('body')).toContainText(kit.marker(route, user));
  await kit.feature('logout')(client);
  await page.goto(kit.feature('loginForm').path);
  await page.goBack();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('body')).not.toContainText(kit.marker(route, user));
});

authCase('FORM-08', async (kit) => {
  const page = await loginPage(kit);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = violations.map(({ id, help, nodes }) => `${id}: ${help} (${nodes.length})`);
  expect(summary).toEqual([]);
});

authCase('FORM-09', async (kit) => {
  const page = await (await kit.client()).page();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(kit.feature('loginForm').path);
  await expect(kit.fields.submit(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

authCase('FORM-10', async (kit) => {
  // Before a page's JavaScript loads, a <form> with no method sends its fields as a GET.
  for (const javaScriptEnabled of [true, false]) {
    const page = await (await kit.client({ javaScriptEnabled })).page();
    const urls: string[] = [];
    page.on('request', (request) => urls.push(request.url()));
    await page.goto(kit.feature('loginForm').path);
    const password = `Gauntlet${token()}`;
    const form = kit.fields;
    if (!javaScriptEnabled && (await form.password(page).count()) === 0) continue;
    await form.email(page).fill(kit.unusedEmail());
    await form.password(page).fill(password);
    await form.submit(page).click();
    await page.waitForLoadState('networkidle');
    const leaked = [...urls, page.url()].filter((url) => url.includes(password));
    expect(
      leaked,
      `URLs with the password, JavaScript ${javaScriptEnabled ? 'on' : 'off'}`,
    ).toEqual([]);
  }
});

authCase('FORM-11', async (kit) => {
  const { path, submitMismatched } = kit.feature('registerForm');
  const page = await (await kit.client()).page();
  const user = kit.draftUser();
  await page.goto(path);
  await submitMismatched(page, user, `${user.password}-typo`);
  await page.waitForLoadState('networkidle');
  await expect(kit.fields.error(page)).toBeVisible();
  expect((await kit.attempt(user)).signedIn, 'the account was created anyway').toBe(false);
});
