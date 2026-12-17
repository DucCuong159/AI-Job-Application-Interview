import type { Prisma, PrismaClient } from "@prisma/client";
import type { AuthDbClient, AuthDbTransaction } from "./auth-service";

type PrismaLike = PrismaClient | Prisma.TransactionClient;

function mapTransactionClient(client: PrismaLike): AuthDbTransaction {
  return {
    user: {
      findByEmailForLogin(email) {
        return client.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
          },
        });
      },
      async existsByEmail(email) {
        const row = await client.user.findUnique({
          where: { email },
          select: { id: true },
        });
        return row !== null;
      },
      create(args) {
        return client.user.create({
          data: args.data,
          select: {
            id: true,
            email: true,
            name: true,
          },
        });
      },
    },
    refreshToken: {
      findUnique(args) {
        return client.refreshToken.findUnique({
          where: args.where,
          relationLoadStrategy: "join",
          select: {
            id: true,
            tokenHash: true,
            userId: true,
            expiresAt: true,
            revokedAt: true,
            replacedById: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        });
      },
      create(args) {
        return client.refreshToken.create({
          data: args.data,
        });
      },
      update(args) {
        return client.refreshToken.update({
          where: args.where,
          data: args.data,
        });
      },
      updateMany(args) {
        return client.refreshToken.updateMany({
          where: args.where,
          data: args.data,
        });
      },
    },
  };
}

export function createPrismaAuthDb(client: PrismaClient): AuthDbClient {
  const base = mapTransactionClient(client);
  return {
    ...base,
    $transaction<T>(fn: (tx: AuthDbTransaction) => Promise<T>): Promise<T> {
      return client.$transaction((tx) => fn(mapTransactionClient(tx)));
    },
  };
}
