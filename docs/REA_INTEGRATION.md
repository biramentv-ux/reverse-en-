# REA: source-integrated reverse engineering toolkit

REA upstream: https://github.com/morluto/rea (MIT license).
Pinned Git submodule revision: `295bdfaf73d4102928bd9043dc5f44d03fda9a86`.

## Download source

```bash
git submodule sync -- tools/rea
git submodule update --init -- tools/rea
git -C tools/rea rev-parse HEAD
```

Check that the printed commit matches the revision above. On new clones,
run `git clone --recurse-submodules https://github.com/biramentv-ux/reverse-en-.git`.

## Runtime and AI agent configuration

The Git submodule provides the **upstream source**. It does not automatically
install Node.js dependencies, Ghidra, plugins, or an MCP connection.
Check the upstream `tools/rea/docs/installation.md` and package Node engines
at the pinned revision before running any installers.

To set up the published REA package via the upstream interactive installer
(THIS IS AN OPTIONAL, SEPARATE OPERATION):

```bash
npx rea-agents setup
```

Review all proposed changes and authorize each one. Do not assume the npm
version is identical to this Git source pin. Follow REA's Ghidra readiness
instructions for a connected analysis provider, and verify with its doctor
command before claiming that a reverse-engineering agent works.

## Project boundaries

- ORBIT DJ and VECTOR DJ do not import or execute REA on application startup.
- The bundled FarsT Engineering Agent discussed separately is **not** included
  by this Git submodule. Direct API, Ghidra, and orchestration integration
  require additional implementation and testing.
- Existing submodules (ILSpy, BAM, GRASSMARLIN, emissary) remain independent.
- Analyze only software you are authorized to inspect; do not distribute
  copied proprietary implementation code.
