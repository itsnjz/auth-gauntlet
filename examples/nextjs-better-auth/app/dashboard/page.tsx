import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';

export default async function DashboardPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard');
  return (
    <>
      <h1>Dashboard</h1>
      <p>Hello {user.name}</p>
      <p>Your balance is 1,204.50 EUR</p>
    </>
  );
}
