import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';

type Context = { params: Promise<{ id: string }> };
const missing = () => Response.json({ error: 'There is no such note.' }, { status: 404 });

export async function GET(_request: Request, { params }: Context) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const note = db
    .prepare('SELECT id, text FROM note WHERE id = ? AND ownerId = ?')
    .get((await params).id, user.id);
  return note ? Response.json({ note }) : missing();
}

export async function PUT(request: Request, { params }: Context) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const { text } = await request.json();
  const { changes } = db
    .prepare('UPDATE note SET text = ? WHERE id = ? AND ownerId = ?')
    .run(String(text), (await params).id, user.id);
  return changes ? Response.json({ ok: true }) : missing();
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const { changes } = db
    .prepare('DELETE FROM note WHERE id = ? AND ownerId = ?')
    .run((await params).id, user.id);
  return changes ? Response.json({ ok: true }) : missing();
}
