## Install the Snovir CLI

Use the CLI from the [Snovir desktop installer](https://github.com/snovir/snovir/releases) or [build and install it separately](https://github.com/snovir/snovir/blob/main/docs/hooks.md#locate-the-cli). Put the directory containing the executable on the agent's `PATH` and check `snovir --version`. If you ran `pnpm cli:install` in the Snovir app checkout, the directory is `~/.local/bin`. An editor launched from a desktop shortcut may use a different `PATH` than your terminal. Restart the agent after changing its environment. To pin an absolute executable path, use the [manual hook configuration](https://github.com/snovir/snovir/blob/main/docs/hooks.md#configure-the-hooks).

Install a CLI build that supports model labels and skill events before enabling these hook definitions. If your installer predates that support, build the CLI from a Snovir checkout that includes it. Older builds can save Claude Code's expanded slash commands as extra prompts.
