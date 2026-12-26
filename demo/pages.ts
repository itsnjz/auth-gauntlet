import type { BugName } from './bugs.ts';

type HasBug = (name: BugName) => boolean;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const page = (title: string, content: string, extraCss = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #1d2433; background: #fff; }
main { max-width: 24rem; margin: 0 auto; padding: 3rem 1.25rem; }
label { display: block; margin: 1rem 0 .25rem; font-weight: 600; }
input { width: 100%; padding: .625rem; font: inherit; border: 1px solid #6b7280; border-radius: 6px; }
button, .button { margin-top: 1.5rem; padding: .625rem 1.25rem; font: inherit; color: #fff;
  background: #1d4ed8; border: 0; border-radius: 6px; cursor: pointer; display: inline-block; }
[role=alert] { padding: .75rem; color: #8a1c1c; background: #fdecec; border-radius: 6px; }
${extraCss}
</style>
</head>
<body><main><h1>${title}</h1>${content}</main><script src="/app.js"></script></body>
</html>`;

const alert = (html: string) => (html ? `<p role="alert">${html}</p>` : '');

export function loginPage({
  bug,
  next,
  error,
}: {
  bug: HasBug;
  next: string;
  error: string | null;
}): string {
  const autocomplete = (value: string) => (bug('no-autocomplete') ? '' : `autocomplete="${value}"`);
  const required = bug('silent-empty-form') ? '' : 'required';
  const submit = bug('div-button')
    ? `<div class="button" role="button" onclick="this.closest('form').submit()">Sign in</div>`
    : '<button>Sign in</button>';
  return page(
    'Sign in',
    `${alert(bug('reflected-xss') ? (error ?? '') : escapeHtml(error ?? ''))}
<form ${bug('form-get') ? '' : 'method="post"'} action="/login">
<input type="hidden" name="next" value="${escapeHtml(next)}">
<label for="email">Email</label>
<input id="email" name="email" type="email" ${autocomplete('username')} ${required}>
<label for="password">Password</label>
<input id="password" name="password" type="${bug('visible-password') ? 'text' : 'password'}"
  ${autocomplete('current-password')} ${required}>
${submit}
</form>
<p>New here? <a href="/register">Create an account</a></p>`,
    [
      bug('low-contrast') ? 'label, p { color: #c4c8d0; }' : '',
      bug('fixed-width') ? 'form { width: 600px; }' : '',
    ].join(''),
  );
}

export const registerPage = ({ error }: { error: string | null }): string =>
  page(
    'Create an account',
    `${alert(escapeHtml(error ?? ''))}
<form method="post" action="/register">
<label for="name">Name</label>
<input id="name" name="name" autocomplete="name" required>
<label for="email">Email</label>
<input id="email" name="email" type="email" autocomplete="username" required>
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="new-password" required>
<label for="confirmation">Repeat the password</label>
<input id="confirmation" name="confirmation" type="password" autocomplete="new-password" required>
<button>Create account</button>
</form>`,
  );

export const dashboardPage = ({ bug, name }: { bug: HasBug; name: string }): string =>
  page(
    'Dashboard',
    `<p>Hello ${bug('stored-xss') ? name : escapeHtml(name)}</p>
<p>Your balance is 1,204.50 EUR</p>
${bug('client-side-guard') && !name ? '<script>location.replace("/login")</script>' : ''}`,
  );

export const adminPage = (): string => page('Admin', '<p>Revenue this month: 88,310 EUR</p>');

export const notFoundPage = (message: string): string =>
  page('Not available', `<p>${escapeHtml(message)}</p>`);
