import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import type { Env } from "./env";
import { renderResetPasswordEmail, renderVerificationEmail, sendEmail } from "./email";
import { resolveRequestLocation } from "./location";
import { provisionWorkspaceForUser } from "./services/workspaces";

const authCache = new WeakMap<object, ReturnType<typeof createAuthInstance>>();

function createAuthInstance(env: Env, db: Database) {
  const appUrl = (env.BETTER_AUTH_URL || env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
  return betterAuth({
    appName: "Fastpace",
    baseURL: appUrl,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [appUrl, ...(env.PREVIOUS_APP_URLS?.split(",").map(url => url.trim()).filter(Boolean) ?? [])],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION === "true",
      sendResetPassword: async ({ user, url }) => {
        const mail = renderResetPasswordEmail(url);
        await sendEmail(env, { to: user.email, ...mail });
      },
    },
    emailVerification: {
      sendOnSignUp: env.REQUIRE_EMAIL_VERIFICATION === "true",
      sendVerificationEmail: async ({ user, url }) => {
        const mail = renderVerificationEmail(url);
        await sendEmail(env, { to: user.email, ...mail });
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (createdUser, context) => {
            try {
              const location = await resolveRequestLocation(context?.request, context?.headers, {
                allowEgressLookup: env.ENVIRONMENT !== "production",
              });
              await provisionWorkspaceForUser(
                db,
                { id: createdUser.id, name: createdUser.name, email: createdUser.email },
                location,
              );
            } catch (err) {
              console.error("Failed to provision workspace for user", createdUser.id, err);
            }
          },
        },
      },
    },
    advanced: {
      cookiePrefix: "fastpace",
      defaultCookieAttributes: {
        httpOnly: true,
        secure: env.ENVIRONMENT === "production",
        sameSite: "lax",
      },
    },
  });
}

export function getAuth(env: Env, db: Database) {
  let instance = authCache.get(db as object);
  if (!instance) {
    instance = createAuthInstance(env, db);
    authCache.set(db as object, instance);
  }
  return instance;
}

export type Auth = ReturnType<typeof getAuth>;

export async function getSessionUser(env: Env, db: Database, headers: Headers) {
  const auth = getAuth(env, db);
  const result = await auth.api.getSession({ headers });
  if (!result?.user) return null;
  return { user: result.user, session: result.session };
}

/** Deletes a user's sessions (used after password reset edge cases). */
export async function revokeUserSessions(db: Database, userId: string) {
  await db.delete(schema.session).where(eq(schema.session.userId, userId));
}
