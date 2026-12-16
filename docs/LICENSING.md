# Licensing Chamber and publishing worlds

Chamber's engine and accompanying documentation use the [MIT License](../LICENSE).
This guide explains how to share work built with Chamber. The linked licenses
govern their respective materials.

## Running a server or distributing the engine

The [MIT terms](https://opensource.org/license/mit) allow private and commercial
use, modification, hosting, redistribution and sale. Include Chamber's copyright
and permission notice in all copies or substantial portions of the software.
An easy way to do that is to ship the full LICENSE with distributions, including
browser builds that contain Chamber code. Preserve applicable dependency notices too.

MIT allows developers to keep modifications private. It does not require them to
publish server changes or contribute improvements upstream. This gives community
servers, mod authors and independent studios room to experiment.

## Publishing a world or mod

[Chamber Vision](VISION.md#share-worlds-and-branch-experiments) distinguishes a
clean fork from a snapshot branch. Releasing to a server, listing in a directory,
granting reuse rights and distributing a standalone build are separate decisions.

Creators choose terms for the original work they control. Using Chamber does not
automatically put a creator's world under MIT. A public server lets people play
under its admission rules. Permission to copy and republish a world depends on
the licenses and permissions covering its contents.

For a world designed to be forked, we recommend these choices:

| Material you own | Suggested terms | What to include |
| --- | --- | --- |
| World scripts, plugins and mod code | [MIT](https://opensource.org/license/mit) | Your copyright notice and the MIT text |
| Maps, original models, music and writing | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Credit, source, license link and any changes. Preserve supplied notices and avoid additional restrictions. |
| Assets you want others to reuse without attribution | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Identify the files covered by the public domain dedication. |

These are optional choices. Record the terms for each part of the package and
keep third-party credits, license texts and source links with it. Check that
every included component permits the intended redistribution, modification and
commercial use before advertising a world as freely remixable.

For example, a racing world could ship MIT race logic and a CC BY track. A
fork can change the lap count and redesign the track while keeping the code
notice, crediting the artist, linking the license and identifying the edits.
If the soundtrack only permits playback on the original server, leave it out
of the download and provide a replacement.

## Live data and agents

Publish a clean world definition by default. A snapshot export needs a separate
review of permissions and privacy. Exclude credentials, private conversations,
players' agent files and memories. A license for game code grants no access to
someone else's account, inference subscription or live agent.

## Included model

The files `apps/client/public/models/RobotExpressive.glb` and `AgentPrefab01.glb` through
`AgentPrefab10.glb` in the same directory are copies of
[RobotExpressive](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive)
by Tomas Laulhe (Quaternius), modified by Don McCurdy. The
[upstream credits](https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/RobotExpressive/README.md)
identify the model as [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
