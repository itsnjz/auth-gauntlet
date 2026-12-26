'use client';
import { type FormEvent, useState } from 'react';
import { authClient } from '@/lib/auth-client';

export default function RegisterPage() {
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('confirmation'))
      return setMessage('The two passwords are different.');
    const { error } = await authClient.signUp.email({
      name: String(form.get('name')),
      email: String(form.get('email')),
      password,
    });
    setMessage(error ? (error.message ?? 'Sign-up failed.') : 'Check your inbox.');
  }

  return (
    <>
      <h1>Create an account</h1>
      <form method="post" onSubmit={submit}>
        {message && <p role="alert">{message}</p>}
        <label htmlFor="name">Name</label>
        <input id="name" name="name" autoComplete="name" required />
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required />
        <label htmlFor="confirmation">Repeat the password</label>
        <input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
        />
        <button>Create account</button>
      </form>
    </>
  );
}
