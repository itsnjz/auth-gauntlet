export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ getMigrations }, { auth }, { db }] = await Promise.all([
    import('better-auth/db/migration'),
    import('./lib/auth'),
    import('./lib/db'),
  ]);
  await (await getMigrations(auth.options)).runMigrations();

  const email = 'admin@demo.test';
  if (db.prepare('SELECT 1 FROM user WHERE email = ?').get(email)) return;
  await auth.api.signUpEmail({
    body: { email, name: 'Admin', password: process.env.ADMIN_PASSWORD ?? crypto.randomUUID() },
  });
  db.prepare("UPDATE user SET role = 'admin', emailVerified = 1 WHERE email = ?").run(email);
}
