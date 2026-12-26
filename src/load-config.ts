import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isCaseId } from './catalog.ts';
import type { FeatureName, GauntletConfig } from './config.ts';

const featureNames: Record<FeatureName, true> = {
  logout: true,
  registration: true,
  commonPasswordCheck: true,
  emailVerification: true,
  passwordReset: true,
  passwordChange: true,
  sessionExpiry: true,
  concurrentSessions: true,
  rememberMe: true,
  accountDisable: true,
  accountLockout: true,
  ipRateLimit: true,
  roles: true,
  roleChange: true,
  profileUpdate: true,
  ownedResource: true,
  crossSitePost: true,
  jwt: true,
  mfa: true,
  oauth: true,
  loginForm: true,
  registerForm: true,
  returnTo: true,
  performance: true,
};

const loopback = /^(localhost|127(\.\d+){3}|\[::1\]|.+\.localhost)$/;

function assertUsable(config: GauntletConfig): void {
  const problems: string[] = [];

  if (!URL.canParse(config.baseURL)) {
    throw new Error('Set baseURL in your gauntlet config, or GAUNTLET_BASE_URL in .env.');
  }
  const { hostname } = new URL(config.baseURL);
  if (!loopback.test(hostname) && process.env['GAUNTLET_ALLOW_HOST'] !== hostname) {
    problems.push(
      `${hostname} is not your own machine. The suite attacks the target: it locks accounts, ` +
        `changes passwords and sends injection payloads. If you own ${hostname} and it is not ` +
        `production, set GAUNTLET_ALLOW_HOST=${hostname}.`,
    );
  }

  for (const name of Object.keys(featureNames)) {
    if (!Object.hasOwn(config.features, name)) {
      problems.push(`features.${name} is missing. Configure it or use notApplicable('why').`);
    }
  }
  const reasons: [string, string][] = Object.entries(config.features).flatMap(([name, feature]) =>
    typeof feature === 'object' && 'notApplicable' in feature
      ? [[`features.${name}`, feature.notApplicable]]
      : [],
  );
  for (const [id, reason] of Object.entries(config.waive ?? {})) {
    if (!isCaseId(id)) problems.push(`waive.${id} is not a case. See docs/TEST-CASES.md.`);
    reasons.push([`waive.${id}`, reason]);
  }
  for (const [where, reason] of reasons) {
    if (reason.trim().length < 10) problems.push(`${where} needs a real reason, not "${reason}".`);
  }

  if (problems.length > 0) {
    throw new Error(`The gauntlet config has problems:\n- ${problems.join('\n- ')}`);
  }
}

if (existsSync('.env')) process.loadEnvFile('.env');
const configPath = resolve(process.env['GAUNTLET_CONFIG'] ?? 'gauntlet.config.ts');

const loaded: { default: GauntletConfig } = await import(pathToFileURL(configPath).href);
assertUsable(loaded.default);

export const config = loaded.default;
