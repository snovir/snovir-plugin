# Capture prompts from coding assistants

## Locate the CLI

Use the CLI that ships with the desktop installer. Run it by absolute path in manual hooks so an older CLI earlier on `PATH` cannot take precedence. If you use the agent plugins, run `snovir --version` in the agent's environment and verify that it matches the desktop version.

| Installer | CLI path |
| --- | --- |
| Linux DEB or RPM | `/usr/bin/snovir` |
| macOS DMG | `/Applications/Snovir.app/Contents/MacOS/snovir` after copying the app to Applications. Use the actual install location if different. |
| Windows MSI or NSIS | `snovir.exe` next to `snovir-desktop.exe` in the app’s installation directory. |

On Linux with an AppImage, use an extracted copy at a stable location for hooks, or install the CLI separately. For a standalone build on macOS or Linux, run these commands from the repository root with Rust, Node.js, and pnpm installed.

```sh
pnpm cli:install
"$HOME/.local/bin/snovir" --version
printf '%s\n' "$HOME/.local/bin/snovir"
```

Replace `/absolute/path/to/bin/snovir` in the examples with the installed path. Quote paths that contain spaces and use the quoting appropriate to the hook’s shell. Rust and Cargo are only needed to build the standalone CLI.

For a SQLCipher library, run `--help` using the exact executable path in the hook configuration and verify that it lists `encrypt`. Update the executable if it does not. An older CLI reports `file is not a database` when it opens an encrypted library. Hook capture reports save errors on stderr while allowing prompt submission to continue.

## Configure the hooks

The CLI reads the hook's JSON from stdin and adds tags for the source app and current folder. All integrations default to `~/.snovir/prompts.db`. Capture stores the submitted text verbatim, including any secrets pasted into a prompt. Enable the hook where you want that text retained.

Merge the entries below into your existing configuration and register each hook once per client.

## Model labels and skill usage

| Client | Model label | Recorded skill use |
| --- | --- | --- |
| Antigravity | The model name reported by `PreInvocation` when available. | Successful `read_file` and `view_file` calls for `SKILL.md` inside an installed or project skill directory. |
| Claude Code | The selected model reported at session start, after a model switch, or on `Stop` when a session starts or clears without reporting a model. Retained across resumed sessions. | Successful `Skill` tool calls and slash commands that resolve to installed skills. |
| Codex | The active model slug from prompt submission. | Explicit `$skill-name` mentions visible in the submitted prompt that resolve to local skills, counted once per skill per turn. |
| Cursor | The submitted model ID or model slug when available. | Successful Read calls for `SKILL.md` inside an installed or project skill directory. |
| Devin | The model ID or model slug when the hook payload includes one. | Successful `skill` tool invocations and `read` calls for `SKILL.md` inside an installed or project skill directory. |
| Gemini CLI | The first model reported by `BeforeModel` after a prompt in the same session. | Successful `activate_skill` calls. |
| Grok Build | The model ID or model slug when the hook payload includes one. | Successful Read calls for `SKILL.md` inside an installed or project skill directory. |

Missing model data leaves the prompt's labels as they are. Skill counts reflect events visible to the hooks, including Codex's explicit mentions. Codex may load a skill implicitly or omit a skill selection from the submitted prompt text. The app does not inspect transcripts, retain tool output, or estimate how long a skill influenced a session. The Skills view scans local folders on startup and when refreshed.

Session or turn IDs could support linking related events, and tool status and token counts could support per-model usage summaries where clients expose those fields. [Codex hook events](https://learn.chatgpt.com/docs/hooks#premodelrequest-and-postmodelrequest) and [Gemini CLI model hooks](https://geminicli.com/docs/hooks/reference/#model-hooks).

## Folder and Git metadata

The hook sends the original JSON from stdin, including the working directory field. The examples below do this automatically.

- **Folder tag.** The CLI uses the basename of the payload's absolute `cwd`. Cursor supplies `workspace_roots`, so the CLI uses the first absolute workspace root when `cwd` is absent. With neither field, the CLI uses the directory in which the hook process runs.
- **Project.** In a Git worktree, the CLI uses the repository name from `origin`, without its `.git` suffix. If there is no usable origin, it uses the checkout name. Set `SNOVIR_PROJECT` to override the detected project.
- **Organization.** For a hosted origin such as `git@github.com:acme/widget.git`, the CLI stores the owner or namespace (`acme`) as the organization. Nested namespaces are kept in full. A personal remote uses its account name, and a filesystem remote or an origin without a namespace leaves the field empty.
- **Branch.** The CLI records the checked-out branch. A detached HEAD leaves the branch empty. Git lookup uses the local `git` binary on the hook's `PATH` and makes no network requests. Without Git, capture still records the message and tags.

To check the detected metadata, run this from a Git checkout with the installed binary and inspect `labels`, `project`, `organization`, and `branch` in the result.

```sh
printf '%s' '{"prompt":"Test folder and Git metadata"}' |
  "$HOME/.local/bin/snovir" hook claude
"$HOME/.local/bin/snovir" list --json
```

## Antigravity

Add to `~/.gemini/config/hooks.json` or the workspace's `.agents/hooks.json`. [Antigravity hook reference](https://antigravity.google/docs/hooks).

```json
{
  "snovir": {
    "PreInvocation": [
      {
        "type": "command",
        "command": "'/absolute/path/to/bin/snovir' hook antigravity"
      }
    ],
    "PostToolUse": [
      {
        "matcher": "^(read_file|view_file)$",
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook antigravity"
          }
        ]
      }
    ]
  }
}
```

## Claude Code

Add to `~/.claude/settings.json` or `.claude/settings.local.json` for a single project. [Claude Code hook reference](https://code.claude.com/docs/en/hooks#userpromptsubmit).

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "SessionEnd": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "PostModelSwitch": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "^Skill$",
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ],
    "UserPromptExpansion": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook claude"
          }
        ]
      }
    ]
  }
}
```

## Codex

Add to `~/.codex/hooks.json` (or `$CODEX_HOME/hooks.json`) or a trusted project's `.codex/hooks.json`. Review and trust the new hook through `/hooks` in Codex. [Codex hook reference](https://developers.openai.com/codex/hooks).

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook codex"
          }
        ]
      }
    ]
  }
}
```

## Cursor

Add to `~/.cursor/hooks.json` or `.cursor/hooks.json` in the project. This event captures Agent Chat submissions. [Cursor hook reference](https://cursor.com/docs/hooks).

```json
{
  "version": 1,
  "hooks": {
    "beforeSubmitPrompt": [
      {
        "command": "'/absolute/path/to/bin/snovir' hook cursor"
      }
    ],
    "postToolUse": [
      {
        "matcher": "^(Read|read|read_file)$",
        "command": "'/absolute/path/to/bin/snovir' hook cursor"
      }
    ]
  }
}
```

## Devin

Save this as `.devin/hooks.v1.json` in the project, or place its keys under `"hooks"` in `~/.config/devin/config.json` (`%APPDATA%\devin\config.json` on Windows). [Devin hook reference](https://docs.devin.ai/cli/extensibility/hooks/overview).

```json
{
  "UserPromptSubmit": [
    {
      "hooks": [
        {
          "type": "command",
          "command": "'/absolute/path/to/bin/snovir' hook devin"
        }
      ]
    }
  ],
  "PostToolUse": [
    {
      "matcher": "^(skill|read)$",
      "hooks": [
        {
          "type": "command",
          "command": "'/absolute/path/to/bin/snovir' hook devin"
        }
      ]
    }
  ]
}
```

## Gemini CLI

Add to `~/.gemini/settings.json` or the trusted workspace's `.gemini/settings.json`. [Gemini CLI hook reference](https://geminicli.com/docs/hooks/reference/#beforeagent).

```json
{
  "hooks": {
    "BeforeAgent": [
      {
        "hooks": [
          {
            "name": "snovir-capture",
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook gemini"
          }
        ]
      }
    ],
    "BeforeModel": [
      {
        "hooks": [
          {
            "name": "snovir-beforemodel",
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook gemini"
          }
        ]
      }
    ],
    "AfterAgent": [
      {
        "hooks": [
          {
            "name": "snovir-afteragent",
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook gemini"
          }
        ]
      }
    ],
    "SessionEnd": [
      {
        "hooks": [
          {
            "name": "snovir-sessionend",
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook gemini"
          }
        ]
      }
    ],
    "AfterTool": [
      {
        "matcher": "^activate_skill$",
        "hooks": [
          {
            "name": "snovir-aftertool",
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook gemini"
          }
        ]
      }
    ]
  }
}
```

## Grok Build

Save this as `~/.grok/hooks/snovir.json` or in the project's `.grok/hooks/`. For the Agents Window, use the Cursor configuration with `hook grok` as the command suffix. Register one set per client to avoid duplicate capture. [Grok Build terminal hooks](https://docs.grok.com/build/features/hooks) and [Agents Window hooks](https://docs.grok.com/build/agents-window/hooks).

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook grok"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "^(Read|read|read_file)$",
        "hooks": [
          {
            "type": "command",
            "command": "'/absolute/path/to/bin/snovir' hook grok"
          }
        ]
      }
    ]
  }
}
```

## Verify capture

Submit a test prompt in the configured client, then run `"$HOME/.local/bin/snovir" list --json`. The newest row should show the message and the client's tag. To test the executable directly, pipe a sample event to the command you configured.

```sh
printf '%s' '{"prompt":"First line\nSecond line"}' |
  "$HOME/.local/bin/snovir" hook claude
"$HOME/.local/bin/snovir" list
```
