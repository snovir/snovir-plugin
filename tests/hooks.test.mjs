import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const hookOutput = {
  antigravity: '{}\n',
  claude: '',
  codex: '',
  copilot: '',
  cursor: '{"continue":true}\n',
  devin: '',
  gemini: '{}\n',
};

function setup(t, client) {
  const cwd = mkdtempSync(join(tmpdir(), 'snovir-plugin-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const path = join(cwd, 'prompts.db');
  const options = {
    cwd,
    env: { ...process.env, HOME: cwd, USERPROFILE: cwd, SNOVIR_DB: path },
    encoding: 'utf8',
  };
  const config = new URL(
    client === 'antigravity' || client === 'devin'
      ? `../plugins/${client}/hooks.json`
      : `../plugins/${client}/hooks/hooks.json`,
    import.meta.url,
  );
  const parsed = JSON.parse(readFileSync(config, 'utf8'));
  const hooks = client === 'antigravity'
    ? parsed.snovir
    : client === 'devin'
      ? parsed
      : parsed.hooks;

  return {
    cwd,
    hook(event, payload, matcher) {
      assert.ok(hooks[event], `Missing ${client} ${event} hook`);
      assert.equal(hooks[event].length, 1);
      const [registration] = hooks[event];
      assert.equal(registration.matcher, matcher);
      let command;
      if (client === 'cursor') {
        ({ command } = registration);
      } else if (client === 'copilot') {
        assert.equal(registration.type, 'command');
        assert.equal(typeof registration.bash, 'string');
        assert.equal(typeof registration.powershell, 'string');
        command = process.platform === 'win32' ? registration.powershell : registration.bash;
      } else if (client === 'antigravity' && matcher === undefined) {
        assert.equal(registration.type, 'command');
        ({ command } = registration);
      } else {
        assert.equal(registration.hooks.length, 1);
        assert.equal(registration.hooks[0].type, 'command');
        ({ command } = registration.hooks[0]);
      }
      const input = client === 'antigravity'
        ? { hookEventName: event, ...payload }
        : client === 'copilot'
          ? { ...payload }
          : { hook_event_name: event, ...payload };
      const result = spawnSync(command, {
        ...options,
        shell: true,
        input: JSON.stringify(input),
      });
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      assert.equal(result.stderr, '');
      assert.equal(result.stdout, hookOutput[client]);
    },
    prompts() {
      const result = spawnSync('snovir', ['list', '--json'], options);
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      return JSON.parse(result.stdout);
    },
    skills() {
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        return Object.fromEntries(db.prepare(
          'SELECT name, total_used_count FROM skills',
        ).all().map(({ name, total_used_count }) => [name, total_used_count]));
      } finally {
        db.close();
      }
    },
  };
}

function installSkill(cwd, client, name) {
  const directory = join(cwd, `.${client}`, 'skills', name);
  mkdirSync(directory, { recursive: true });
  const file = join(directory, 'SKILL.md');
  writeFileSync(file, `# ${name}\n`);
  return file;
}

test('Codex prompt hook saves verbatim text with the active model', (t) => {
  const { hook, prompts } = setup(t, 'codex');
  const prompt = '  Codex\nSample prompt\n';
  hook('UserPromptSubmit', { prompt, model: 'codex-model' });

  const entries = prompts();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].message, prompt);
  assert.ok(entries[0].labels.includes('codex'));
  assert.ok(entries[0].labels.includes('codex-model'));
});

test('Claude hooks track model switches, resumed sessions, Stop backfill, and skill paths', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'claude');
  const session = { session_id: 'claude-session', cwd };
  const cleared = { session_id: 'claude-cleared', cwd };
  installSkill(cwd, 'claude', 'slash-fixture');
  installSkill(cwd, 'claude', 'tool-fixture');
  hook('SessionStart', { ...session, source: 'startup', model: 'sonnet' });
  hook('UserPromptSubmit', { ...session, prompt: '  Claude\nInitial prompt\n' });
  hook('PostModelSwitch', { ...session, to_model: 'opus' });
  hook('UserPromptSubmit', { ...session, prompt: 'Claude after switch' });
  const skillCall = {
    ...session,
    tool_name: 'Skill',
    tool_use_id: 'claude-tool',
    tool_input: { skill: 'tool-fixture' },
  };
  hook('PostToolUse', skillCall, '^Skill$');
  hook('PostToolUse', skillCall, '^Skill$');
  hook('UserPromptExpansion', {
    ...session,
    expansion_type: 'slash_command',
    command_name: 'slash-fixture',
    prompt: 'Expanded skill instructions',
  });
  hook('SessionEnd', session);
  hook('SessionStart', { ...session, source: 'resume' });
  hook('UserPromptSubmit', { ...session, prompt: 'Claude after resume' });
  hook('SessionStart', { ...session, source: 'compact' });
  hook('UserPromptSubmit', { ...session, prompt: 'Claude after compact' });
  hook('SessionStart', { ...cleared, source: 'clear' });
  hook('UserPromptSubmit', { ...cleared, prompt: 'Claude after clear' });
  hook('Stop', { ...cleared, model: 'claude-opus-5-5' });
  hook('UserPromptSubmit', { ...cleared, prompt: 'Claude second after clear' });

  const entries = prompts();
  const labels = new Map(entries.map(({ message, labels }) => [message, labels]));
  assert.equal(entries.length, 6);
  assert.ok(labels.get('  Claude\nInitial prompt\n').includes('sonnet'));
  assert.ok(labels.get('Claude after switch').includes('opus'));
  assert.ok(labels.get('Claude after resume').includes('opus'));
  assert.ok(labels.get('Claude after compact').includes('opus'));
  assert.ok(labels.get('Claude after clear').includes('claude-opus-5-5'));
  assert.ok(labels.get('Claude second after clear').includes('claude-opus-5-5'));
  assert.deepEqual(skills(), { 'tool-fixture': 1, 'slash-fixture': 1 });
});

test('Cursor hooks prefer the model ID and count recognized skill reads', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'cursor');
  const skill = installSkill(cwd, 'cursor', 'read-fixture');
  const prompt = '  Cursor\nSample prompt\n';
  hook('beforeSubmitPrompt', {
    prompt, model_id: 'cursor-model-id', model: 'legacy-model-slug', workspace_roots: [cwd],
  });
  hook('postToolUse', {
    conversation_id: 'cursor-conversation',
    tool_use_id: 'cursor-tool',
    tool_name: 'Read',
    tool_input: { file_path: skill },
    workspace_roots: [cwd],
  }, '^(Read|read|read_file)$');
  hook('postToolUse', {
    tool_name: 'read_file',
    tool_input: { path: join(cwd, 'other', 'SKILL.md') },
    workspace_roots: [cwd],
  }, '^(Read|read|read_file)$');

  const entries = prompts();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].message, prompt);
  assert.ok(entries[0].labels.includes('cursor'));
  assert.ok(entries[0].labels.includes('cursor-model-id'));
  assert.ok(!entries[0].labels.includes('legacy-model-slug'));
  assert.deepEqual(skills(), { 'read-fixture': 1 });
});

test('Gemini hooks associate the first model with its prompt and count successful activations', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'gemini');
  installSkill(cwd, 'gemini', 'activate-fixture');
  const session = { session_id: 'gemini-session' };
  const completed = { session_id: 'gemini-completed' };
  const ended = { session_id: 'gemini-ended' };
  const prompt = '  Gemini\nSample prompt\n';
  hook('BeforeAgent', { ...session, prompt });
  hook('BeforeAgent', { ...completed, prompt: 'Completed without a model' });
  hook('BeforeAgent', { ...ended, prompt: 'Ended without a model' });
  hook('BeforeModel', { ...session, llm_request: { model: 'gemini-first' } });
  hook('BeforeModel', { ...session, llm_request: { model: 'gemini-later' } });
  hook('AfterAgent', { ...completed, prompt: 'AfterAgent metadata' });
  hook('SessionEnd', ended);
  hook('BeforeModel', { ...completed, llm_request: { model: 'gemini-later' } });
  hook('BeforeModel', { ...ended, llm_request: { model: 'gemini-later' } });
  const skillCall = {
    ...session, tool_name: 'activate_skill', tool_input: { name: 'activate-fixture' },
  };
  hook('AfterTool', { ...skillCall, tool_response: { llmContent: 'Activated' } }, '^activate_skill$');
  hook('AfterTool', { ...skillCall, tool_response: { error: { message: 'Unavailable' } } }, '^activate_skill$');

  const entries = prompts();
  const labels = new Map(entries.map(({ message, labels }) => [message, labels]));
  assert.equal(entries.length, 3);
  assert.ok(labels.get(prompt).includes('gemini'));
  assert.ok(labels.get(prompt).includes('gemini-first'));
  assert.ok(entries.every((entry) => !entry.labels.includes('gemini-later')));
  assert.deepEqual(skills(), { 'activate-fixture': 1 });
});

test('Antigravity hooks save initial top-level prompts with the model and count skill reads', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'antigravity');
  const skill = installSkill(cwd, 'agents', 'read-fixture');
  const prompt = '  Antigravity\nSample prompt\n';
  const conversation = {
    conversationId: 'antigravity-conversation',
    rootConversationId: 'antigravity-conversation',
    cwd,
    workspacePaths: [cwd],
    modelName: 'gemini-3.6-flash-medium',
  };
  hook('PreInvocation', {
    ...conversation,
    invocationNum: 0,
    initialNumSteps: 1,
    lastUserInput: prompt,
  });
  hook('PreInvocation', {
    ...conversation,
    invocationNum: 1,
    initialNumSteps: 3,
    lastUserInput: prompt,
  });
  hook('PreInvocation', {
    ...conversation,
    conversationId: 'antigravity-subagent',
    invocationNum: 0,
    initialNumSteps: 1,
    lastUserInput: 'Subagent task prompt',
  });
  const readSkill = {
    ...conversation,
    stepIdx: 2,
    toolCall: {
      id: 'antigravity-tool',
      name: 'read_file',
      args: { Path: skill },
    },
  };
  hook('PostToolUse', { ...readSkill, error: '' }, '^(read_file|view_file)$');
  hook('PostToolUse', { ...readSkill, error: '' }, '^(read_file|view_file)$');
  hook('PostToolUse', {
    ...conversation,
    stepIdx: 3,
    error: 'file not found',
    toolCall: {
      id: 'antigravity-failed-tool',
      name: 'read_file',
      args: { Path: skill },
    },
  }, '^(read_file|view_file)$');
  hook('PostToolUse', {
    ...conversation,
    stepIdx: 4,
    error: '',
    toolCall: {
      id: 'antigravity-other-tool',
      name: 'view_file',
      args: { Path: join(cwd, 'other', 'SKILL.md') },
    },
  }, '^(read_file|view_file)$');

  const entries = prompts();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].message, prompt);
  assert.ok(entries[0].labels.includes('antigravity'));
  assert.ok(entries[0].labels.includes('gemini-3.6-flash-medium'));
  assert.deepEqual(skills(), { 'read-fixture': 1 });
});

test('Devin hooks capture prompts with optional model labels and count skill invocations and reads', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'devin');
  installSkill(cwd, 'devin', 'invoke-fixture');
  const readSkill = installSkill(cwd, 'devin', 'read-fixture');
  const session = { session_id: 'devin-session' };
  const prompt = '  Devin\nSample prompt\n';
  hook('UserPromptSubmit', { ...session, prompt_id: 'turn-1', prompt, model: 'swe-1-6-fast' });
  hook('UserPromptSubmit', { ...session, prompt_id: 'turn-2', prompt: 'Devin without model' });

  const invokeCall = {
    ...session,
    prompt_id: 'turn-1',
    tool_name: 'skill',
    tool_use_id: 'devin-skill-1',
    tool_input: { skill: 'invoke-fixture' },
    tool_response: { success: true, output: 'Loaded', error: null },
  };
  hook('PostToolUse', invokeCall, '^(skill|read)$');
  hook('PostToolUse', invokeCall, '^(skill|read)$');
  hook('PostToolUse', {
    ...session,
    prompt_id: 'turn-1',
    tool_name: 'skill',
    tool_input: { command: 'list', path: cwd },
    tool_response: { success: true, output: 'Listed', error: null },
  }, '^(skill|read)$');
  hook('PostToolUse', {
    ...session,
    prompt_id: 'turn-1',
    tool_name: 'skill',
    tool_input: { skill: 'invoke-fixture' },
    tool_response: { success: false, output: '', error: 'Failed' },
  }, '^(skill|read)$');
  hook('PostToolUse', {
    ...session,
    prompt_id: 'turn-2',
    tool_name: 'read',
    tool_use_id: 'devin-read-1',
    tool_input: { file_path: readSkill },
    tool_response: { success: true, output: '# read-fixture', error: null },
  }, '^(skill|read)$');

  const entries = prompts();
  const labels = new Map(entries.map(({ message, labels }) => [message, labels]));
  assert.equal(entries.length, 2);
  assert.ok(labels.get(prompt).includes('devin'));
  assert.ok(labels.get(prompt).includes('swe-1-6-fast'));
  assert.ok(labels.get('Devin without model').includes('devin'));
  assert.deepEqual(skills(), { 'invoke-fixture': 1, 'read-fixture': 1 });
});

test('Copilot hooks capture prompts with optional model labels and count skill reads', (t) => {
  const { cwd, hook, prompts, skills } = setup(t, 'copilot');
  const skill = installSkill(cwd, 'copilot', 'view-fixture');
  const prompt = '  Copilot\nSample prompt\n';
  hook('userPromptSubmitted', {
    timestamp: 1711910400000,
    cwd,
    prompt,
    model: 'claude-sonnet-4.5',
  });
  hook('userPromptSubmitted', {
    timestamp: 1711910401000,
    cwd,
    prompt: 'Copilot without model',
  });
  hook('postToolUse', {
    sessionId: 'copilot-session',
    timestamp: 1711910402000,
    cwd,
    toolName: 'view',
    toolArgs: { path: skill },
    toolResult: { resultType: 'success', textResultForLlm: '# view-fixture\n' },
  });
  hook('postToolUse', {
    sessionId: 'copilot-session',
    timestamp: 1711910403000,
    cwd,
    toolName: 'view',
    toolArgs: { path: skill },
    toolResult: { resultType: 'failure', textResultForLlm: 'Permission denied' },
  });
  hook('postToolUse', {
    sessionId: 'copilot-session',
    timestamp: 1711910404000,
    cwd,
    toolName: 'view',
    toolArgs: { path: join(cwd, 'other', 'SKILL.md') },
    toolResult: { resultType: 'success', textResultForLlm: '# other\n' },
  });

  const entries = prompts();
  const labels = new Map(entries.map(({ message, labels }) => [message, labels]));
  assert.equal(entries.length, 2);
  assert.ok(labels.get(prompt).includes('copilot'));
  assert.ok(labels.get(prompt).includes('claude-sonnet-4.5'));
  assert.ok(labels.get('Copilot without model').includes('copilot'));
  assert.deepEqual(skills(), { 'view-fixture': 1 });
});
