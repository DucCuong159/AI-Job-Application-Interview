# AI Career & Interview OS

Monorepo application built with `pnpm` workspaces, NestJS 11 (`@career-os/api`), Next.js 16 App Router (`@career-os/web`), Prisma 6, TypeScript Strict Mode, Tailwind CSS v4, PostgreSQL 16, and Redis 7 + BullMQ (Docker Compose).

## Monorepo Structure

- `apps/api` — NestJS 11 API server, Prisma 6 ORM, Auth/Scans/Interview modules, & BullMQ workers (`@career-os/api`)
- `apps/web` — Next.js 16 App Router frontend & BFF proxy (`@career-os/web`)
- `packages/shared` — Shared constants, deterministic ATS engine, interview contracts, and Zod schemas (`@career-os/shared`)
- `docker-compose.yml` — Local PostgreSQL 16 (`postgres:16-alpine`) and Redis 7 (`redis:7-alpine`) services

## Prerequisites

- Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`
- `pnpm` 12+
- Docker Desktop (optional, for local PostgreSQL 16)

## Local Setup

1. Copy environment variables at the repository root:
   ```bash
   cp .env.example .env
   ```
2. Install workspace dependencies:
   ```bash
   pnpm install
   ```
3. Start PostgreSQL 16 & Redis 7 locally, then apply Prisma migrations & seed:
   ```bash
   pnpm db:up
   pnpm db:validate
   pnpm db:migrate
   pnpm db:seed
   ```
4. Start both `@career-os/api` and `@career-os/web` development servers:
   ```bash
   pnpm dev
   ```

## Verification Commands

```bash
pnpm db:validate
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
