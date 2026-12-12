# Frontend development instructions

These instructions apply to work under `frontend/` and supplement the repository-wide [AGENTS.md](../AGENTS.md). The Marketplace serves Admin, Provider, and Customer roles. The frontend presents data and manages interactions. Laravel owns business rules, eligibility, and authorization.

## References and approval

- Use [ARCHITECTURE.md](ARCHITECTURE.md) for application structure, coding standards, integration, and architectural decisions. Use [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for visual and interaction standards.
- Inspect the current branch, working tree, applicable instructions, and relevant code before proposing changes. Establish which behavior and existing work must be preserved.
- Get explicit approval for the exact files and intended actions before creating, editing, moving, or deleting files. Stop before expanding scope, including changes to backend files, shared contracts, configuration, dependencies, schema, or generated files. Approval of an architecture or roadmap does not authorize implementation.
- Surface conflicts among the request, approved architecture or design, and actual backend behavior before implementing the affected work. Obtain approval for any required scope or contract change.
- Use SOLID, single responsibility, DRY, KISS, and YAGNI to favor small, focused changes. Reuse existing code and components where they fit. Remove debugging code and avoid unrelated formatting or refactoring.

## Development workflow

1. Inspect the relevant entry points and establish current behavior. For integrated features, inspect Laravel routes, middleware, requests, resources, and applicable tests.
2. Define acceptance criteria, show the exact file scope, and secure approval before writing. Identify checks that require a separate authorization or environment.
3. Implement the smallest complete change. Preserve working behavior, API contracts, identifiers, and saved preferences unless an approved requirement changes them.
4. Run focused checks through the normal entry points. For significant UI changes, include browser verification. Review failures and fix in-scope defects before reporting completion.
5. Review the diff and status against the approved scope. Report what was verified and any remaining limitations before requesting Git delivery.

## API, data, and security

- Confirm endpoints, methods, payloads, response fields, status codes, pagination, filters, and authentication and authorization behavior as applicable. Use the [Laravel 12 documentation](https://laravel.com/docs/12.x) as the primary framework reference and the application as the source for project-specific behavior.
- Use Postman against an authorized environment and existing Laravel tests to verify newly integrated endpoints. Include success, validation, unauthenticated, forbidden, missing-record, and applicable list and mutation cases. Record pending checks when runtime verification is unavailable. A mock, proxy entry, or route declaration alone is insufficient evidence of runtime behavior.
- Use explicit test/demo data sources. Production UI must never silently fall back to fictional data. Mock external AI calls in automated tests. Obtain separate approval for live or paid calls and keep test workflows from sending real payments or messages.
- Keep secrets, credentials, tokens, raw exceptions, and unnecessary personal data out of client configuration, storage, reports, screenshots, logs, and Git. Verify sensitive access and state changes on the backend.
- Follow the root database rules. Before any authorized database-writing test, verify the Oracle MySQL 8.0.46 reference environment, host, port, database name, and account scope. Use an isolated test database and owned fixtures. Development writes, migrations, schema changes, database setup, and destructive operations require the relevant separate approvals.

## Design review and tools

- For major interfaces, research the user role, workflow, comparable patterns, and existing components. Use findings to justify hierarchy, navigation, density, and responsive behavior. Review the design before committing to broad implementation.
- Remove generic dashboard decoration, filler labels, repetitive card grids, and gratuitous motion. Make content and controls support the user's task.
- Review major interfaces from five perspectives covering product workflow, visual design and design-system consistency, accessibility and responsiveness, frontend engineering and performance, and QA and security. Use separate reviewers or agents when authorized and available. Record the evidence for each applicable perspective.
- Load only the skills and tools relevant to the current task. Prefer Playwright CLI for routine browser automation. Use Playwright MCP only when complex interactive debugging warrants it, and state why. Continue using Postman and Laravel tests for API verification. Report tool gaps and any equivalent checks used.
- Check the manifest, lockfile, and version compatibility before proposing a dependency. Obtain approval for dependency installs, updates, or removals and their exact file effects. A library's presence in the approved stack does not require immediate adoption.

## Testing and release gates

- During development, run targeted checks with the tools available for the approved scope. Prioritize authentication and permissions, validation, error normalization, data isolation, critical mutations, and regressions in changed behavior. Run the full applicable regression before release.
- Use Vitest for critical frontend logic, ESLint and Prettier for code checks, and Vite for the production build. Once the scripts are introduced through approved foundation work, `npm run check` will run lint, format check, non-watch tests, and build. Check which scripts actually exist before reporting results.
- Run lint, focused tests, and the production build before browser verification. Verify the browser after meaningful implementation milestones and retest affected behavior. Reuse a session within the same authorized environment and test identity when safe. Use isolated test accounts and separate sessions when switching roles or accounts.
- Inspect relevant elements, network requests, and console errors. Use full-page snapshots, screenshots, and traces when they provide needed evidence. Store browser artifacts outside the repository and keep credentials, reset links, cookies, and private session information out of artifacts and reports.
- Before final feature acceptance, verify the affected flows across responsive layouts and Light, Dark, and System themes. Check critical interactions, pending and failure states, keyboard navigation, focus, and WCAG 2.2 AA contrast. Report actual results and remaining gaps concisely. Token efficiency never waives a mandatory quality gate.
- Before release, confirm that acceptance criteria, applicable API and behavior checks, design review, accessibility checks, and the production build pass. Use the approved UI/UX quality target of 90/100 for significant work with evidence for the rating. Critical defects block release regardless of score.
- Report implemented behavior, exact changed paths, check results, security or accessibility findings, blockers, and Git status. Distinguish passed, failed, blocked, and inapplicable checks. Give the reason for checks skipped or pending.

## Git and preservation

- Preserve existing tracked and untracked work, including `Marketplace_Backend_Documentation.md`. Never discard, reset, or overwrite user changes to simplify delivery.
- Check existing local and remote-tracking branch names before proposing a branch. Create or switch branches, stage, commit, push, merge, or open pull requests only with authorization for the action.
- Review staged and unstaged changes and include untracked paths in the final scope check. When authorized to stage, use exact approved paths and review the staged diff. Keep commits focused and exclude credentials, environment files, database dumps, and temporary artifacts.

## React Engineering Standards

- Follow official React documentation (https://react.dev/) and established React community best practices.
- Use the existing Admin frontend as the implementation reference for naming, architecture, composition, API integration, and state ownership.
- Preserve approved architecture. Report existing anti-patterns instead of copying them.
- Apply SOLID, SRP, DRY, KISS, YAGNI, composition, colocation, and secure-by-design principles pragmatically.
- Prefer the simplest correct implementation. Avoid premature abstractions, unnecessary hooks, wrapper components, dependencies, and files.
- Give each file a single, clearly defined responsibility.
- Follow React purity, immutability, Rules of Hooks, and state ownership principles.
- Avoid redundant state, unnecessary effects, and premature memoization.
- Keep UI, API contracts, state management, and business responsibilities appropriately separated.
- Reuse existing components and infrastructure before introducing alternatives.
- Keep Laravel authoritative for business rules, authorization, pricing, and eligibility.
- Follow official documentation for the installed library versions.
- Never suppress lint errors to hide implementation defects.
- Preserve Admin and Provider behavior during Customer development.
- Follow existing approval, testing, security, Git, and token-efficiency requirements.

## Token Efficiency Rules

- Inspect only files directly relevant to the current task.
- Avoid full repository scans unless necessary.
- Prefer targeted searches over reading entire directories.
- Reuse previously verified findings when the relevant code has not changed.
- Read documentation selectively.
- Avoid redundant tool calls and repeated file reads.
- Activate only skills and MCP tools required for the task.
- Do not spawn subagents unless explicitly approved or clearly justified.
- Avoid unrelated refactoring and speculative improvements.
- Run targeted tests during development and broader required checks before integration.
- Limit command output to relevant information.
- Never read secrets or unnecessary generated files.
- Keep progress updates and final summaries concise.
- Stop after satisfying the approved acceptance criteria.
- Report blockers instead of entering repetitive, unproductive retry loops.
- Never compromise security, correctness, authorization, or required testing to reduce token usage.
