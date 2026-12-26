import { test as base } from '@playwright/test';
import { catalog, type CaseId } from './catalog.ts';
import { Kit, Untestable } from './kit.ts';
import { config } from './load-config.ts';
import { notRun } from './not-run.ts';

const test = base.extend<{ kit: Kit }>({
  kit: async ({ browser }, use) => {
    const kit = new Kit(browser);
    await use(kit);
    await kit.dispose();
  },
});

/** These two are about signing in at all, so they report that failure themselves. */
const withoutControl: readonly CaseId[] = ['LOGIN-01', 'REG-01'];
let control: Promise<void> | undefined;

/**
 * Most cases check that something is refused, and an app where nobody can sign in refuses
 * everything. So before the first case, a real account has to sign in.
 */
async function assertLoginWorks(kit: Kit): Promise<void> {
  const user = await kit.newUser();
  const { client, reply } = await kit.attempt(user);
  const identity = await kit.identity(client);
  if (identity?.toLowerCase() === user.email.toLowerCase()) return;
  throw new Error(
    `A new account could not sign in, so this case would prove nothing. The login reply was ` +
      `${reply.status}: ${reply.body.slice(0, 200)}. ${config.whoamiPath} said the user is ` +
      `${identity ?? 'nobody'}. Check provisionUser, login, session and whoamiPath.`,
  );
}

/** Registers the one test for a catalog case. This is the only place allowed to skip a test. */
export function authCase(id: CaseId, body: (kit: Kit) => Promise<void>): void {
  test(`[${id}] ${catalog[id].title}`, async ({ kit }, testInfo) => {
    const skip = (type: string, description: string) => {
      testInfo.annotations.push({ type, description });
      testInfo.skip(true, description);
    };

    const waiver = config.waive?.[id];
    if (waiver) skip(notRun.waived, waiver);

    for (const name of catalog[id].needs) {
      const feature = config.features[name];
      if (typeof feature !== 'object') continue;
      if ('notApplicable' in feature)
        skip(notRun.notApplicable, `${name}: ${feature.notApplicable}`);
      if ('undecided' in feature) {
        throw new Error(
          `Nobody has decided about "${name}" yet. Configure features.${name}, or write ` +
            `notApplicable('why') if the app does not have it.`,
        );
      }
    }

    if (!withoutControl.includes(id)) await (control ??= assertLoginWorks(kit));

    try {
      await body(kit);
    } catch (error) {
      if (!(error instanceof Untestable)) throw error;
      skip(notRun.untestable, error.message);
    }
  });
}
