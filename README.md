# AI Career & Interview OS — Module 1

Multi-industry CV Vault, synchronous CV–JD Matcher, and Real-Time ATS Power Edit built with Next.js 16, Prisma 6, PostgreSQL 16, and TypeScript Strict Mode.

## Monorepo Structure

- `apps/web` — Next.js 16 App Router (Feature-Based Architecture, `src/proxy.ts` + `jose` JWT boundary, Auth Route Handlers, Prisma 6)
- `packages/shared` — Shared domain constants and Zod contracts (`@career-os/shared`)
- `docker-compose.yml` — PostgreSQL 16 service (`postgres:16-alpine`)

## Prerequisites

- Node.js 22+ (verified on `v24.12.0`)
- `pnpm` 12+ (`pnpm@12.25.1`)
- Docker Desktop (for local PostgreSQL 16)

## Local Setup (Stage 1)

1. Copy environment variables at repository root:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and generate Prisma Client:
   ```bash
   pnpm install
   pnpm db:generate
   ```
3. Start PostgreSQL 16, apply migrations, and seed sample data:
   ```bash
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   ```
4. Start the development server:
   ```bash
   pnpm dev
   ```

## Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm db:validate
pnpm build
```
