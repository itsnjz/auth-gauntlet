'use client';
import { type FormEvent, useState } from 'react';
import { authClient } from '@/lib/auth-client';

export function LoginForm({ next }: { next: string }) {
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await authClient.signIn.email({
      email: String(form.get('email')),
      password: String(form.get('password')),
    });
    if (result.error) setError(result.error.message ?? 'Sign-in failed.');
    else window.location.assign(next);
  }

  // method="post" keeps the password out of the URL when the form is sent before React loads.
  return (
    <form method="post" onSubmit={submit}>
      {error && <p role="alert">{error}</p>}
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="password">Password</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <button>Sign in</button>
    </form>
  );
}
