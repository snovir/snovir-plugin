# Snovir agent plugins

## Install the plugin

Copy and run the command for your agent. The plugin uses the [Snovir CLI](#install-the-snovir-cli) to save prompts, model labels, and observed skill uses to your local library.

### Codex

```sh
codex plugin marketplace add snovir/snovir-plugin && codex plugin add snovir@snovir
```

Start a new session and trust the hook in `/hooks`. [Codex plugin commands](https://learn.chatgpt.com/docs/cli/reference#codex-plugin)

### Claude Code

```sh
claude plugin install snovir --marketplace snovir/snovir-plugin
```

This command requires Claude Code 2.1.292 or later. [Claude Code plugin commands](https://code.claude.com/docs/en/plugins/cli-reference#plugin-install)

### Cursor

Paste this into Cursor Agent chat and select **Snovir** when prompted.

```text
/add-plugin https://github.com/snovir/snovir-plugin
```

### Gemini CLI

```sh
git clone --depth 1 https://github.com/snovir/snovir-plugin.git && gemini extensions install ./snovir-plugin/plugins/gemini
```

Run this from a directory where Git can create `snovir-plugin`. Approve the extension when prompted and restart Gemini CLI. [Gemini CLI extension installation](https://geminicli.com/docs/extensions/reference/#install-an-extension)

### Antigravity

```sh
agy plugin install https://github.com/snovir/snovir-plugin/tree/main/plugins/antigravity
```

Start a new conversation so the hooks take effect. [Antigravity plugins](https://antigravity.google/docs/plugins#cli-shell-subcommands-agy-plugin)

### Devin

```sh
devin plugins install snovir/snovir-plugin#plugins/devin
```

Approve the plugin when prompted and start a new Devin session. [Devin plugins](https://docs.devin.ai/cli/extensibility/plugins/overview)

If you previously configured Snovir hooks manually for the same agent, remove those registrations before enabling the plugin so each event is captured once.

## Install the Snovir CLI

Use the CLI from the [Snovir desktop installer](https://github.com/snovir/snovir/releases) or [build and install it separately](https://github.com/snovir/snovir/blob/main/docs/hooks.md#locate-the-cli). Put the directory containing the executable on the agent's `PATH` and check `snovir --version`. If you ran `pnpm cli:install` in the Snovir app checkout, the directory is `~/.local/bin`. An editor launched from a desktop shortcut may use a different `PATH` than your terminal. Restart the agent after changing its environment. To pin an absolute executable path, use the [manual hook configuration](https://github.com/snovir/snovir/blob/main/docs/hooks.md#configure-the-hooks).

Install a CLI build that supports model labels and skill events before enabling these hook definitions. If your installer predates that support, build the CLI from a Snovir checkout that includes it. Older builds can save Claude Code's expanded slash commands as extra prompts.

## Verify capture

Submit a test prompt in a new agent session and run `snovir list --json`. Check that the message appears once with the expected agent label and a model label when the client reports one. To check skill tracking, activate a skill in Claude Code, Devin, or Gemini CLI, or have Cursor, Antigravity, or Devin read a `SKILL.md` from a recognized skill directory. Refresh the desktop app's Skills view and check the count.

Claude Code uses the selected session model across new and resumed sessions, records the turn's reported model on `Stop` when a session started without one, and requires version 2.1.251 or later to track model switches. Gemini CLI uses the first model reported for the prompt. Codex supplies the active model with the prompt, Antigravity reports the invocation model at the start of the turn, and Devin records the model when the hook payload supplies one. Skill counts depend on the hook events the client emits. For Grok Build, use the [manual hook configuration](https://github.com/snovir/snovir/blob/main/docs/hooks.md#grok-build).

## Share the packages

- Codex and Claude Code have marketplace catalogs at [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json) and [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json). From a local checkout, add the repository root as the marketplace source.
- Cursor has a [`.cursor-plugin/marketplace.json`](.cursor-plugin/marketplace.json) catalog. For local installation, copy the contents of `plugins/cursor`, including `.cursor-plugin/`, into `~/.cursor/plugins/local/snovir/` and reload Cursor. [Cursor plugin reference](https://cursor.com/docs/reference/plugins)
- Gemini CLI users can install from a checkout. For GitHub Releases distribution, package the contents of `plugins/gemini` as a release asset with `gemini-extension.json` at the archive root. [Gemini CLI extension releases](https://geminicli.com/docs/extensions/releasing/)
- Antigravity installs directly from the GitHub subdirectory URL or from a local checkout with `agy plugin install ./plugins/antigravity`. Validate changes with `agy plugin validate --strict ./plugins/antigravity`. [Build Antigravity plugins](https://antigravity.google/docs/build-plugins)
- Devin installs directly from the `#plugins/devin` GitHub subdirectory or from a local checkout with `devin plugins install ./plugins/devin`. [Devin plugins](https://docs.devin.ai/cli/extensibility/plugins/overview)

For a self-contained, platform-specific package, place the target-matched CLI under the package's `bin/` directory and set the hook command to its quoted path. Use `${PLUGIN_ROOT}` for Codex, `${CLAUDE_PLUGIN_ROOT}` for Claude Code, `${CURSOR_PLUGIN_ROOT}` for Cursor, and `${extensionPath}` for Gemini CLI; Antigravity runs plugin hooks with the plugin root as the working directory, so use a relative `./bin/snovir` path (or `.\bin\snovir.exe` on Windows). Preserve the executable bit on Unix and use the `.exe` suffix and the host's command syntax on Windows.

## Extend the scaffold

Each package owns its manifest and `hooks/hooks.json` (or root `hooks.json` for Antigravity and Devin). Keep prompt parsing and persistence in the Rust CLI. To add an agent, find its prompt-submission event, implement and test its input and output contract in the Snovir CLI, and register the command in a new package under `plugins/`. Add a catalog entry where the agent supports one.

With the updated `snovir` on `PATH`, run `node --test tests/hooks.test.mjs` using Node.js 22.13 or later to check prompt capture, model labels, and skill counts against temporary libraries.

When there is a skill to share, keep its source in `plugins/skills/<skill-name>/SKILL.md` and ship the skill directory under `skills/` inside each package that uses it. A packaged skill must resolve inside the installed package.
