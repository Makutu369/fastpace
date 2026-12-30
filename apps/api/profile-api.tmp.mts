import fs from 'node:fs';
import { createDb } from '@fastpace/db';
import { getSessionUser } from './src/auth';
import { ensureUserWorkspace } from './src/services/workspaces';
import { getWorkspacePlan, getWorkspaceUsage } from './src/services/usage';
import { resolveRequestLocation } from './src/location';
import * as schema from '@fastpace/db/schema';
import { eq } from 'drizzle-orm';

const raw = fs.readFileSync('/tmp/opencode/fp-cookies.txt','utf8');
const parts = raw.split('\n').filter(l => l && !l.startsWith('#') && !l.startsWith(' ')).map(l => l.split('\t'));
const headers = new Headers({ cookie: parts.map(p => `${p[5]}=${p[6]}`).join('; ') });
const env: any = { DATABASE_URL: process.env.DATABASE_URL, BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? 'fastpace-local-development-secret-please-change-me', BETTER_AUTH_URL: 'http://localhost:5173', APP_URL: 'http://localhost:5173', ENVIRONMENT: 'development', REQUIRE_EMAIL_VERIFICATION: 'false' };
const { db } = createDb(env.DATABASE_URL, { max: 5 });
async function t(label, fn) { const s = performance.now(); const r = await fn(); console.log(label, Math.round(performance.now()-s)+'ms'); return r; }
for (let i=0;i<2;i++) {
  console.log('--- run', i);
  const session = await t('getSession', () => getSessionUser(env, db, headers));
  const user = session!.user as any;
  const memberships = await t('ensureWorkspace', () => ensureUserWorkspace(db, user, () => resolveRequestLocation(new Request('http://localhost:5173', {headers}), null, {allowEgressLookup: true})));
  const ws = memberships[0].workspace;
  const [plan, usage] = await Promise.all([
    t('plan', () => getWorkspacePlan(db, ws)),
    t('usage', () => getWorkspaceUsage(db, ws)),
  ]);
  await Promise.all([
    t('accounts', () => db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws.id))),
    t('counts', () => db.execute('select 1')),
    t('recent', () => db.select().from(schema.messages).where(eq(schema.messages.workspaceId, ws.id)).limit(8)),
  ]);
}
process.exit(0);
