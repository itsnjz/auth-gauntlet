import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  return Response.json({
    notes: db.prepare('SELECT id, text FROM note WHERE ownerId = ?').all(user.id),
  });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const { text } = await request.json();
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO note (id, ownerId, text) VALUES (?, ?, ?)').run(
    id,
    user.id,
    String(text),
  );
  return Response.json({ id }, { status: 201 });
}
