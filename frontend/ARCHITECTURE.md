# Frontend architecture

This document defines the approved target for the Marketplace frontend. Refer to [AGENTS.md](AGENTS.md) for delivery and verification requirements and [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for visual and interaction standards.

## Application and stack

Use a hybrid modular architecture in a single JavaScript React application and Vite build. Organize cross-cutting infrastructure by responsibility and business functionality by domain. Admin, Provider, and Customer have distinct route trees and layouts as their capabilities are implemented. Share primitives and domain behavior where the requirements align. Laravel remains authoritative for business rules, access, data filtering, pagination, and metric definitions.

| Area                   | Approved target                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Runtime and build      | React, JavaScript/JSX, Vite                                                                                                   |
| UI                     | Tailwind CSS, shadcn/ui, Inter, Hugeicons for Admin authentication and the application shell, and Lucide elsewhere            |
| Tables and charts      | TanStack Table and Recharts where justified                                                                                   |
| Navigation             | React Router Data Mode                                                                                                        |
| HTTP and server state  | Centralized Axios client and TanStack Query                                                                                   |
| Client state           | React state and context first, Zustand for justified shared client state                                                      |
| Forms                  | React Hook Form, Zod, and the Zod resolver                                                                                    |
| Motion                 | CSS transitions, Motion for React for Admin authentication and sidebar layout, and selective GSAP use under the design system |
| Code quality and tests | ESLint, Prettier, Vitest, and the progressive testing stack below                                                             |

The package manifest and lockfile agree on declared dependency ranges. The lockfile resolves React 19.3.1, Vite 8.4.0, Tailwind CSS 4.3.5, shadcn 4.23.1 with Base UI 1.9.0, React Router 8.5.3, TanStack Query 5.108.4, Zustand 5.1.0, React Hook Form 7.92.0, and Zod 4.6.7. These are repository observations. Build and runtime compatibility remain pending. Axios, Vitest, ESLint, and Prettier are absent from the manifest and lockfile. Existing scripts are `dev`, `build`, and `preview`.

## Folder structure and boundaries

The target organization is illustrative. Add a directory or config file when it has its first approved use.

| Path                                                             | Responsibility                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `public/`, `src/assets/{brand,images}/`                          | Public static assets and imported assets                                                         |
| `src/main.jsx`, `src/app/app.jsx`, `src/app/{providers,router}/` | Bootstrap, application composition, providers, and route assembly                                |
| `src/layouts/{admin,provider,customer,auth}/`                    | Role and authentication shells                                                                   |
| `src/pages/{admin,provider,customer,auth,errors}/`               | Route-level composition, metadata, and error views                                               |
| `src/features/<domain>/`                                         | Domain behavior, data bindings, and components                                                   |
| `src/components/{ui,shared}/`                                    | shadcn/ui primitives and shared application components                                           |
| `src/config/`, `src/hooks/`, `src/stores/`                       | Public application configuration, cross-cutting hooks, and justified shared client stores        |
| `src/lib/{api,query,formatters}/`, `src/lib/utils.js`            | HTTP, query infrastructure, formatting, and small generic utilities                              |
| `src/styles/globals.css`                                         | Global styles, theme tokens, and Tailwind integration                                            |
| Frontend root                                                    | Vite, shadcn, ESLint, Prettier, Vitest, environment example, and npm configuration as applicable |

Feature folders can contain `api/`, `components/`, `hooks/`, `schemas/`, `constants/`, `utils/`, `stores/`, and `tests/`. Use a focused `index.js` for the feature's public interface when consumers need one. Split role-specific feature APIs and components once role behavior differs. Share only the functionality that is common in practice.

Pages and the application compose features and shared UI. Layouts may consume a feature's public interface when justified. Features may consume shared infrastructure and another feature's public interface when necessary. Keep feature internals private and shared foundations independent of features and pages. Avoid circular dependencies.

Use kebab-case for new filenames and directories, PascalCase for React component identifiers, camelCase for functions and variables, `use` prefixes for hooks, and UPPER_SNAKE_CASE for true constants. Preserve filenames required by tools and documentation, exported identifiers, route paths, and contract fields as applicable. Prefer named exports for reusable modules, explicit props and callbacks, children and composition, and consistent imports using relative paths within a module or the configured `@/` alias across layers. Let pages compose feature components, feature hooks coordinate behavior, and primitives provide accessible UI building blocks. Apply ESLint and Prettier once configured.

## State, forms, and data flow

| State                                                               | Owner                                                 |
| ------------------------------------------------------------------- | ----------------------------------------------------- |
| Server data, current session, mutations                             | TanStack Query                                        |
| Shareable search, filters, sorting, pagination                      | URL search parameters where appropriate               |
| Transient interaction state                                         | Nearest React component or provider                   |
| Form values and submission                                          | React Hook Form with Zod schemas                      |
| Theme and shared preferences                                        | A scoped provider or an existing preference mechanism |
| Cross-cutting client state with demonstrated shared ownership needs | Zustand with focused selectors                        |

Use stable query keys with domain, scope, identifiers, and normalized filters as applicable. Pass cancellation signals through to requests. Choose freshness and retry policies according to the contract and the cost of stale data. Invalidate or update affected queries after successful mutations. Use optimistic updates only where reconciliation and rollback are defined. Isolate private data by session or identity and cancel and clear it on logout, account change, or loss of access. Avoid copying query data into Zustand.

Validate form inputs with Zod, pass explicit payload fields, prevent duplicate submits, and map confirmed Laravel validation fields to the form. Keep a form-level message for errors outside individual fields. Backend validation and authorization decide whether the operation succeeds.

## HTTP and authentication

Use one Axios client for the trusted Laravel API with environment-specific public configuration, JSON negotiation where appropriate, cancellation and timeouts. Configure credential and XSRF handling only for approved backend destinations. Feature API modules own endpoint paths, serialization, and contract mapping. Components consume feature hooks and state, using the HTTP client indirectly. Keep credentials and privileged settings out of Vite-exposed variables and browser storage.

Implement first-party cookie-based authentication against verified Laravel 12 Sanctum and Fortify behavior. The expected flow is CSRF initialization, sign-in, any required challenge, then retrieval of the current session and role data. Keep redirect targets internal and validated. Browser UI guards guide navigation and never grant access. Use backend-confirmed roles or capabilities to present actions, and let backend middleware and policies enforce permission. Reliably clear private data at session boundaries. See the framework reference for [Laravel 12 Sanctum](https://laravel.com/docs/12.x/sanctum#spa-authentication).

| Evidence                                     | Confirmed from source                                                                                                                                                                                                                      | Pending runtime verification                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Laravel route and middleware configuration   | Stateful API middleware is enabled. `GET /api/user` uses Sanctum and active-account checks. `GET /api/admin/me` is under the admin group, which also requires `can:access-admin`.                                                          | Response fields and success, unauthenticated, forbidden, and inactive-account behavior in the target environment                                                    |
| Existing frontend integration                | Vite proxies `/api`, `/sanctum`, `/login`, `/logout`, and `/two-factor-challenge` in development. The fetch client sends credentials. Its live admin adapter references CSRF bootstrap and the Fortify login, challenge, and logout paths. | Actual route availability and methods in the target deployment, payloads and response shapes, cookie and XSRF behavior, allowed origins, session expiry, and logout |
| Fortify configuration and frontend auth flow | Fortify declares two-factor authentication and password reset features. The UI has remember-me and challenge handling.                                                                                                                     | Two-factor branches, recovery, remember-me semantics, session duration, and Provider or Customer role contracts                                                     |

Confirm each integrated endpoint through the workflow in [AGENTS.md](AGENTS.md#api-data-and-security). The standard Laravel documentation describes framework behavior. Project-specific contracts are established by implementation and authorized runtime checks.

## Routing, errors, and performance

Use `createBrowserRouter` and `RouterProvider` in Data Mode. Compose nested layouts, route guards, lazy-loaded route modules, and route-level boundaries for failures and missing pages. Loaders can coordinate navigation or prefetch through the same TanStack Query keys and cache. TanStack Query owns server-data freshness and mutations. Preserve incoming URLs and existing routing behavior during migration.

The public, authentication, and guarded account routes share `CustomerLayout` and its single main landmark. Customer pages and project workspaces have no main sidebar. The layout moves focus to main after a completed pathname change, preserves native fragment navigation, and provides the `#customer-main` target for a future skip link.

Use mounted Customer route definitions for Navbar and Footer destinations, with React Router `NavLink` for active links and `aria-current`. Explore groups Explore All (`/explore`), Spaces (`/spaces`), Services (`/services`), and Packages (`/packages`). Creatives (`/creatives`) and Companies (`/companies`) are independent destinations. Reserved destinations stay out of rendered navigation until their routes are implemented.

The Customer overlay fixture at `/src/layouts/customer/tests/customer-portals.browser.html` is served by Vite during development. It uses the existing Customer locale provider and shared UI primitives. The app router and production build have no entry for it.

The Admin shell lives in `src/layouts/admin/admin-layout.jsx`. The shell reads the desktop sidebar default from Appearance Preferences. A single click can override it for the mounted shell. Selecting a new default in Appearance Preferences or saving a mode from the sidebar menu clears the temporary override. Reloading uses the saved default. Keep the existing stored values `expanded`, `icons`, and `hidden`. The mobile navigation drawer has independent open state.

The Appearance Preferences sheet and Settings page share the same controls and provider. Save theme choices and explicit sidebar defaults locally through that provider. The provider combines the saved motion preference with the system setting for the shell, Ask AI, and authentication entrance. Compact density and high contrast apply through centralized CSS tokens.

Use the shadcn breadcrumb for the Admin shell. Link Marketplace to the Overview route and show the sidebar section label from router metadata as the current item, including on resource detail and create routes. The account-only profile uses the Admin profile label. Keep Admin Profile in the account menu. The Ask AI header action opens the existing AI Insights report workflow.

The Admin command palette lives in `src/features/search/`. The sidebar, router, and palette use `src/config/admin-navigation.js` for Admin page labels and paths. Filter commands and pages locally and route business actions to their existing workflows. Search records through `GET /api/admin/search` using the shared Axios client and an account-scoped TanStack Query key. Debounce and cancel requests as the query changes. Render record groups in server order and validate destinations against the protected route tree. The `payment:` qualifier explicitly requests an exact payment lookup.

The canonical Admin authentication routes are `/admin/auth/sign-in`, `/admin/auth/mfa`, `/admin/auth/forgot-password`, and `/admin/auth/reset-password`. Protected Admin pages are rooted at `/admin`. Settings are under `/admin/settings` with `profile`, `security`, and `appearance` selected through the `section` query parameter. An absent or unrecognized section opens Profile. Admin reset emails use `/admin/reset-password#email=…&token=…`. The entry point scrubs new and legacy reset links before the router or telemetry starts. Recovery credentials stay in memory for the active reset page. Reloading the clean route offers a new link. Keep route definitions and guards in `src/app/router/` and `src/app/router/guards/`, respectively. Admin authentication pages live in `src/pages/admin/auth/`. Resolve return URLs against the protected route tree and preserve the query string and fragment for valid destinations.

The Admin authentication pages share `src/layouts/auth/auth-layout.jsx`. Sign-in navigates to the MFA page when Fortify requires a challenge. Frontend navigation state guides entry to the MFA page, and Fortify verifies the pending challenge. The auth feature owns separate credential and challenge forms, session and operation hooks, `auth.schema.js`, and `admin-auth.api.js`. Router guards, pages, and layout consumers import exposed UI and hooks through the feature's `index.js`.

Normalize transport and API failures at the HTTP boundary into a stable frontend error with a kind, HTTP status when available, safe message, field errors, and optional retry metadata. This is an internal shape. Map backend responses only where verified.

| Failure                    | UI behavior                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Network or timeout         | Explain the interruption and offer a deliberate retry where safe. Ignore canceled requests as user-facing errors. |
| 401 or expired session     | Revalidate or clear the session and guide the user to sign in when needed.                                        |
| 403                        | Show an access-denied state and prevent private content from remaining visible after permissions are lost.        |
| 404                        | Show an appropriate missing route or resource state.                                                              |
| 409                        | Show the conflict and refresh relevant data before the user decides whether to retry.                             |
| 419                        | Recover through the verified CSRF/session flow and avoid automatic replay of unsafe writes.                       |
| 422                        | Map confirmed validation messages to relevant fields and show a form-level fallback.                              |
| 429                        | Communicate the rate limit and honor verified retry metadata when available.                                      |
| 5xx or unexpected response | Show safe recovery guidance and exclude internals from user messages.                                             |

Lazy-load feature routes and heavier components where useful. Paginate and filter through backend contracts, scope query subscriptions, and measure before adding memoization or other optimizations.

## Testing architecture

Use Vitest for critical logic such as error normalization, schemas, query keys, formatting, and meaningful state transitions. Keep targeted tests near their owning feature or library, under `tests/` where useful. Use Postman and Laravel tests for integration evidence. Prefer Playwright CLI for routine browser verification and reserve Playwright MCP for justified complex interactive debugging. Follow the browser workflow and release gates in [AGENTS.md](AGENTS.md#testing-and-release-gates).

Introduce React Testing Library when component behavior warrants it and Lighthouse for targeted performance investigations. Defer Playwright Test automation, axe-core, MSW, GitHub Actions, screenshot baselines, and coverage reporting until their need and scope are approved. Start with focused mocks when appropriate. Create supporting directories and scripts alongside an actual use case.

## Controlled Rebuild with Selective Reuse

The current frontend is an Admin-oriented application with `app/`, `components/`, `features/`, `services/`, `store/`, and `styles/`. It already uses Data Mode, TanStack Query, and a preference provider. It has a fetch transport and a mock-data path. Vite has React and Tailwind plugins and an `@` alias. The existing shadcn preset uses `base-luma`, CSS variables, and a Neutral base. These observations describe the baseline, separate from the approved target.

Audit existing functionality and files before implementation. Classify each candidate as retain, relocate, refactor, replace, propose removal, or investigate. Review reusable UI primitives, assets, working integrations, and saved settings against the approved architecture. Verify preserved behavior before retiring an implementation. Add shared patterns with their first real use and get separate approval for every implementation scope.

Sequence the work through existing-frontend audit, frontend and design foundations, API and authentication foundations, Admin authentication and shell, shared management patterns, dashboard and management features, advanced supported Admin features, Admin acceptance, then Provider and Customer expansion. Introduce capabilities as backend support is verified.

## Architecture decision records

All 14 decisions are approved. Implementation and verification status is tracked separately.

| ID      | Decision                                                       | Rationale                                                                                                                        |
| ------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| ADR-001 | Hybrid modular architecture                                    | Domain ownership and shared infrastructure give features clear boundaries.                                                       |
| ADR-002 | Single React application                                       | One build shares infrastructure while role layouts support distinct experiences.                                                 |
| ADR-003 | Responsibility-based root folders                              | Composition, shared foundations, and features have predictable locations.                                                        |
| ADR-004 | Domain-based feature modules                                   | Keeping related API, UI, and logic together limits cross-feature coupling.                                                       |
| ADR-005 | Kebab-case files and folders                                   | Consistent paths reduce naming churn while tool-required names are preserved.                                                    |
| ADR-006 | Composition-first components                                   | Small primitives and feature components can be reused with clear responsibilities.                                               |
| ADR-007 | State ownership by responsibility                              | URL, React, TanStack Query, form state, and justified Zustand stores each serve a defined purpose.                               |
| ADR-008 | Axios with a centralized client                                | One transport boundary governs credentials and normalization while features own their contracts.                                 |
| ADR-009 | React Router Data Mode and verified permissions                | Nested routing, loaders, and guards coordinate navigation with backend-authorized access.                                        |
| ADR-010 | SOLID, ESLint, Prettier, and normalized errors                 | Consistent code and predictable error paths simplify maintenance and recovery.                                                   |
| ADR-011 | Research-driven UI/UX governance                               | Role workflows and evidence guide interface decisions. See [AGENTS.md](AGENTS.md#design-review-and-tools).                       |
| ADR-012 | Centralized design system                                      | Shared tokens preserve identity across roles and themes. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for the current brand palette. |
| ADR-013 | Simplified, progressive testing and quality gates              | Critical behavior is verified early and infrastructure expands as justified.                                                     |
| ADR-014 | Final architecture and Controlled Rebuild with Selective Reuse | An audited, staged transition establishes the target while preserving valuable working behavior.                                 |

## Customer public scrolling

Mount one document-root Lenis instance at the Customer public route boundary. The landing page uses a single managed animation frame loop and wheel interpolation at 0.16 for a quick settle. Browser scrolling owns touch, keyboard, anchors, and history restoration. Keep local gallery gestures and nested scrolling native. Suspend wheel smoothing behind modal overlays, leaving the dialog primitive responsible for the native scroll lock. Reduced motion removes the instance. Keep future sections on native scroll measurements and leave operational and authentication routes outside this boundary.
