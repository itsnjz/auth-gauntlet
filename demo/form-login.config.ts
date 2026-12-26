/** The demo again, but every login goes through the form in a real browser. */
import { defineConfig } from '../src/config.ts';
import { loginWithForm } from '../src/form-login.ts';
import base from './gauntlet.config.ts';

export default defineConfig({ ...base, login: loginWithForm('/login') });
