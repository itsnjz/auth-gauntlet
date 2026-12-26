import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';

export async function GET() {
  const user = await currentUser();
  if (user?.role !== 'admin') return Response.json({ error: 'Admins only.' }, { status: 403 });
  const row = db.prepare('SELECT count(*) AS count FROM user').get();
  return Response.json({ title: 'All customer accounts', count: row?.count });
}
