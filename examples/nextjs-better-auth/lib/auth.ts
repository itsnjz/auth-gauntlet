import { betterAuth } from 'better-auth';
import { twoFactor } from 'better-auth/plugins';
import { headers } from 'next/headers';
import { db, sendMail } from './db';

export const auth = betterAuth({
  appName: 'Example',
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:4300',
  database: db,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url, token }) => {
      // Only the newest link should work.
      db.prepare(
        "DELETE FROM verification WHERE value = ? AND identifier LIKE 'reset-password:%' AND identifier <> ?",
      ).run(user.id, `reset-password:${token}`);
      sendMail(user.email, `Reset your password: ${url}`);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      sendMail(user.email, `Confirm your email: ${url}`);
    },
  },
  user: {
    additionalFields: { role: { type: 'string', defaultValue: 'user', input: false } },
  },
  plugins: [twoFactor()],
  advanced: {
    // Only this example's test header. In production, name the header your proxy sets.
    ipAddress: { ipAddressHeaders: ['x-demo-ip'] },
  },
});

export const currentUser = async () =>
  (await auth.api.getSession({ headers: await headers() }))?.user;
