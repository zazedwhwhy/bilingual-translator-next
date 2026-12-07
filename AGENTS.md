# Folio

Folio turns sentences saved from a page or video into English lessons. The [desktop guide](desk/README.md) follows the user from installation through browser pairing and review.

- For scheduling, AI-generated questions or source review, consult the [daily lesson design](docs/daily-ai-learning.md) and [vocabulary study notes](docs/baicizhan-vocabulary.md).
- For browser capture, library storage or provider requests, trace the relevant flow in the [data-flow notes](docs/data-flow.md). The [FluentRead integration notes](docs/fluentread-folio-integration.md) cover how the companion reads the original sentence and its translation.
- Use `npm test` for the extensions and shared learning logic, and `npm --prefix desk run check` for desktop TypeScript. The [desktop package workflow](.github/workflows/desktop.yml) builds and exercises the packaged app on each OS with a temporary library. Record browser, hardware and paid-provider checks separately.
- For a release or rollback, follow the version tags in the [project README](README.md#version-history). Preserve published tags and user libraries.

Use the [glossary](GLOSSARY.md) and [architecture decisions](docs/adr/) when changing how the app models a word sense or records an answer. The [domain guide](docs/agents/domain.md) explains when to add a decision. Local specifications live under `.scratch/`. See the [issue tracker](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md) when working on an issue.
