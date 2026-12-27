// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import type { Db } from "@/db/client";
import { dialectFor } from "@/db/kysely";

/**
 * Configures the sign-in library, which hashes passwords, creates sessions and signs the links in emails. The checks
 * for leaked passwords, the limits on attempts, the idle sign-out and the log are in accounts.ts.
 */

export const RULES = {
  /**
   * NIST SP 800-63B-4: at least 15 characters when the password is the only factor, support for at least 64, and no
   * rules about symbols.
   */
  passwordMin: 15,
  passwordMax: 128,
  linkMinutes: 60,
  /** `idleMinutes` is the longest time without a request. `sessionHours` is the longest session overall. */
  idleMinutes: 30,
  sessionHours: 24,
} as const;

export interface Links {
  confirm(to: { email: string }, token: string): Promise<void>;
  /** Someone signed up with an email that already has an account. Only the account owner is told. */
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
    // Log only the message. The arguments after it can contain an email address.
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
    // Links are stored as hashes, so someone who can read the table can't use them.
    verification: { modelName: "one_time_code", fields: { expiresAt: "expires_at", ...times }, storeIdentifier: "hashed" },
    session: {
      modelName: "account_session",
      fields: { userId: "account_id", expiresAt: "expires_at", ipAddress: "address", userAgent: "browser", ...times },
      expiresIn: RULES.sessionHours * 60 * 60,
      // Using a session doesn't extend it, so it always ends after `sessionHours`.
      disableSessionRefresh: true,
    },
    // The library would store the browser and the IP address. The app doesn't need them, and the table doesn't accept
    // them.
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
