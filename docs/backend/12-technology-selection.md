# Backend Technology Selection

> **Host selection superseded (2026-12-23):** Hono/Node remains the backend framework/runtime choice, but this document's Azure App Service B1 host references are historical. The selected host is an Azure Linux VM; use `docs/production/07-deployment-authority-and-release-contract.md` and `docs/production/10-azure-linux-vm-backend-deployment.md` for current deployment guidance.

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
The framework comparison and selection are documented. No package was installed; implementation status is NOT STARTED.

## Selection

Use **Hono + `@hono/node-server` + `@hono/zod-openapi`** in `/backend`, compiled TypeScript running as a single Node 24.x application on the selected Azure Linux VM. Use Zod route schemas to validate query/path/header/body inputs and declare response schemas in versioned OpenAPI 3.1; assert response DTOs in tests (the OpenAPI middleware's response schema is documentation, not automatic runtime output validation). Keep one framework only. Do not add Express/Fastify/NestJS beside it. VM SKU and capacity require separate approval and measurement.

The former `ARCHITECTURE.md` Hono proposal is preserved as a framework candidate, not as a Cloudflare hosting decision. Hono's Node adapter is the selected deployment adapter; do not export this API as a Cloudflare Worker.

No runtime memory, startup, throughput or cost benchmark was run. Hono is selected for the small route-oriented surface, standards-based handler model, existing TypeScript/Zod project compatibility, integrated schema/OpenAPI path and test ergonomics, not for an unmeasured performance number. B1 capacity must be load/memory-tested before production.

## Framework Comparison

| Candidate | B1/Node compatibility | Memory/startup | TypeScript | Validation | OpenAPI | Testing | Maintainability / decision |
|---|---|---|---|---|---|---|---|
| **Hono** | Node adapter (`@hono/node-server`) serves a standard Node HTTP listener; App Service accepts a Node app listening on `PORT`. Keep runtime adapter explicit. | Framework is API-minimal in design; no verified B1 measurements. Node, route modules, SDKs, Auth, DB pools, logs and worker concurrency dominate real footprint and must be measured. | Typed request context and inferred route handlers. | `@hono/zod-openapi` validates declared JSON/form inputs through Zod. Undeclared body types are not validated; explicitly bound bytes/content types and reject unsupported body types. | `@hono/zod-openapi` provides schema-linked OpenAPI 3.0/3.1 docs and bearer schemes. Keep generated document as contract, not a manually duplicated list. | `app.request()` supports request/response tests without binding a real port; add separate Node adapter/startup/integration tests. Existing repo uses Vitest. | **Selected.** It continues a useful historical Hono proposal while changing runtime/hosting. Must verify library version/Zod compatibility/maintenance before pinning. |
| Fastify | Native Node HTTP server, TypeScript route API, suitable for App Service. | Designed as low-overhead, but no Brintellio/B1 benchmark exists. Core plus plugin/schema stack must be measured. | Supported; official docs note type definition gaps can occur. | Built-in Ajv/JSON Schema validation and response serialization. Zod needs a third-party type provider/custom integration; avoid divergent duplicate schemas. | Mature `@fastify/swagger` integration generates OpenAPI from route schemas; this adds plugin/type-provider decisions. | `inject()` supports route tests; robust Node testing story. | Strong alternative; not selected because current code/contracts use Zod and HonoJS-maintained Zod/OpenAPI middleware ties route schemas to the OpenAPI document without making a second schema language primary. Revisit only if Hono maintenance/interoperability fails evidence tests. |
| Express | Standard Node runtime, highly familiar/mature, App Service compatible. | Small/minimal starting surface, but production needs separately composed parsing, validation, security and documentation middleware. No measured B1 data. | Works with TypeScript through type packages; composition is developer-controlled. | No integrated schema validation; select and configure an additional validator. | Separate Swagger/OpenAPI tooling and schema synchronization required. | Many mature test tools; supertest/Node tests require chosen stack. | Mature option but creates more independently selected middleware/contracts; not needed for this API. |
| NestJS | Node TypeScript framework; App Service compatible when running on supported Node LTS. | More modules/DI/decorator/adapter abstractions and a larger dependency surface than a direct Hono route app by design; no runtime memory/startup measurement for B1. | Deep TypeScript and DI conventions. | Pipes/validators are built in but depend on selected validation package and setup. | Integrated Swagger module. | Comprehensive testing/module patterns. | Too much framework structure for a small API on a constrained fixed B1 unless the product grows to a team/module scale that justifies it. Not rejected for inability to run. |

Comparison is qualitative and based on current official docs linked below, not synthetic benchmark claims. Fastify's own documentation describes schema validation/serialization and a third-party Zod provider; Hono's maintained HonoJS middleware provides route-bound Zod/OpenAPI. Re-evaluate dependency versions when implementation is explicitly requested.

## Runtime and Build Decisions

- Target **Node.js 24 LTS** on Linux App Service, subject to a fresh `az webapp list-runtimes --os linux` check for the selected target at deployment time. The current frontend package engine range includes Node 24; no Azure account/runtime query was run. Microsoft's App Service guidance explicitly requires querying the supported Linux runtime list before selecting the runtime. Linux App Service processes are 64-bit.
- Node 24 is also within the frontend's declared `package.json` engine range (`>=24.0.0 <26.0.0`) and is a compatible modern TypeScript runtime. Phase 01 used Node 26; configured Playwright E2E correctly refuses Node 26.
- Use a separate backend `package.json` and npm lockfile beneath `/backend`; keep root frontend dependencies/lockfile and hosting scripts untouched. Build/deploy only the backend artifact. Both apps still live in the same Git repository and VS Code workspace.
- Pin supported major/minimum engine in backend metadata and lock dependencies to exact resolved versions. Do not use `latest` in deploy artifacts. Select security-updated patch versions at implementation time.
- Build TypeScript once, start compiled Node output using `process.env.PORT`; no development server/transpilation watcher in production. Use TLS termination from App Service and correctly validate forwarded protocol only if needed.
- Keep production dependency graph small: one Hono adapter, one Zod/OpenAPI package, verified Supabase client, JWT verification strategy, and existing approved logger/test/build tools. No duplicate ORM or migration engine.
- Error handler returns bounded, stable error codes/request ID; validation messages and provider internals are not exposed. Request/response schemas define output allowlists and maximum payloads.
- API tests combine fast in-process Hono contract tests, real HTTP server adapter/health tests, Supabase mock tests, and later isolated database RLS and browser BFF integration. `app.request()` tests alone do not prove App Service behavior.

## Recommended Backend Layers

- **HTTP adapter:** Hono routes, validation, request IDs, rate budgets, generic error mapping.
- **Auth/policy:** Supabase token verification, owner/workspace membership and Free/Pro entitlement checks; never trusts caller UUID/plan.
- **Use cases:** Source/evidence/knowledge workflow orchestration; no React dependency.
- **Repositories:** Supabase Postgres/Data API with actor JWT/RLS; narrowly privileged job operations isolated from request CRUD.
- **Adapters:** Storage, approved source APIs, AI, Polar/Monetag and background task executors, each disabled until official contracts and terms are verified.
- **Contracts:** OpenAPI v1 generated from Zod schemas, one stable error/pagination/idempotency convention, frontend client types generated from this artifact.

## Official References

- [Hono on Node.js](https://hono.dev/docs/getting-started/nodejs)
- [Hono validation](https://hono.dev/docs/guides/validation)
- [Hono request testing](https://hono.dev/docs/guides/testing)
- [Hono Zod OpenAPI middleware](https://github.com/honojs/middleware/tree/main/packages/zod-openapi)
- [Fastify validation and serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)
- [Fastify TypeScript / type providers](https://fastify.dev/docs/latest/Reference/TypeScript/)
- [Fastify Swagger/OpenAPI plugin](https://github.com/fastify/fastify-swagger)
- [Express middleware model](https://expressjs.com/en/guide/using-middleware.html)
- [NestJS TypeScript/Node requirements](https://docs.nestjs.com/first-steps)
- [Azure Node.js runtime and port configuration](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs)
