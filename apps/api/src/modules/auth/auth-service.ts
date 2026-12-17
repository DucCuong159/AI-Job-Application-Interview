import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type {
  AuthUserSummary,
  LoginInput,
  RegisterInput,
} from "@career-os/shared";
import {
  REFRESH_TOKEN_TTL_SECONDS,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "./jwt";

export type AuthErrorCode =
  | "EMAIL_ALREADY_EXISTS"
  | "INVALID_CREDENTIALS"
  | "INVALID_REFRESH_TOKEN"
  | "TOKEN_REUSE_DETECTED"
  | "CONCURRENT_REFRESH";

export class AuthError extends Error {
  public readonly code: AuthErrorCode;
  public readonly statusCode: number;

  constructor(code: AuthErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthSessionResult {
  user: AuthUserSummary;
  tokens: AuthTokens;
}

export interface AuthSecrets {
  accessSecret: string;
  refreshSecret: string;
}

interface RefreshTokenRecord {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
}

interface RefreshTokenWithUser extends RefreshTokenRecord {
  user: AuthUserSummary;
}

export interface AuthDbTransaction {
  user: {
    findByEmailForLogin(
      email: string,
    ): Promise<(AuthUserSummary & { passwordHash: string }) | null>;
    existsByEmail(email: string): Promise<boolean>;
    create(args: {
      data: { email: string; name: string; passwordHash: string };
    }): Promise<AuthUserSummary>;
  };
  refreshToken: {
    findUnique(args: {
      where: { tokenHash: string };
      relationLoadStrategy?: "join" | "query";
    }): Promise<RefreshTokenWithUser | null>;
    create(args: {
      data: { id?: string; tokenHash: string; userId: string; expiresAt: Date };
    }): Promise<RefreshTokenRecord>;
    update(args: {
      where: { id: string };
      data: { revokedAt?: Date | null; replacedById?: string | null };
    }): Promise<RefreshTokenRecord>;
    updateMany(args: {
      where: {
        id?: string;
        userId?: string;
        revokedAt?: null;
        tokenHash?: string;
      };
      data: { revokedAt: Date };
    }): Promise<{ count: number }>;
  };
}

export interface AuthDbClient extends AuthDbTransaction {
  $transaction<T>(fn: (tx: AuthDbTransaction) => Promise<T>): Promise<T>;
}

const BCRYPT_ROUNDS = 12;
// Valid bcrypt hash format used to normalize comparison timing when an email is unknown.
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEeO9Q8h2d6P4sR7m8L9xQ1wE2rT3yU4iOa";

type RotationOutcome =
  | { ok: true; session: AuthSessionResult }
  | { ok: false; code: AuthErrorCode; statusCode: number; message: string };

function isPrismaUniqueError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  return "code" in error && (error as { code?: unknown }).code === "P2002";
}

async function issueTokenPair(
  tx: AuthDbTransaction,
  user: AuthUserSummary,
  secrets: AuthSecrets,
): Promise<{ tokens: AuthTokens; tokenId: string }> {
  const tokenId = randomUUID();
  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken(
      { userId: user.id, email: user.email, name: user.name },
      secrets.accessSecret,
    ),
    signRefreshToken({ userId: user.id, tokenId }, secrets.refreshSecret),
  ]);

  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
  await tx.refreshToken.create({
    data: {
      id: tokenId,
      tokenHash: hashToken(refreshToken),
      userId: user.id,
      expiresAt,
    },
  });

  return { tokens: { accessToken, refreshToken }, tokenId };
}

export async function registerUser(
  db: AuthDbClient,
  input: RegisterInput,
  secrets: AuthSecrets,
): Promise<AuthSessionResult> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    return await db.$transaction(async (tx) => {
      const exists = await tx.user.existsByEmail(input.email);
      if (exists) {
        throw new AuthError(
          "EMAIL_ALREADY_EXISTS",
          409,
          "An account with this email already exists",
        );
      }

      const user = await tx.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash,
        },
      });

      const { tokens } = await issueTokenPair(tx, user, secrets);
      return { user, tokens };
    });
  } catch (error: unknown) {
    if (error instanceof AuthError) throw error;
    if (isPrismaUniqueError(error)) {
      throw new AuthError(
        "EMAIL_ALREADY_EXISTS",
        409,
        "An account with this email already exists",
      );
    }
    throw error;
  }
}

export async function loginUser(
  db: AuthDbClient,
  input: LoginInput,
  secrets: AuthSecrets,
): Promise<AuthSessionResult> {
  const userRecord = await db.user.findByEmailForLogin(input.email);

  if (!userRecord) {
    await bcrypt.compare(input.password, DUMMY_BCRYPT_HASH);
    throw new AuthError(
      "INVALID_CREDENTIALS",
      401,
      "Invalid email or password",
    );
  }

  const passwordValid = await bcrypt.compare(
    input.password,
    userRecord.passwordHash,
  );
  if (!passwordValid) {
    throw new AuthError(
      "INVALID_CREDENTIALS",
      401,
      "Invalid email or password",
    );
  }

  const user: AuthUserSummary = {
    id: userRecord.id,
    email: userRecord.email,
    name: userRecord.name,
  };

  return db.$transaction(async (tx) => {
    const { tokens } = await issueTokenPair(tx, user, secrets);
    return { user, tokens };
  });
}

export async function rotateRefreshToken(
  db: AuthDbClient,
  rawRefreshToken: string,
  secrets: AuthSecrets,
): Promise<AuthSessionResult> {
  let verifiedPayload: Awaited<ReturnType<typeof verifyRefreshToken>>;
  try {
    verifiedPayload = await verifyRefreshToken(
      rawRefreshToken,
      secrets.refreshSecret,
    );
  } catch {
    throw new AuthError(
      "INVALID_REFRESH_TOKEN",
      401,
      "Refresh token is invalid or expired",
    );
  }

  const presentedHash = hashToken(rawRefreshToken);

  const outcome = await db.$transaction(
    async (tx): Promise<RotationOutcome> => {
      const existing = await tx.refreshToken.findUnique({
        where: { tokenHash: presentedHash },
        relationLoadStrategy: "join",
      });

      if (!existing || existing.userId !== verifiedPayload.sub) {
        return {
          ok: false,
          code: "INVALID_REFRESH_TOKEN",
          statusCode: 401,
          message: "Refresh token was not recognized",
        };
      }

      const now = new Date();

      if (existing.revokedAt !== null) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return {
          ok: false,
          code: "TOKEN_REUSE_DETECTED",
          statusCode: 401,
          message: "Refresh token reuse detected; all active sessions revoked",
        };
      }

      if (existing.expiresAt <= now) {
        await tx.refreshToken.update({
          where: { id: existing.id },
          data: { revokedAt: now },
        });
        return {
          ok: false,
          code: "INVALID_REFRESH_TOKEN",
          statusCode: 401,
          message: "Refresh token has expired",
        };
      }

      const lockResult = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (lockResult.count === 0) {
        return {
          ok: false,
          code: "CONCURRENT_REFRESH",
          statusCode: 409,
          message:
            "Session was concurrently refreshed; retry with the latest cookies",
        };
      }

      const { tokens, tokenId } = await issueTokenPair(
        tx,
        existing.user,
        secrets,
      );

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: tokenId },
      });

      return {
        ok: true,
        session: {
          user: existing.user,
          tokens,
        },
      };
    },
  );

  if (!outcome.ok) {
    throw new AuthError(outcome.code, outcome.statusCode, outcome.message);
  }

  return outcome.session;
}

export async function logoutUser(
  db: AuthDbClient,
  rawRefreshToken: string | undefined,
): Promise<void> {
  if (!rawRefreshToken) return;
  const presentedHash = hashToken(rawRefreshToken);
  await db.refreshToken.updateMany({
    where: { tokenHash: presentedHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
