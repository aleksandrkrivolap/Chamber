# Studio development and configuration

Run commands from the repository root. The next two options run the original browser prototype, not the standalone game host or the managed portal. To join the multiplayer Studio scenes on Core, use [self-hosting](SELF_HOST.md).

Both development adapters require a world-scoped access key. Run
`node scripts/studio-key.mjs default owner` locally. Put only the printed
`CHAMBER_STUDIO_GRANTS` assignment in the ignored root `.env` (Node) or
`apps/worker/.dev.vars` (Worker). Paste the separate private key into Studio.
It expires after 24 hours. Never put a key in a VITE variable, URL or repository.
See [roles and rotation](ARCHITECTURE.md#studio-storage-boundaries-development-api).
Without a grant the editor and room socket are closed.

## Studio development with PostgreSQL

The original simulation rooms use a separate Node API and browser-side simulations. Use this setup for agent files, events, chat and snapshots. For the multiplayer examples above, use `pnpm live` instead.

Use Node 22.13+ with Corepack, and Docker for the default PostgreSQL server.

```bash
git clone https://github.com/aleksandrkrivolap/Chamber.git
cd Chamber
corepack pnpm install --frozen-lockfile
corepack pnpm db:up
corepack pnpm start
```

Open http://localhost:5173 and enter the key. The Node server and Compose database port default to loopback. For another Vite port set CHAMBER_STUDIO_ORIGIN to the exact client origin and restart Node.

## Studio development with Cloudflare

After installing dependencies, run `corepack pnpm dev:edge` to build the client, apply local D1 migrations and start Workers Static Assets, the API and Durable Objects on http://localhost:8790. Leave `VITE_API_BASE_URL` unset. This path requires no PostgreSQL, cloud account or remote writes.

The Worker config uses a placeholder D1 ID. Use an isolated database and apply the migrations under `apps/worker/migrations` when configuring your own environment. Keep this development stack private. See [storage and server boundaries](ARCHITECTURE.md).

## Studio development configuration

Copy the example environment file when you want explicit local settings:

```bash
cp .env.example .env
```

Defaults:

```text
DATABASE_URL=postgres://chamber:chamber@localhost:55432/chamber
CHAMBER_API_PORT=8787
CHAMBER_API_HOST=127.0.0.1
CHAMBER_STUDIO_ORIGIN=http://localhost:5173
CHAMBER_STUDIO_GRANTS=[]
# Optional when the API runs on a different origin
# VITE_API_BASE_URL=https://api.example.org
```

## Gameplay input

Both browser clients load [game-input.js](../apps/client/game-input.js).
Include it once in each playable document, including isolated game frames;
input events do not bubble to the embedding page. It suppresses accidental
selection and browser zoom gestures without consuming game taps. Keep game
surfaces on `touch-action: none` and scrollable panels on `pan-y` or `pan-x pan-y`.
Text editors and code remain selectable. Use `data-allow-select` for other
copyable values. This is a client convention, not a wire protocol change.

## Branding and domains

Set the public name, icon path and two accent colors in [brand.json](../brand.json).
Place the icon in `apps/client/public/`. Both the standard client and live world
pages use this favicon, including new worlds. Restart Vite or rebuild to pick up changes.
For a one-off build, run `BRAND_NAME="Example Worlds" corepack pnpm build`.
Use the configured title for new product labels. Keep display names out of
saved agent content, storage keys, protocol identifiers and database names.
The repository, package metadata, documentation and legacy identifiers keep
their project names independently of an installation's branding.

In development the API defaults to `http://localhost:8787`. Production builds
request `/api/` on the current origin. Serve the app at the domain root and
route the API there, or set `VITE_API_BASE_URL` before building for a separate
API host (omit `/api`). Check existing environment overrides before moving.
Changing the hostname still requires DNS, TLS and routing changes. Browser
preferences in local storage stay on the old origin.

The Studio API no longer exposes a terminal, even in development. Use your local shell.
To test both adapters with disposable data, see [the Studio test procedure](ARCHITECTURE.md#studio-storage-boundaries-development-api).

## Scripts

| Command | Description |
| --- | --- |
| `corepack pnpm selfhost` | Build the game client and run the independent Rust + Node host on port 8800. |
| `corepack pnpm selfhost:native` | Build an embedded client and run the [standalone Rust subset](SELF_HOST.md#native-runtime). No Node at server runtime. |
| `corepack pnpm live` | Build and run the guest lobby and Sundown Drive on port 8790. |
| `corepack pnpm start` | Start the client and Node API together. |
| `corepack pnpm dev:edge` | Run the Cloudflare variant locally. |
| `corepack pnpm test` | Run protocol and room tests. |
| `corepack pnpm dev` | Start the Vite frontend. |
| `corepack pnpm api` | Start the local Chamber API. |
| `corepack pnpm db:up` | Start Postgres through Docker Compose. |
| `corepack pnpm db:down` | Stop the local database stack. |
| `corepack pnpm build` | Build the client, check Node syntax and dry-run the Worker bundle. |
| `corepack pnpm preview` | Preview the production build locally. |
