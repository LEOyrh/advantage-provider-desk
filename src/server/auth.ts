// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import type { Db } from "@/db/client";
import { dialectFor } from "@/db/kysely";

/**
 * The sign-in library, set up for this project. It hashes passwords, makes sessions and signs the links in emails.
 * The rest is in accounts.ts: leaked passwords, limits on guesses, signing people out when idle, and a log.
 */

export const RULES = {
  /** NIST SP 800-63B-4: at least 15 when the password is the only step, room for 64, and no rules about symbols. */
  passwordMin: 15,
  passwordMax: 128,
  linkMinutes: 60,
  /** Signed out after this long without a request, and after this long no matter what. */
  idleMinutes: 30,
  sessionHours: 24,
} as const;

export interface Links {
  confirm(to: { email: string }, token: string): Promise<void>;
  /** Someone signed up with an email that has an account. Only its owner is told. */
  alreadyHere(to: { email: string }): Promise<void>;
  reset(to: { email: string }, token: string): Promise<void>;
}

export interface Setup {
  secret: string;
  baseURL: string;
  onPasswordChanged(account: { id: string; email: string }): Promise<void>;
  plugins?: BetterAuthPlugin[];
}

const times = { createdAt: "created_at", updatedAt: "updated_at" } as const;

export function createAuth(db: Db, links: Links, { secret, baseURL, onPasswordChanged, plugins = [] }: Setup) {
  return betterAuth({
    appName: "Advantage Provider Desk",
    secret,
    baseURL,
    telemetry: { enabled: false },
    // Its messages say what went wrong. What comes after them can hold an email, so that part is dropped.
    logger: { level: "warn", log: (level, message) => console[level === "error" ? "error" : "warn"](`Sign-in library: ${message}`) },
    database: { dialect: dialectFor(db), type: "postgres", schemaName: "credentialing" },
    user: { modelName: "account", fields: { emailVerified: "email_confirmed", image: "picture", ...times } },
    account: {
      modelName: "credential",
      fields: {
        userId: "account_id",
        providerId: "method",
        accountId: "subject",
        password: "password_hash",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        ...times,
      },
    },
    // Links are stored as hashes, so reading the table does not let anyone use one.
    verification: { modelName: "one_time_code", fields: { expiresAt: "expires_at", ...times }, storeIdentifier: "hashed" },
    session: {
      modelName: "account_session",
      fields: { userId: "account_id", expiresAt: "expires_at", ipAddress: "address", userAgent: "browser", ...times },
      expiresIn: RULES.sessionHours * 60 * 60,
      // A session never outlives its first day, so using it does not extend it.
      disableSessionRefresh: true,
    },
    // The library would keep which browser someone uses. Nothing here needs it, and the table refuses it.
    databaseHooks: { session: { create: { before: async (session) => ({ data: { ...session, userAgent: null, ipAddress: null } }) } } },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: RULES.passwordMin,
      maxPasswordLength: RULES.passwordMax,
      resetPasswordTokenExpiresIn: RULES.linkMinutes * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) => links.reset(user, token),
      onExistingUserSignUp: ({ user }) => links.alreadyHere(user),
      onPasswordReset: ({ user }) => onPasswordChanged(user),
    },
    emailVerification: {
      expiresIn: RULES.linkMinutes * 60,
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, token }) => links.confirm(user, token),
    },
    advanced: { ipAddress: { disableIpTracking: true }, cookiePrefix: "desk" },
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
