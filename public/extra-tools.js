// Shared tool definitions & helpers for Comedy Harness's built-in GitHub, Environment,
// Preview Dev-Server, Desktop Utility, Session Loop, and Plan/Agent tools.
// Imported by both public/app.js (desktop/browser UI) and cli.js (terminal CLI) so every AI
// gets identical schemas across both surfaces.

export const EXTRA_TOOL_DEFS = [
  // ---- GitHub tools
  {
    name: 'github_prs',
    description: 'Work with GitHub pull requests for this repository (uses GitHub CLI `gh` by default, with a guided setup tutorial if not signed in; optional in Settings to fall back to a Settings token or GITHUB_TOKEN). Actions: status, list, for_branch, get, create, update, merge, auto_merge, comment, review, inline_comment, resolve_thread, checkout.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'list', 'for_branch', 'get', 'create', 'update', 'merge', 'auto_merge', 'comment', 'review', 'inline_comment', 'resolve_thread', 'checkout'], description: 'Operation to perform (default: list).' },
        number: { type: 'integer', description: 'Pull request number.' },
        repository: { type: 'string', description: 'Optional "owner/repo" override (auto-detected from git origin).' },
        state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Filter state for list, or target state for update.' },
        filter: { type: 'string', enum: ['', 'mine', 'review_requested'], description: 'Optional filter for list.' },
        q: { type: 'string', description: 'Search query for list.' },
        title: { type: 'string', description: 'PR title (for create/update).' },
        body: { type: 'string', description: 'Markdown body/comment text.' },
        head: { type: 'string', description: 'Head branch (default: current branch).' },
        base: { type: 'string', description: 'Base branch (default: repo default branch).' },
        draft: { type: 'boolean', description: 'Create as draft, or convert draft/ready on update.' },
        method: { type: 'string', enum: ['squash', 'merge', 'rebase'], description: 'Merge method (default: squash).' },
        delete_branch: { type: 'boolean', description: 'Delete head branch after merging.' },
        enabled: { type: 'boolean', description: 'Enable or disable auto-merge.' },
        event: { type: 'string', enum: ['COMMENT', 'APPROVE', 'REQUEST_CHANGES'], description: 'Review event for action="review".' },
        path: { type: 'string', description: 'File path for inline_comment.' },
        line: { type: 'integer', description: 'Diff line number for inline_comment.' },
        in_reply_to: { type: 'integer', description: 'Review comment ID to reply to.' },
        thread_id: { type: 'string', description: 'GraphQL review thread ID for resolve_thread.' },
        resolved: { type: 'boolean', description: 'true to resolve, false to unresolve.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_issues',
    description: 'List, read, create, update, or comment on GitHub issues in this repository.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'comment'], description: 'Issue action.' },
        number: { type: 'integer', description: 'Issue number.' },
        repository: { type: 'string', description: 'Optional "owner/repo" override.' },
        state: { type: 'string', enum: ['open', 'closed', 'all'] },
        labels: { type: 'string', description: 'Comma-separated labels.' },
        q: { type: 'string', description: 'Search query for list.' },
        title: { type: 'string', description: 'Issue title.' },
        body: { type: 'string', description: 'Markdown body or comment.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_checks',
    description: 'Inspect GitHub PR CI checks and Actions workflow runs, fetch failed job logs, rerun failed jobs, or trigger a workflow.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pr_checks', 'workflows', 'runs', 'jobs', 'job_logs', 'rerun_failed', 'trigger'], description: 'CI action.' },
        number: { type: 'integer', description: 'PR number for pr_checks (defaults to current branch PR).' },
        repository: { type: 'string', description: 'Optional "owner/repo" override.' },
        branch: { type: 'string', description: 'Branch filter for runs.' },
        run_id: { type: 'integer', description: 'Workflow run ID for jobs/rerun_failed.' },
        job_id: { type: 'integer', description: 'Job ID for job_logs.' },
        workflow_id: { type: 'string', description: 'Workflow ID or filename for trigger.' },
        ref: { type: 'string', description: 'Branch/tag ref for trigger.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_watch_pr',
    description: 'Watch a GitHub pull request for CI check status, failures, review comments, or merge. Supports auto_fix (queue fix on CI fail/comment) and auto_archive (archive chat on merge/close).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['watch', 'unwatch', 'status', 'check_now'], description: 'Watcher action.' },
        number: { type: 'integer', description: 'PR number (optional: auto-detects current branch PR).' },
        repository: { type: 'string', description: 'Optional "owner/repo" override.' },
        auto_fix: { type: 'boolean', description: 'Automatically trigger CI/review fix prompts on failures.' },
        auto_archive: { type: 'boolean', description: 'Archive/settle this chat when the PR merges or closes.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_repos',
    description: 'List or search your GitHub repositories, or clone a repository locally.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'search', 'clone'], description: 'Repository action.' },
        q: { type: 'string', description: 'Search query.' },
        repository: { type: 'string', description: '"owner/repo" to clone.' },
        url: { type: 'string', description: 'Git clone URL.' },
        dest: { type: 'string', description: 'Destination folder path for clone.' },
        branch: { type: 'string', description: 'Optional branch to check out.' },
      },
      required: ['action'],
    },
  },

  // ---- Environment Manager tool
  {
    name: 'manage_environment',
    description: 'Manage Comedy Harness Environments (Local, Git Worktree, SSH, WSL): list, discover SSH hosts & WSL distros, create/update/delete environments with env vars and setup scripts, test connectivity, run setup scripts, or attach extra readable folders (add_dir).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'discover', 'create', 'update', 'delete', 'test', 'run_setup', 'set_default', 'add_dir'], description: 'Environment action.' },
        id: { type: 'string', description: 'Environment ID.' },
        name: { type: 'string', description: 'Environment name.' },
        type: { type: 'string', enum: ['local', 'worktree', 'ssh', 'wsl'], description: 'Environment type.' },
        workspace: { type: 'string', description: 'Local folder path or remote URL.' },
        base_branch: { type: 'string', description: 'Default base branch for worktrees.' },
        branch_prefix: { type: 'string', description: 'Branch prefix (e.g. "comedy/").' },
        setup_script: { type: 'string', description: 'Shell script to initialize the environment or worktree.' },
        env_vars: { type: 'object', description: 'Key-value environment variables for commands in this environment.' },
        ssh: { type: 'object', description: 'SSH config: { host, user, port, identityFile, remotePath }.' },
        wsl: { type: 'object', description: 'WSL config: { distro, remotePath }.' },
        dir: { type: 'string', description: 'Extra directory path to attach to this chat (for action="add_dir").' },
      },
      required: ['action'],
    },
  },

  // ---- Preview Dev-Server tools (preview_*)
  {
    name: 'preview_list',
    description: 'List running preview dev servers and available configurations from .comedy/launch.json (or .claude/launch.json) or auto-detected project scripts.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'preview_start',
    description: 'Start a local dev server by name from .comedy/launch.json (or auto-detected config / custom command), wait for its port to open, and show it in the Browser tab. Reuses already-running servers.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Server configuration name (optional if only one exists).' },
        command: { type: 'string', description: 'Optional executable to run directly if not in launch.json.' },
        args: { type: 'array', items: { type: 'string' }, description: 'Optional command arguments.' },
        port: { type: 'integer', description: 'Expected port number.' },
        auto_port: { type: 'boolean', description: 'Automatically pick a free port and inject PORT.' },
        cwd: { type: 'string', description: 'Relative working directory.' },
        save: { type: 'boolean', description: 'Save this custom configuration to .comedy/launch.json.' },
      },
    },
  },
  {
    name: 'preview_stop',
    description: 'Stop a running preview dev server by server_id.',
    parameters: {
      type: 'object',
      properties: { server_id: { type: 'string', description: 'Server ID from preview_start or preview_list.' } },
      required: ['server_id'],
    },
  },
  {
    name: 'preview_logs',
    description: 'Read stdout/stderr logs from a running preview dev server. Filter by level ("all" or "error") or search string.',
    parameters: {
      type: 'object',
      properties: {
        server_id: { type: 'string', description: 'Server ID.' },
        level: { type: 'string', enum: ['all', 'error'], description: 'Log filter (default: all).' },
        search: { type: 'string', description: 'Filter lines containing this text.' },
        lines: { type: 'integer', description: 'Max lines to return (default: 150).' },
      },
      required: ['server_id'],
    },
  },
  {
    name: 'preview_inspect',
    description: 'Inspect a DOM element by CSS selector in the Browser tab: returns tag, id, className, text, bounding box, and computed CSS styles.',
    parameters: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector (e.g. "#header", ".btn.primary").' },
        styles: { type: 'array', items: { type: 'string' }, description: 'Optional list of CSS property names to inspect.' },
      },
      required: ['selector'],
    },
  },
  {
    name: 'preview_resize',
    description: 'Emulate a responsive viewport size in the Browser tab (desktop app). Presets: mobile (375x812), tablet (768x1024), desktop (1280x800), or reset.',
    parameters: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['mobile', 'tablet', 'desktop', 'reset'], description: 'Viewport preset.' },
        width: { type: 'integer', description: 'Custom CSS pixel width.' },
        height: { type: 'integer', description: 'Custom CSS pixel height.' },
      },
    },
  },
  {
    name: 'preview_snapshot',
    description: 'Get an accessibility snapshot with interactive element refs of the active Browser preview tab.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'preview_screenshot',
    description: 'Capture a screenshot of the active Browser preview tab for visual verification.',
    parameters: { type: 'object', properties: { full: { type: 'boolean', description: 'Capture full scrollable page.' } } },
  },
  {
    name: 'preview_console_logs',
    description: 'Read browser console messages (log, warn, error) from the active Browser preview tab.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'preview_network',
    description: 'List recent HTTP network requests and statuses from the active Browser preview tab.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'preview_click',
    description: 'Click an element in the active Browser preview tab by ref (from preview_snapshot) or CSS selector.',
    parameters: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref like e3.' },
        selector: { type: 'string', description: 'CSS selector.' },
        target: { type: 'string', description: 'Button/link label.' },
      },
    },
  },
  {
    name: 'preview_fill',
    description: 'Fill a form input in the active Browser preview tab by ref or CSS selector.',
    parameters: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref like e4.' },
        selector: { type: 'string', description: 'CSS selector.' },
        value: { type: 'string', description: 'Value to enter.' },
        submit: { type: 'boolean', description: 'Press Enter after filling.' },
      },
      required: ['value'],
    },
  },
  {
    name: 'preview_eval',
    description: 'Run JavaScript in the active Browser preview tab and return its JSON-serializable result.',
    parameters: {
      type: 'object',
      properties: { js: { type: 'string', description: 'JavaScript expression to evaluate.' } },
      required: ['js'],
    },
  },

  // ---- Desktop Utility, MCP Resource, Session Loop & Plan/Agent tools
  {
    name: 'read_clipboard',
    description: 'Read plain text currently on the system clipboard (asks user approval first).',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'write_clipboard',
    description: 'Copy text to the system clipboard (asks user approval first).',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to copy.' } },
      required: ['text'],
    },
  },
  {
    name: 'list_windows',
    description: 'List visible desktop windows (process name, PID, title, size and position). Read-only.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'open_application',
    description: 'Open a local file, folder, application, or URL with the system default handler (asks approval first).',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string', description: 'File path, app name, or URL.' } },
      required: ['target'],
    },
  },
  {
    name: 'present_files',
    description: 'Present one or more created or important files as clickable file cards in the chat so the user can open or reveal them.',
    parameters: {
      type: 'object',
      properties: {
        files: { type: 'array', items: { type: 'string' }, description: 'File paths (relative to workspace or absolute).' },
        summary: { type: 'string', description: 'Short caption explaining the files.' },
      },
      required: ['files'],
    },
  },
  {
    name: 'push_notification',
    description: 'Send a desktop notification when a long-running check, build, or task finishes.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short notification title.' },
        body: { type: 'string', description: 'Notification message.' },
      },
      required: ['body'],
    },
  },
  {
    name: 'mcp_resources',
    description: 'List or read resources exposed by connected MCP servers.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read'], description: 'List all resources or read one by URI.' },
        server: { type: 'string', description: 'Optional MCP server name.' },
        uri: { type: 'string', description: 'Resource URI for action="read".' },
      },
    },
  },
  {
    name: 'cron_create',
    description: 'Create a recurring session loop in this chat (like /loop 5m <prompt>). Fires while this chat stays open until stopped with cron_delete.',
    parameters: {
      type: 'object',
      properties: {
        interval: { type: 'string', description: 'Interval like "30s", "5m", "15m", "1h" (default: "5m").' },
        prompt: { type: 'string', description: 'Prompt to run on each tick.' },
        max_runs: { type: 'integer', description: 'Optional maximum number of runs (default: 20).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'cron_list',
    description: 'List active recurring session loops in this chat.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'cron_delete',
    description: 'Stop and remove a recurring session loop by id (or "all" to stop every loop in this chat).',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Loop id from cron_list, or "all".' } },
      required: ['id'],
    },
  },
  {
    name: 'list_agents',
    description: 'List currently active helper agents, background agents, and teammates in this chat.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'enter_plan_mode',
    description: 'Switch this chat into read-only Plan mode to explore and write a structured plan before editing files.',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'Short reason for entering Plan mode.' } },
    },
  },
  {
    name: 'exit_plan_mode',
    description: 'Finish planning and present the plan for user approval to resume Agent mode.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Plan title.' },
        plan: { type: 'string', description: 'Markdown implementation plan.' },
      },
      required: ['plan'],
    },
  },
];

// Tools safe to expose in read-only Plan mode (in addition to core read tools).
export const EXTRA_PLAN_TOOLS = new Set([
  'github_prs', 'github_issues', 'github_checks', 'github_repos', 'manage_environment',
  'preview_list', 'preview_logs', 'preview_console_logs', 'preview_network', 'preview_snapshot',
  'preview_screenshot', 'preview_inspect', 'preview_resize', 'list_windows', 'mcp_resources',
  'list_agents', 'cron_list', 'exit_plan_mode',
]);

// Parse a human interval string ("30s", "5m", "1h", "1m30s") into milliseconds (clamped 15s .. 24h).
export function parseLoopInterval(spec = '5m') {
  const s = String(spec || '').trim().toLowerCase();
  if (!s) return 5 * 60 * 1000;
  if (/^\d+$/.test(s)) return Math.min(Math.max(Number(s) * 1000, 15000), 24 * 3600 * 1000);
  let total = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)/g)) {
    const n = Number(m[1]);
    const u = m[2][0];
    if (u === 'h') total += n * 3600 * 1000;
    else if (u === 'm') total += n * 60 * 1000;
    else total += n * 1000;
  }
  if (!total) return null;
  return Math.min(Math.max(Math.round(total), 15000), 24 * 3600 * 1000);
}
