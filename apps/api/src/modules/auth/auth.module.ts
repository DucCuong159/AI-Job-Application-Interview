import { Module } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AUTH_DB_TOKEN, AuthController } from "./auth.controller";
import { createPrismaAuthDb } from "./prisma-auth-db";

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH_DB_TOKEN,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => createPrismaAuthDb(prisma),
    },
  ],
})
export class AuthModule {}
