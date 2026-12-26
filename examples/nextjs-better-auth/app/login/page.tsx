import { LoginForm } from './login-form';

/** Only paths on this site. Anything else goes to the dashboard. */
function localPath(next: unknown): string {
  const base = 'http://internal';
  const url = typeof next === 'string' && next.startsWith('/') ? URL.parse(next, base) : null;
  const safe = url?.origin === base && !url.pathname.startsWith('//');
  return safe ? url.pathname + url.search : '/dashboard';
}

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  return (
    <>
      <h1>Sign in</h1>
      <LoginForm next={localPath((await searchParams).next)} />
    </>
  );
}
