# Checking Files imports

From the repository root after installing locked dependencies, run:

```sh
npm run check:architecture -w @usecloud/files
```

The Files frontend job runs this command before building. ESLint applies the
repository's layer and public API rules to Files source. The existing TypeScript
graph checker in Core tooling resolves `src` relative to the workspace running
it. It checks local runtime imports and re-exports, including literal dynamic
imports, excluding declaration files, tests and type-only declarations. It
does not load the Core application or require a running service.

Consumers outside the file-entry slice import from `@/entities/file-entry`.
Inside that slice, import queries directly from `./queries`. Importing the
public index from Destination would create a runtime cycle because the index
also exports Destination. Keep types marked with `import type` when used alone.
