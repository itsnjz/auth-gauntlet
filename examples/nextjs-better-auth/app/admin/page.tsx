import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';

export default async function AdminPage() {
  if ((await currentUser())?.role !== 'admin') notFound();
  return (
    <>
      <h1>Admin</h1>
      <p>Revenue this month: 88,310 EUR</p>
    </>
  );
}
