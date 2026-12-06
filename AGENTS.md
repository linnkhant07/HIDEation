# HOP engineering conventions

HOP (Hide or get Punished) is Linnkar Studios’ browser-based 3D hide-and-seek game for five to six players. Linn and Ark share this repository. Pre-Sprint 0 establishes tooling only. The game stack and interfaces will be decided in Sprint 0.

## Skills

Start with the task and the repository’s decisions. Use the smallest relevant skill set from [.agents/skills](.agents/skills/README.md). HOP conventions and accepted architecture decisions govern how upstream recommendations are applied. Read supporting files on demand. Check tool availability and permission before delegating or invoking external services. Use the direct workflow when a specific agent feature is unavailable.

## Interfaces and ownership

- Before parallel implementation, agree on the contract, owner, producers and consumers, and a testable acceptance condition. Record shared decisions in `docs/` and put contracts beside their owning code once it exists.
- Give each state transition, wire format and validation rule one owner. Agree on message versions, authority, timeout and error semantics before changing shared contracts. Coordinate contract changes with the other developer and update all affected consumers and fixtures.
- Develop against contract-shaped mocks and deterministic fixtures when another component is pending. Exercise both the mock and real adapter against the same contract once available. Keep fixtures synthetic and secrets out of them.
- Favor established project patterns and the simplest implementation that satisfies the contract. Share logic when it represents the same rule. Introduce an abstraction when it removes demonstrated complexity or preserves a boundary.

## Branches and review

- Use a focused branch per task, such as `codex/<topic>` for Codex work. Keep `main` as the shared baseline. Use a separate worktree and nonoverlapping write scope for concurrent changes. Run onboarding inside each new checkout or worktree.
- Parallelize independent slices after agreeing on the contract. Record ownership and integration order. One owner resolves overlaps and runs integrated verification. Review-only workers can share a read-only view.
- Coding agents omit agent co-author trailers from commits they create.
- Open a focused PR with the intent, changed contracts, verification commands and outcomes, and known gaps. Give the other developer a review pass before merging shared-interface, dependency, or security changes. Review user behavior, failure paths, regressions, and evidence.

## Testing, dependencies and security

- Verify behavior at the normal entry point. Run the relevant automated checks and a targeted smoke test in the running app for observable changes. For multiplayer changes, include the relevant clients and check affected convergence, reconnect, or failure paths. Use seeded state and controlled time where applicable.
- Record commands, results, and relevant screenshots or diagnostics. Compilation is one check. A claim that a feature works requires observed behavior or a test that asserts the acceptance condition. Label any skipped check and why.
- Pin tool versions, commit lockfiles and preserve licenses. Review dependency changes, install scripts, hooks, and external access before adopting upgrades. Keep sandbox and workspace trust settings intact.
- Keep credentials in local environment variables or the agent’s secret store. Keep logs, screenshots and fixtures free of credentials. Send only public library names and questions to documentation services. Review browser targets and use the HOP dev server and test fixtures for automation.
- Update onboarding and interface documentation when behavior, prerequisites, or the public contract changes. Write down durable architecture decisions with their rationale and owner.

A feature is complete when the acceptance conditions are demonstrated, relevant checks pass, documentation is current, and known gaps are reported. A sprint is complete when both developers have reviewed the integrated result, demonstrated the sprint acceptance criteria from a reproducible checkout, and recorded unresolved items with owners.
