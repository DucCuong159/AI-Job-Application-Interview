# AI Career & Interview OS

Monorepo starter built with `pnpm` workspaces, Next.js 16 (App Router), TypeScript Strict Mode, Tailwind CSS v4, and PostgreSQL 16 (Docker Compose).

## Monorepo Structure

- `apps/web` — Next.js 16 App Router starter application (`@career-os/web`)
- `packages/shared` — Shared constants, helpers, and Zod contracts (`@career-os/shared`)
- `docker-compose.yml` — Local PostgreSQL 16 service (`postgres:16-alpine`)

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
3. (Optional) Start PostgreSQL 16 locally:
   ```bash
   pnpm db:up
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
pnpm build
```
