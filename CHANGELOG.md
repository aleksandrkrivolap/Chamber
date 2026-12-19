# Chamber releases

## Core 1.0.0

First tagged source release of the independent multiplayer host. Core 1.0 refers to the self-hosting baseline, not every feature in the [product roadmap](docs/ROADMAP.md). GNT/1 and World SDK versions are independent.

- Run the Rust host, browser client and SQLite storage on one machine. The default compatibility mode adds Node for Sundown Drive and advanced modes.
- Use the local MCP bridge to inspect a dedicated project, stage changes, verify a draft and publish to your own host.
- Test a six-gate duel with server-checked movement, one winner and progress that survives restart. Compare the solo and multiplayer implementations in [Gate Rush](examples/gate-rush).
- Use SDK 3 rules for inventory and rewards and SDK 4 for bounded scoring programs.

See [Getting started](docs/README.md) and the [runtime comparison](docs/SELF_HOST.md). This is a source release for a trusted operator. It does not include hosted accounts, managed infrastructure, a model subscription or third-party world projects.
