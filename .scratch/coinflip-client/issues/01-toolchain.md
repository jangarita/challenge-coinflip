# 01: Toolchain for the client

**What to build:** The client package exists and runs. One install at the repository root brings up
the client with a dev server that proxies the WebSocket to the mock server, TypeScript in strict
mode, Vitest, ESLint and Prettier scoped to the client, and PixiJS booting an empty canvas. The
dev server serves the client page, the recursive workspace test command runs the server suite
next to the client suite, and the lint run is clean. The mock server and its text-mode test page
are not modified.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The root install brings up the client package, and the dev server serves the client page with a WebSocket proxy to the mock server. Verified: the page answers 200 and a `hello` sent through the proxy gets a `welcome` from the mock server.
- [x] TypeScript runs in strict mode and the typecheck passes for both packages.
- [x] The client suite runs with Vitest through the recursive workspace command, next to the server suite. Verified: the recursive command runs both, and the server suite stays green with 50 tests.
- [x] ESLint and Prettier run on the client package only and report no problems.
- [x] PixiJS boots the canvas with no console error, the canvas follows the device pixel ratio, and a placeholder is drawn so the render path is visibly working.
- [x] The client package exposes one-command scripts for dev, build, test, typecheck, lint and format, and the mock server is untouched.
