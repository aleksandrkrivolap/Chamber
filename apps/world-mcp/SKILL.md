---
name: chamber-import
description: Adapt a local browser game to GNT/1, stage a private Chamber draft and publish only after owner review.
---

1. Confirm the MCP root is the intended game. Work on a dedicated copy. Read
   project instructions, then inspect its render loop, inputs, assets, scoring,
   persistence and win condition. The editor changes files; MCP never runs them.
2. Call analyze with the entry and explicit includes. For a browser port export
   mount(canvas, network), exchange peer positions with network.sync and draw
   the returned peers. Use the game's actual width and course length. Do not
   describe that as server-validated physics, timing or wins.
3. For shared outcomes use the native SDK entry and include server.json and
   world.json explicitly when present. Keep rendering, audio and input local.
   Send intents, never trusted scores. Use supported server actions and verify
   them against the SDK. If the host cannot express a rule, report the gap;
   do not silently replace it with client scoring or upload arbitrary Rust.
   For ordered checkpoint duels, see guide.sprint and guide.frames. The
   race preset takes server.json alone and uses built-in movement.
4. Re-run analyze and inspect with identical options. Check the file list
   for private material, permissions and missing assets. Never include login
   files or secrets. Test on disposable data with two players and a reconnect.
   Record what actually ran, limitations and failures. Stop on failed checks.
5. Ask the owner to open the login URL and verify the code, profile and scope.
   Confirm with worlds. Create an unlisted world only on request. Use review
   for the current base. Never overwrite a pending job. Stage the exact inspected
   fingerprint. Compare review(draft:true) with the job, base and fingerprint.
6. Show the owner the proposed version, files, tests and limitations. Wait for
   explicit approval of this candidate. Call release only for that job and base.
   If synced is false, report pending activation; do not republish. Verify the
   live revision, then issue one invite per requested guest. Do not log tickets,
   list the world, or share a link with third parties automatically. Logout
   when finished; an import grant cannot reopen a previous world.
