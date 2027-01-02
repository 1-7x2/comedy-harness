// Shared tool definitions & helpers for Comedy Harness's built-in GitHub, Environment,
// Preview Dev-Server, Desktop Utility, Session Loop, and Plan/Agent tools.
// Imported by both public/app.js (desktop/browser UI) and cli.js (terminal CLI) so every AI
// gets identical schemas across both surfaces.
import { LOOK_WORDS, POINT_WORDS } from './pointing.js';
import { RATIOS } from './mediaratio.js';
import { FILE_TOOLS } from './filetools.js';
import { APP_TOOLS } from './apptools.js';
import { CALC_CODE, CALC_CODE_DESCRIPTION, CALC_CODE_PARAMS } from './codebox.js';
import { EXACT_TOOLS } from './exactwords.js';
import { PACKAGE_TOOLS } from './packagetool.js';
import { PREVIEW_SERVER } from './toolchoice.js';

// The shape of a picture or video (public/mediaratio.js): the model picks it from the subject when the user did not.
const RATIO_PARAM = {
  type: 'string', enum: RATIOS.map((r) => r.id),
  description: 'The shape, which sets width and height for you (with only width or height given, the other follows): '
    + '1:1 icons, logos, avatars; 16:9 something long or wide (a car, a train, a skyline, a landscape), banners, YouTube, slides; '
    + '9:16 something tall (a standing person, a tower, a bottle), phone wallpapers, Reels, Shorts, TikTok, stories; '
    + '4:3 or 3:4 photos and tablets; 3:2 a camera photo; 2:3 a poster or book cover; 4:5 a feed post; 21:9 a cinematic title. '
    + 'When the user did not choose, pick the one that fits the subject, and lay it out for that shape.',
};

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
        labels: { type: 'string', description: 'create/update: comma-separated labels (update: these replace the ones it has).' },
        reviewers: { type: 'string', description: 'create/update: comma-separated people whose review is asked for.' },
        assignees: { type: 'string', description: 'create/update: comma-separated people it is given to.' },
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
    description: 'List, read, create, update, or comment on GitHub issues in this repository, or see which labels it has.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'comment', 'labels'], description: 'Issue action.' },
        number: { type: 'integer', description: 'Issue number.' },
        repository: { type: 'string', description: 'Optional "owner/repo" override.' },
        state: { type: 'string', enum: ['open', 'closed', 'all'] },
        labels: { type: 'string', description: 'Comma-separated labels. update: these replace the ones it has ("none" takes all off).' },
        q: { type: 'string', description: 'Search query for list.' },
        assignees: { type: 'string', description: 'Comma-separated people it is given to ("none": nobody).' },
        title: { type: 'string', description: 'Issue title.' },
        body: { type: 'string', description: 'Markdown body or comment.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_checks',
    description: 'GitHub CI: wait for the result, look at PR checks and Actions runs, read failed job logs, rerun failed jobs, cancel a run, or trigger a workflow. After a push, a new pull request, a merge or a rerun, use action wait: it ends when every check is done and says why one did not pass (an error, or stopped because no machine came, a person stopped it, its time was up). Never poll with pr_checks or sleep_timer instead.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['wait', 'pr_checks', 'workflows', 'runs', 'jobs', 'job_logs', 'rerun_failed', 'cancel', 'trigger'], description: 'CI action.' },
        number: { type: 'integer', description: 'PR number for wait and pr_checks (defaults to the current branch).' },
        repository: { type: 'string', description: 'Optional "owner/repo" override.' },
        branch: { type: 'string', description: 'Branch filter for runs.' },
        run_id: { type: 'integer', description: 'Workflow run ID for jobs/rerun_failed/cancel, or the run to wait for.' },
        job_id: { type: 'integer', description: 'Job ID for job_logs.' },
        workflow_id: { type: 'string', description: 'Workflow ID or filename for trigger.' },
        ref: { type: 'string', description: 'Branch/tag ref for trigger; a commit or branch for wait.' },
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
    description: 'List or search your GitHub repositories, clone one, create a new one, or fork somebody else\'s.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'search', 'clone', 'create', 'fork'], description: 'Repository action.' },
        q: { type: 'string', description: 'Search query.' },
        repository: { type: 'string', description: '"owner/repo" to clone or fork.' },
        name: { type: 'string', description: 'create: what the new one is called.' },
        description: { type: 'string', description: 'create: one sentence about it.' },
        private: { type: 'boolean', description: 'create: only the user sees it (default: true).' },
        url: { type: 'string', description: 'Git clone URL.' },
        dest: { type: 'string', description: 'Destination folder path for clone.' },
        branch: { type: 'string', description: 'Optional branch to check out.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_code',
    description: 'Read a repository on GitHub without cloning it, any public one or the user\'s own: about (what it is, with its README), files (what is in a folder), read (one file), search (which files have some words in them), commits (the newest, of a branch or of one file), commit (what one changed), compare (what changed from base to head: two versions, branches or commits), branches, tags. An address of a page there works as repository, too. Leave repository out for this project\'s own.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['about', 'files', 'read', 'search', 'commits', 'commit', 'compare', 'branches', 'tags'] },
        repository: { type: 'string', description: '"owner/repo" (default: this project\'s own).' },
        path: { type: 'string', description: 'A file or folder in the repository.' },
        ref: { type: 'string', description: 'A branch, tag or commit (default: the main branch).' },
        q: { type: 'string', description: 'search: the words.' },
        base: { type: 'string', description: 'compare: from this version, branch or commit…' },
        head: { type: 'string', description: 'compare: …to this one (default: the main branch).' },
        all: { type: 'boolean', description: 'files: also everything in the folders below.' },
        offset: { type: 'integer', description: 'read: first line.' },
        limit: { type: 'integer', description: 'How many lines, commits or results.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_releases',
    description: 'Releases on GitHub: list, latest, get (its text and files), notes (writes down what changed since the last release, publishes nothing), create (publishes one; without body it says what changed), update, upload (adds a file to one), delete.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'latest', 'get', 'notes', 'create', 'update', 'upload', 'delete'] },
        repository: { type: 'string', description: '"owner/repo" (default: this project\'s own).' },
        tag: { type: 'string', description: 'The version, like v1.2.0.' },
        title: { type: 'string' },
        body: { type: 'string', description: 'The text in Markdown.' },
        target: { type: 'string', description: 'create: the branch or commit it is made from (default: the main branch).' },
        draft: { type: 'boolean', description: 'Only the user sees it until it is published.' },
        prerelease: { type: 'boolean' },
        path: { type: 'string', description: 'upload: the file on this PC.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'github_inbox',
    description: 'What is waiting for the user on GitHub: unread notifications (a review is asked for, an answer, failed checks), what needs them first. read marks one (id) or all of them as read.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read'] },
        repository: { type: 'string', description: 'Only from this one. "owner/repo"' },
        id: { type: 'string', description: 'read: which one (from list).' },
        all: { type: 'boolean', description: 'list: the ones already read, too. read: all of them.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'rename_branch',
    description: 'Rename the current git branch (or the one given in branch) to name, in the style of the repo\'s other branches. Without name: shows the current branch, the repo\'s branch style with examples, and a suggested name. A branch Comedy Harness made must be renamed before it is pushed or turned into a pull request. Renaming a branch that was pushed needs the user\'s OK (the old name stays on the remote, and an open pull request for it closes on GitHub).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The new branch name, in the repo\'s style (leave out to see the current branch, the style and a suggestion).' },
        branch: { type: 'string', description: 'The branch to rename (default: the current one).' },
      },
    },
  },
  // ---- Multi-Forge tools (auto-matched GitHub, GitLab, Gitea/Forgejo; github_* tools remain aliases)
  {
    name: 'forge_prs',
    description: 'Work with Pull/Merge Requests on GitHub, GitLab, or Gitea/Forgejo (auto-detected from git remote). Actions: status, list, for_branch, get, create, update, merge, comment, review.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'list', 'for_branch', 'get', 'create', 'update', 'merge', 'comment', 'review'] },
        number: { type: 'integer' },
        repository: { type: 'string', description: 'Optional "owner/repo" or GitLab "group/sub/repo".' },
        forge: { type: 'string', enum: ['github', 'gitlab', 'gitea'] },
        remote_url: { type: 'string' },
        state: { type: 'string', enum: ['open', 'closed', 'all'] },
        filter: { type: 'string', enum: ['', 'mine', 'review_requested'] },
        q: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        head: { type: 'string' },
        base: { type: 'string' },
        draft: { type: 'boolean' },
        method: { type: 'string', enum: ['squash', 'merge', 'rebase'] },
        delete_branch: { type: 'boolean' },
        event: { type: 'string', enum: ['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'forge_issues',
    description: 'List, read, create, update, or comment on issues on GitHub, GitLab, or Gitea/Forgejo (auto-detected from git remote), or see which labels there are.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'comment', 'labels'] },
        number: { type: 'integer' },
        repository: { type: 'string' },
        forge: { type: 'string', enum: ['github', 'gitlab', 'gitea'] },
        remote_url: { type: 'string' },
        state: { type: 'string', enum: ['open', 'closed', 'all'] },
        labels: { type: 'string', description: 'Comma-separated labels. update: these replace the ones it has ("none" takes all off).' },
        q: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'forge_checks',
    description: 'CI on GitHub, GitLab, or Gitea/Forgejo: wait for the result (after a push, a new PR/MR, a merge or a rerun), look at PR/MR checks and pipeline runs, read job logs, or rerun failed jobs (GitHub, GitLab).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['wait', 'pr_checks', 'runs', 'job_logs', 'rerun_failed', 'cancel'] },
        ref: { type: 'string', description: 'A commit to wait for.' },
        run_id: { type: 'integer', description: 'Run or pipeline ID for rerun_failed.' },
        job_id: { type: 'integer', description: 'Job ID for job_logs.' },
        number: { type: 'integer' },
        repository: { type: 'string' },
        forge: { type: 'string', enum: ['github', 'gitlab', 'gitea'] },
        remote_url: { type: 'string' },
        branch: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'forge_repos',
    description: 'List, search, clone, create, or fork repositories on GitHub, GitLab, or Gitea/Forgejo.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'search', 'clone', 'create', 'fork'] },
        repository: { type: 'string', description: 'clone or fork: "owner/repo" or its address.' },
        name: { type: 'string', description: 'create: what the new one is called.' },
        private: { type: 'boolean', description: 'create: only the user sees it (default: true).' },
        forge: { type: 'string', enum: ['github', 'gitlab', 'gitea'] },
        remote_url: { type: 'string' },
        q: { type: 'string' },
        url: { type: 'string' },
        dest: { type: 'string' },
        branch: { type: 'string' },
      },
      required: ['action'],
    },
  },

  {
    name: 'forge_code',
    description: 'Read a repository on GitLab, Gitea or Forgejo (Codeberg too) without cloning it, any public one or the user\'s own: about (what it is, with its README), files (what is in a folder), read (one file), search (which files have some words in them), commits (the newest, of a branch or of one file), commit (what one changed), compare (what changed from base to head: two versions, branches or commits), branches, tags. An address of a page there works as repository, too. Leave repository out for this project\'s own.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['about', 'files', 'read', 'search', 'commits', 'commit', 'compare', 'branches', 'tags'] },
        repository: { type: 'string', description: '"owner/repo", "group/sub/repo" or the address (default: this project\'s own).' },
        path: { type: 'string', description: 'A file or folder in the repository.' },
        ref: { type: 'string', description: 'A branch, tag or commit (default: the main branch).' },
        q: { type: 'string', description: 'search: the words.' },
        base: { type: 'string', description: 'compare: from this version, branch or commit…' },
        head: { type: 'string', description: 'compare: …to this one (default: the main branch).' },
        all: { type: 'boolean', description: 'files: also everything in the folders below.' },
        offset: { type: 'integer', description: 'read: first line.' },
        limit: { type: 'integer', description: 'How many lines, commits or results.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'forge_releases',
    description: 'Releases on GitLab, Gitea or Forgejo: list, latest, get (its text and files), notes (writes down what changed since the last release, publishes nothing), create (publishes one; without body it says what changed), update, upload (adds a file to one), delete.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'latest', 'get', 'notes', 'create', 'update', 'upload', 'delete'] },
        repository: { type: 'string', description: '"owner/repo", "group/sub/repo" or the address (default: this project\'s own).' },
        tag: { type: 'string', description: 'The version, like v1.2.0.' },
        title: { type: 'string' },
        body: { type: 'string', description: 'The text in Markdown.' },
        target: { type: 'string', description: 'create: the branch or commit it is made from (default: the main branch).' },
        draft: { type: 'boolean', description: 'Only the user sees it until it is published.' },
        prerelease: { type: 'boolean' },
        path: { type: 'string', description: 'upload: the file on this PC.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'forge_inbox',
    description: 'What is waiting for the user on GitLab, Gitea or Forgejo: unread notifications (a review is asked for, an answer, failed checks), what needs them first. read marks one (id) or all of them as read.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read'] },
        repository: { type: 'string', description: 'Only from this one. "owner/repo"' },
        id: { type: 'string', description: 'read: which one (from list).' },
        all: { type: 'boolean', description: 'list: the ones already read, too. read: all of them.' },
      },
      required: ['action'],
    },
  },

  // ---- Environment Manager tool
  {
    name: 'manage_environment',
    description: 'Manage Comedy Harness Environments (Local, Git Worktree, SSH, WSL, Docker, DevContainer): list, discover SSH hosts, WSL distros & Docker/DevContainer configs, create/update/delete environments with env vars and setup scripts, test connectivity, run setup scripts, or attach extra readable folders (add_dir).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'discover', 'create', 'update', 'delete', 'test', 'run_setup', 'set_default', 'add_dir'], description: 'Environment action.' },
        id: { type: 'string', description: 'Environment ID.' },
        name: { type: 'string', description: 'Environment name.' },
        type: { type: 'string', enum: ['local', 'worktree', 'ssh', 'wsl', 'docker', 'devcontainer'], description: 'Environment type.' },
        workspace: { type: 'string', description: 'Local folder path or remote URL.' },
        base_branch: { type: 'string', description: 'Default base branch for worktrees.' },
        branch_prefix: { type: 'string', description: 'Branch prefix (e.g. "comedy/").' },
        setup_script: { type: 'string', description: 'Shell script to initialize the environment or worktree.' },
        env_vars: { type: 'object', description: 'Key-value environment variables for commands in this environment.' },
        ssh: { type: 'object', description: 'SSH config: { host, user, port, identityFile, remotePath }.' },
        wsl: { type: 'object', description: 'WSL config: { distro, remotePath }.' },
        docker: { type: 'object', description: 'Docker/DevContainer config: { runtime, image, container, hostPath, workspaceFolder, readOnly, network, mounts, containerEnv, postCreateCommand }.' },
        folders: { type: 'array', items: { type: 'string' }, description: 'More absolute folder paths the AI may work in besides workspace (local and worktree; chats using the environment get them).' },
        pinned: { type: 'boolean', description: 'Pin to the top of the environments list (true) or unpin (false).' },
        dir: { type: 'string', description: 'Extra directory path to attach to this chat (for action="add_dir").' },
      },
      required: ['action'],
    },
  },

  // ---- How fast is it, before and after (lib/benchmark.js)
  {
    name: 'benchmark',
    description: 'Measure how fast something is, and whether a change made it faster or slower. It runs several times, in turns, and the answer says what is sure and what is only chance: never judge speed from one run. commands: one command, or some to compare, like ["node old.js", "node new.js"]. The same command measured again is compared with its last time by itself, so: measure, change the code, measure again. against: "last commit", a branch or a tag: the same command in that code, too (nothing is undone). models: how many tokens per second models write, like ["gemma4:e4b"]; "this" is you. open: how long an address, a program or a file takes to open.',
    parameters: {
      type: 'object',
      properties: {
        commands: { type: 'array', items: { type: 'string' }, description: 'Each has to end by itself' },
        against: { type: 'string', description: 'With commands: "last commit", a branch, a tag or a commit' },
        models: { type: 'array', items: { type: 'string' } },
        open: { type: 'string', description: 'https://…, the name of a program, or a file' },
        runs: { type: 'integer', description: 'How often (it finds out by itself; more shows smaller differences)' },
      },
    },
  },

  // ---- Throwaway copies for testing (lib/testcopy.js)
  {
    name: 'test_copy',
    description: 'To try something and THROW IT AWAY (for work you want to keep, use enter_worktree): a copy of the project (or one folder of it) for testing, in this chat\'s scratchpad, with a throwaway data folder next to it: try what could break things (deleting data, a migration, a reset, a risky command, a test that writes files) there instead of in the user\'s real project. It copies the files as they are now, uncommitted changes included; big dependency folders (node_modules, .venv) are linked, caches and .git left out. The result gives both paths and how to use them. action: make (default), list, remove.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['make', 'list', 'remove'], description: 'make (default), list, or remove (name, or "*" for all).' },
        from: { type: 'string', description: 'The folder to copy (default: the whole working folder).' },
        name: { type: 'string', description: 'A short name for the copy (make), or the copy to remove.' },
        link: { type: 'boolean', description: 'false: copy node_modules and other dependency folders instead of linking them (needed to install packages in the copy).' },
        git: { type: 'boolean', description: 'true: a Git clone with the project\'s history (on its current branch), the uncommitted changes laid over it, and no remote, for tests that need git log, diff, stash, reset or commits.' },
      },
    },
  },

  // ---- The project's dev server. preview_server is the one models are shown (public/toolchoice.js); the preview_* tools
  // below are what it runs, and older names that still work.
  PREVIEW_SERVER,
  {
    name: 'preview_list',
    description: 'List running preview dev servers and available configurations from .comedy/launch.json or auto-detected project scripts.',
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
    name: 'read_terminal',
    description: 'Read the recent output of a user terminal from the Terms pane (ANSI stripped, capped). Read-only: it never types into or controls the terminal. terminal: its id or name (default: the most recently active one); lines: how many (default 80, max 500).',
    parameters: {
      type: 'object',
      properties: {
        terminal: { type: 'string', description: 'Terminal id or name (default: the most recently active one).' },
        lines: { type: 'integer', description: 'How many recent lines (default 80, max 500).' },
      },
    },
  },
  {
    name: 'read_tasks', // (lib/tasks.js)
    description: 'Look at what ran before: every command and background task of this chat, newest first, also from before a restart or by another model, with how each ended. With task_id: that one, and what it printed. It only reads (manage_task starts and stops).',
    parameters: {
      type: 'object',
      properties: {
        task_id: { type: 'string', description: 'One of them: its command, how it ended and its newest output.' },
        earlier: { type: 'integer', description: 'With task_id: 1, 2, … shows older parts of a long output.' },
        find: { type: 'string', description: 'Only those with these words in the command or in what it printed.' },
        all_chats: { type: 'boolean', description: 'Also what ran in the user\'s other chats.' },
        offset: { type: 'integer', description: 'The list: skip this many (the next page).' },
      },
    },
  },
  // ---- Media made with code (lib/media): pictures, icons, sounds and videos, offline, nothing downloaded.
  {
    name: 'create_image',
    description: 'Make a picture with code: an app icon or logo, a banner, an illustration, a chart or a diagram. '
      + 'svg: a whole <svg> document (best for icons and logos), or html with css: a page (layout, text, gradients; libs adds chart, mermaid, katex, gridjs). '
      + 'The user\'s own photo goes into it by its name in this chat or its file: <img src="Image 1">, or <image href="photo.jpg"> in an svg. Nothing is loaded from the web. '
      + 'Saves a PNG (or jpeg, webp); a path ending in .svg (or format svg) saves the drawing itself as a real .svg file, sharp at any size and animated if it has animation; icon: true saves a Windows .ico with every size plus its 256 px PNG. '
      + 'To change a part of a picture made from svg, never send the whole svg again: source (the .svg file, or the picture) and changes: [{part: "wing", svg: "<g id=\\"wing\\">...</g>"}], [{part: "wing", set: {fill: "#c33"}}] or [{find: "old text", replace: "new text"}]. So give each main part an id. '
      + 'ratio sets the shape (1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 4:5, 21:9); an svg\'s viewBox must have the same shape. '
      + 'The picture comes back to you, with what Comedy Harness found wrong in it (broken references, cut-off text, a missing font, an empty or flat picture): look at it and fix what is off before you call it done. '
      + 'When the same thing fails twice, switch method instead of trying it again: svg filters, masks, blur or text layout that break → html with css (layered gradients, box-shadow, filter: blur(), real text layout); an html layout that overflows or will not line up → svg with exact positions; a real object with depth and light → create_3d. '
      + 'Drafts: path scratchpad/name.png. Without path it goes in media/images of the working folder. '
      + 'For an illustration, scene, character or poster, follow find_guide picture-craft (plan, palette, one light, layers back to front, shading, detail, a worked example): a first try is flat shapes on an empty background.',
    parameters: {
      type: 'object',
      properties: {
        svg: { type: 'string', description: 'A whole <svg> document (with viewBox), each main part in a <g id="...">.' },
        source: { type: 'string', description: 'Instead of svg: the .svg file, or a picture made from svg, to change (with changes) or to save in another format (with path).' },
        changes: { type: 'array', items: { type: 'object' }, description: 'With source, in order: {part: "id", svg: "the part drawn again"}, {part, set: {attribute: value}}, {part, add: "before"|"after"|"inside", svg: "a new element"}, {part, remove: true}, {find, replace, all}.' },
        html: { type: 'string', description: 'A page to render (instead of svg).' },
        css: { type: 'string', description: 'Styles for html.' },
        ratio: RATIO_PARAM,
        width: { type: 'integer', description: 'Pixels (default: from ratio, else 1024).' },
        height: { type: 'integer', description: 'Pixels (default: from ratio, else as wide as it is for svg, 1024 for html).' },
        scale: { type: 'number', description: 'Pixel density: 2 for a sharp @2x picture (default 1).' },
        background: { type: 'string', description: 'A CSS colour behind it (default transparent; white for jpeg).' },
        format: { type: 'string', enum: ['png', 'jpeg', 'webp', 'svg'] },
        quality: { type: 'number', description: 'jpeg/webp quality, 0 to 1.' },
        icon: { type: 'boolean', description: 'Save a .ico icon set (16 to 256 px) and its 256 px PNG.' },
        sizes: { type: 'array', items: { type: 'integer' }, description: 'icon: the sizes (default 16, 24, 32, 48, 64, 128, 256).' },
        libs: { type: 'array', items: { type: 'string', enum: ['chart', 'mermaid', 'katex', 'gridjs', 'richmd'] }, description: 'Libraries for html (Chart.js, Mermaid, KaTeX, Grid.js, Markdown).' },
        path: { type: 'string', description: 'Where to save it, like "assets/logo.png", "assets/logo.svg" or "build/icon.ico".' },
        name: { type: 'string', description: 'A name for the file when there is no path.' },
      },
    },
  },
  {
    name: 'create_sound',
    description: 'Make any sound with code (nothing recorded or downloaded): a timer beep, an alarm, a game gunshot, footsteps on metal, rain, a door creak, a jingle, a whole song. '
      + 'preset: a ready-made effect (list_presets: true lists everything: beep, timer_done, alarm_clock, click, notification, coin, jump, laser, gunshot, explosion, whoosh, footstep, rain and more); variation (0 to 1) and seed give a different take. '
      + 'spec: the sound as data, built from scratch. Layers: {layers: [{type: "osc"|"noise"|"fm"|"drum"|"pluck", wave, freq, freq_end, envelope, filter, gain, pan, start, duration}]}; '
      + 'physical sounds: {type: "footsteps", surface: "metal_plate"|"wood_floor"|"gravel"|"snow"..., shoe, pace, count, wetness}, {type: "impact", material: "glass"|"metal_pipe"|"wood_solid"..., force, size}, {type: "liquid", kind: "drip"|"splash"|"rain"|"bubbles"...}, {type: "friction", kind: "creak"|"scrape"|"squeak"...}. '
      + 'Music: {tempo, tracks: [{instrument: "grand_piano", notes: "C4/1 E4/1 G4/2"}, {instrument: "violin", articulation: "legato", notes: "..."}, {instrument: "pad", chords: "Am7/4 F/4 C/4 G/4"}, {drums: {kick: "x...x...", snare: "....x...", hat: "x.x.x.x."}}]}: about 190 instruments modelled from their physics (guitars, sitar, koto, violin, erhu, clarinet, sax, duduk, trumpet, Rhodes, Hammond, marimba, gamelan, tabla, choir, theremin, 303, 808...), '
      + 'playing styles (articulation: legato, staccato, mute, pizzicato, tremolo, flutter, harmonics, roll), tuning (just, pelog, slendro, maqam), and soft notes sound softer, hard ones brighter. '
      + 'In time: {sequence: [{at: 0.5, sound: "coin"}]}. Effects anywhere: effects: [{type: "reverb"|"delay"|"eq"|"compressor"|"filter"|"saturator"|"chorus"|"bitcrush", mix}], '
      + 'a real space {type: "space", kind: "cathedral"|"bathroom"|"cave"|"amp_4x12"|"telephone"|"guitar_body"...}, {type: "rotary"} (Leslie), {type: "pitch_shift", semitones} (keeps a voice natural), {type: "formant_shift", semitones} (bigger or smaller). '
      + 'character: "wet"|"underwater"|"distant"|"telephone"|"giant"|"robotic"... on the spec, a track or a layer adds the effects for it. list_presets: "recipes" gives ready specs for common effects. '
      + 'Speech, with the computer\'s own voices: say: "Welcome back" (or a list of lines, one after another), with voice ("female", "male" or a name) and lang (the text\'s language, like "id"); in a spec, a layer {type: "speech", text, voice, lang, start} that takes effects and character like any other. '
      + 'Saves a .wav. For an app or game, sounds: {"shot": spec, "coin": spec} saves one small .js module that plays them (no audio files). '
      + 'You get back a description and a picture of the sound to check it. Guide: find_guide media-studio.',
    parameters: {
      type: 'object',
      properties: {
        preset: { type: 'string', description: 'A ready-made effect by name.' },
        spec: { type: 'object', description: 'The sound as data (layers, tracks, sequence, effects, duration, tempo, seed).' },
        say: { type: 'string', description: 'A line to speak (a spoken line, a voice-over). A list of strings: several lines.' },
        voice: { type: 'string', description: 'say: "female", "male", or a voice\'s name (list_presets: "voices").' },
        lang: { type: 'string', description: 'say: the language of the text, like "en", "id" or "ja".' },
        speed: { type: 'number', description: 'say: 0.5 (slow) to 2 (fast), default 1.' },
        sounds: { type: 'object', description: 'Several named specs saved as one .js module for an app: {"name": spec}.' },
        format: { type: 'string', enum: ['wav', 'module'], description: 'wav (default) or module (a .js file for an app).' },
        module_format: { type: 'string', enum: ['esm', 'global'], description: 'module: esm (import it, default) or global (a <script> tag that sets window.ComedySound).' },
        variation: { type: 'number', description: 'preset: 0 to 1, how different from the usual take.' },
        pitch: { type: 'number', description: 'preset: semitones up or down.' },
        seed: { type: 'integer', description: 'Another number gives another take of the same sound.' },
        bits: { type: 'integer', enum: [16, 24, 32] },
        list_presets: { type: 'string', description: 'List instead of making a sound: "all" for every name, or one topic in full: "instruments", "sfx", "recipes", "materials", "spaces", "characters", "voices".' },
        path: { type: 'string', description: 'Where to save it, like "assets/sfx/shot.wav" or "src/sounds.js".' },
        name: { type: 'string', description: 'A name for the file when there is no path.' },
      },
    },
  },
  {
    name: 'create_video',
    description: 'Make a video with code: an animation, a title card, an intro, a chart that grows, a demo clip for an app or game. '
      + 'code: a canvas scene, function draw(ctx, t, info) { ... } drawn for every frame at t seconds (info: width, height, frame, progress, ease.inOut/out/outBack/outBounce; Math.random is seeded; an optional async setup(info) runs first). '
      + 'Several shots: const scenes = [{ duration: 3, draw(ctx, t, info) {...} }, { duration: 2, transition: "whip", draw(...) }] (a scene with kind: "3d", setup and update is a Three.js shot, as in create_3d), with transitions between them (dissolve, wipe, iris, push, whip, zoom, cube, flip, page-curl, glitch, ink, shatter and more), const effects = [{ type: "flash", at: 2 }, { type: "grain" }], and a camera in every scene: info.rig.shake({ at: 1.2 }), rig.move([{ at: 0, zoom: 1 }, { at: 2, zoom: 1.4, rotate: 6 }]), rig.punch(), rig.follow(). '
      + 'Or html with css: a page animated with CSS animations, the Web Animations API or requestAnimationFrame. '
      + 'sound: a create_sound spec for its soundtrack (or audio: a .wav file). mp4 (default), webm or gif. ratio sets the shape (16:9 default, 9:16 for phones, 1:1, 4:5...): draw from info.width and info.height, never fixed numbers. '
      + 'You get back 9 frames to check it (with scenes: the moments that matter, labelled, and the timeline), with what Comedy Harness found wrong (nothing moves, empty frames). Without path it goes in media/videos. '
      + 'When the same thing fails twice, switch method: an html page that will not animate right → a canvas scene, where every frame is drawn from t; a canvas scene too slow or too heavy → fewer layers, no ctx.filter on every frame, or gif at a smaller size. '
      + 'Follow find_guide video-craft (beats, easing, depth, text, an ending that holds, sound on the beat, a worked example): a first try slides things in a straight line and stops dead. For shots, transitions, effects and camera moves also find_guide film-craft.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The canvas scene (JavaScript with a draw function).' },
        html: { type: 'string', description: 'An animated page (instead of code).' },
        css: { type: 'string', description: 'Styles for html.' },
        ratio: RATIO_PARAM,
        width: { type: 'integer', description: 'Pixels (default: from ratio, else 1280).' },
        height: { type: 'integer', description: 'Pixels (default: from ratio, else 720).' },
        fps: { type: 'integer', description: 'Frames per second (default 30; 15 for gif).' },
        duration: { type: 'number', description: 'Seconds (default 5, at most 120). With scenes the video is as long as they add up to.' },
        check_at: { type: 'array', items: { type: 'number' }, description: 'Moments (seconds) the contact sheet must show, to check them.' },
        format: { type: 'string', enum: ['mp4', 'webm', 'gif'] },
        sound: { type: 'object', description: 'A soundtrack made with code: a create_sound spec.' },
        audio: { type: 'string', description: 'A .wav file for the soundtrack.' },
        libs: { type: 'array', items: { type: 'string', enum: ['chart', 'mermaid', 'katex', 'gridjs', 'richmd'] } },
        assets: { type: 'object', description: 'Files the scene loads, {"logo.png": "assets/logo.png"}; the scene fetches them by name.' },
        path: { type: 'string', description: 'Where to save it, like "media/intro.mp4".' },
        name: { type: 'string', description: 'A name for the file when there is no path.' },
      },
    },
  },
  {
    name: 'create_3d',
    description: 'Make 3D with code (Three.js, offline): a product shot, a 3D logo or title, a character or creature, a room, a spinning showcase video, a model for a game or a 3D printer. '
      + 'code: a scene, async function setup(info) { ... } that builds it (info.THREE, info.scene, info.camera, info.renderer, info.kit; return the main object), and for motion function update(t, info) { ... } run for every frame at t seconds (info.progress 0 to 1, info.ease). '
      + 'info.kit does the hard parts: studio() (backdrop, floor, soft key, fill and rim lights, shadows), frame(object) (the camera fits it), orbit(), text3d("Hi", {font: "Segoe UI Black"}) (3D text in any installed font), label(), roundedBox(), '
      + 'model("x.glb") and texture("wood.jpg") (files given in assets), play(gltf) (its animation), environment(), bloom(), dof(), outline(), spring(). Math.random is seeded. '
      + 'format decides what you get: png, jpeg or webp a picture; mp4, webm or gif a video (duration, sound); glb, stl or obj a 3D model file (glb keeps colours, materials and animations; stl is for 3D printing). '
      + 'info.rig moves the camera: rig.move([{ at: 0, angle: -30, distance: 6, target: [0, 1, 0] }, { at: 3, angle: 40, distance: 4 }]), rig.shake({ at: 1.5 }), rig.punch(), rig.follow(object). '
      + 'A video of several shots: const scenes = [{ duration: 3, setup, update }, { duration: 3, transition: "flip", setup, update }] (a scene with draw(ctx, t, info) is a 2D canvas shot), and const effects = [...]. '
      + 'You get back the picture, 9 frames of the video, or the model from four sides, to check. Without path it goes in media/images, media/videos or media/models. '
      + 'Follow find_guide 3d-craft (light, materials, camera, composition, motion, models, a worked example): a first try is a grey box in the dark. For shots, transitions, effects and camera moves also find_guide film-craft.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The scene: JavaScript with async function setup(info) and, to move, function update(t, info).' },
        format: { type: 'string', enum: ['png', 'jpeg', 'webp', 'mp4', 'webm', 'gif', 'glb', 'stl', 'obj'], description: 'png (default), or mp4 when there is a duration.' },
        ratio: { ...RATIO_PARAM, description: `A picture or video: ${RATIO_PARAM.description} A model file has no frame.` },
        width: { type: 'integer', description: 'Pixels (default: from ratio, else 1024 for a picture, 1280 for a video).' },
        height: { type: 'integer', description: 'Pixels (default: from ratio, else 1024 for a picture, 720 for a video).' },
        duration: { type: 'number', description: 'A video: seconds (default 5, at most 120). With scenes the video is as long as they add up to.' },
        check_at: { type: 'array', items: { type: 'number' }, description: 'A video: moments (seconds) the contact sheet must show, to check them.' },
        fps: { type: 'integer', description: 'A video: frames per second (default 30; 15 for gif).' },
        time: { type: 'number', description: 'A picture or model: the moment of the scene to show, in seconds (default 0).' },
        background: { type: 'string', description: 'A CSS colour behind it, or "transparent" for a picture with no background (with kit.shadowCatcher()).' },
        quality: { type: 'number', description: 'jpeg/webp quality, 0 to 1.' },
        sound: { type: 'object', description: 'A video soundtrack made with code: a create_sound spec.' },
        audio: { type: 'string', description: 'A .wav file for a video soundtrack.' },
        assets: { type: 'object', description: 'Files the scene loads by name: {"chair.glb": "models/chair.glb", "wood.jpg": "assets/wood.jpg", "sky.hdr": "assets/sky.hdr"}.' },
        path: { type: 'string', description: 'Where to save it, like "media/logo.png", "assets/ship.glb" or "print/bracket.stl".' },
        name: { type: 'string', description: 'A name for the file when there is no path.' },
      },
      required: ['code'],
    },
  },
  // ---- Computer use (lib/computer): the user's desktop (Windows, macOS or Linux), driven like a person would.
  {
    name: 'computer',
    description: "Use the user's computer (Windows, macOS or Linux) like a person: see the screen, click, type, press keys, scroll, drag, switch windows. "
      + 'Start with open_app (text: the app\'s name, like "Discord"; one that is open comes to the front) or with screenshot. '
      + 'Say what to use with target (the words on the control: "Save") or ref (its number in a list): both are looked up right before the click. '
      + `${POINT_WORDS.px} `
      + `${LOOK_WORDS.px} then does the next steps in the same call. `
      + 'scroll moves the page or list you point at (direction, amount), or until the words in text are in view. find says where words are, elements lists the controls of a window, zoom looks closer, measure gives exact margins (centring, alignment). '
      + 'The user sees a bar while you work and can pause you, take over, or stop you with Esc. Comedy Harness waits in a small corner window, left out of your pictures, until you call done. '
      + 'On a Mac, cmd is the Command key. Never type passwords or solve CAPTCHAs: ask_help asks the user and waits until they click Done. Call done when you finish. Guide: find_guide computer-use.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['screenshot', 'zoom', 'measure', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'move', 'drag', 'scroll', 'type', 'key', 'wait', 'find', 'elements', 'element', 'windows', 'focus_window', 'window', 'open_app', 'screens', 'cursor_position', 'ask_help', 'done'] },
        target: { type: 'string', description: 'The words on the control to use, like "Save". For type: the box to fill (what a one-line box holds is replaced). When several controls say it, you get them with their refs.' },
        ref: { type: 'integer', description: 'The number of a control, from a list or find. Use it like target.' },
        coordinate: { type: 'array', items: { type: 'number' }, description: '[x, y] in screen units, without target or ref. For a place that is no control, like a spot in a picture.' },
        to: { type: 'array', items: { type: 'number' }, description: 'drag: where to let go, [x, y] or [ref].' },
        region: { type: 'array', items: { type: 'number' }, description: 'zoom, measure: [x, y, width, height]. In screen units. window resize: the new box.' },
        text: { type: 'string', description: 'What to type, open or look for, or the keys. type: the text. key: "enter", "ctrl+s", "alt+tab", "ctrl+a backspace" (space = one after another). open_app: the app\'s name, a file or a web address. find, wait: words. scroll: scroll until these words are in view. ask_help: what the user should do, one short sentence. element set_value: the value.' },
        then: { type: 'array', items: { type: 'object' }, description: 'The next actions, done in the same call. For steps you are sure of: [{"action": "type", "target": "Name", "text": "Ada"}, {"action": "key", "text": "enter"}]. It stops at one that does not work.' },
        op: { type: 'string', description: 'window: minimize, maximize, restore, close, move (coordinate = new top left) or resize (region). open_app: focus (default), restart (close it and open it again) or new (another window). wait: gone (until the words have left the screen). element: invoke, toggle, expand, collapse, select, set_value, focus or scroll_into_view.' },
        window: { type: 'string', description: 'Part of a window title, an app name or an hwnd. For focus_window, window, elements, find and target.' },
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'], description: 'scroll direction (default down).' },
        amount: { type: 'number', description: 'scroll: notches (default 3).' },
        seconds: { type: 'number', description: 'wait: how long (default 2). With text, the longest to wait for it (default 15).' },
        modifiers: { type: 'string', description: 'Keys held during a click, like "ctrl+shift".' },
        repeat: { type: 'integer', description: 'key: press it this many times.' },
        scale: { type: 'number', description: 'zoom: the most magnification (1 to 8, default 4).' },
        grid: { type: 'boolean', description: 'screenshot: draw labelled lines every 100 screen units.' },
        marks: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'screenshot, zoom: points to mark with crosses. [[x, y], ...], to check where a click would land.' },
        screen: { type: 'integer', description: 'Which display to work on (0 = the main one); see screens.' },
        status: { type: 'string', description: "A few words for the user on the bar, in the user's language (for example \"Opening Settings\")." },
      },
      required: ['action'],
    },
  },
  // A plain look at the screen (lib/tools/running.js screen_capture, lib/computer/look.js): every mode, the desktop app, the
  // browser version, the terminal and IDE sessions, wherever this PC's screen can be seen.
  {
    name: 'screen_capture',
    description: 'See the screen: one screenshot of the whole screen, for a model that can see images, whenever you need to look (what the user is looking at, an error on screen, how an app you started looks). '
      + 'It only looks: no clicks, no computer-use session. The user is asked every time. In the desktop app, Comedy Harness steps aside first (a small window in a corner, left out of the picture), so the picture shows what is behind it; it comes back when your turn ends. '
      + 'display: which screen (0 = the first). To click or type there, use the computer tool.',
    parameters: { type: 'object', properties: { display: { type: 'number', description: 'Which screen (0 = the first)' } } },
  },
  {
    name: 'open_application',
    description: 'Open an app by name (as the Start menu, Launchpad or app menu shows it: "Discord", "Google Chrome", "Calculator"), a file, a folder, or a web address (asks approval first). '
      + 'An app that is already open comes to the front instead of opening twice; it waits for the app\'s window. No project folder is needed. To work inside the app afterwards (click, type), use the computer tool.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'The app name, a file or folder path, or a URL.' },
        if_running: { type: 'string', enum: ['focus', 'restart', 'new'], description: 'When the app is already open: focus (default: bring it to the front), restart (close it and open it again; unsaved work in it is lost), new (open another window).' },
      },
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
    name: 'sleep_timer',
    description: 'Go to sleep while something finishes, instead of polling or running a sleep command. Use it for any wait: it wakes on the FIRST of the timer being up, the watched task ending, "until" (a regular expression) matching that task\'s output, or the user sending a message. With command or path it watches that instead: it runs the command (or reads the file) again and again until "until" matches. For anything that can take longer than about two minutes, start it with manage_task start, then sleep_timer with its task_id. Leave seconds out to let Comedy Harness estimate from the task\'s progress and past runs of the same command; when it wakes and the work is not done, call it again with the suggested time. reason: what you wait for, short, shown to the user.',
    parameters: {
      type: 'object',
      properties: {
        seconds: { type: 'number', description: 'How long to sleep (optional: Comedy Harness estimates from progress and history when a task_id is given).' },
        reason: { type: 'string', description: 'What you wait for, short (shown to the user).' },
        task_id: { type: 'string', description: 'A background task from manage_task start / run_command to wait for.' },
        until: { type: 'string', description: 'A regular expression looked for in that task\'s output (or the command\'s, or the file): wake as soon as it matches.' },
        command: { type: 'string', description: 'Watch the output of this command (needs until).' },
        path: { type: 'string', description: 'Watch this file (needs until).' },
        every_seconds: { type: 'integer', description: 'With command or path: how often to look (default 5).' },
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
    description: 'List currently active helper agents, background agents, and teammates in this chat. With agent: how far that one is, with the last steps it took.',
    parameters: { type: 'object', properties: { agent: { type: 'string', description: 'Only this helper: its name or id' } } },
  },
  {
    name: 'stop_agent',
    description: 'Stop a helper agent you started in the background: it goes the wrong way, or isn\'t needed any more. What it changed until then stays. list_agents shows their names and how far each is.',
    parameters: { type: 'object', properties: { agent: { type: 'string', description: 'The helper\'s name or id. Leave it out when only one is running' } } },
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
  {
    name: 'undo_changes',
    description: 'Undo what this chat changed in the working folder, or bring it back. Uses the same per-turn copies as /rewind, including what commands changed when workspace snapshots are on. The result names every file put back, deleted, skipped or left alone. Git history is never rewritten (a commit made since the turn started is named instead).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'undo', 'redo'], description: 'list shows the turns and files this chat changed; undo (default) puts them back; redo brings back what the last undo removed.' },
        scope: { type: 'string', description: 'For undo: "last" (default; the turn running now if it already changed files, else the one before), "all", or a turn id from action "list" (that turn and the turns after it).' },
        file: { type: 'string', description: 'Only this file: relative to the working folder or a full path.' },
        force: { type: 'boolean', description: 'Also put back files someone else changed since the AI wrote them. Only after asking the user.' },
      },
    },
  },
  // Moving, copying and deleting files, renaming in code, documents, PDFs, pictures, sound and video, databases, requests,
  // secrets and automations (public/filetools.js).
  ...FILE_TOOLS.map(({ hint, ...t }) => t),
  // The app's own guide, the user's chats, a setting, reminders and what this computer is (public/apptools.js).
  ...APP_TOOLS.map(({ hint, ...t }) => t),
  // Counting, sorting, picking at random, a password, a QR code (public/exactwords.js), and code that only calculates (public/codebox.js).
  ...EXACT_TOOLS, { name: CALC_CODE, description: CALC_CODE_DESCRIPTION, parameters: CALC_CODE_PARAMS },
  ...PACKAGE_TOOLS, // old and unsafe packages (public/packagetool.js)
];

// Tools safe to expose in read-only Plan mode (in addition to core read tools).
export const EXTRA_PLAN_TOOLS = new Set([
  'github_prs', 'github_issues', 'github_checks', 'github_repos', 'forge_prs', 'forge_issues', 'forge_checks', 'forge_repos', 'github_code', 'github_releases', 'github_inbox', 'forge_code', 'forge_releases', 'forge_inbox', 'manage_environment',
  'preview_list', 'preview_logs', 'preview_console_logs', 'preview_network', 'preview_snapshot',
  'preview_screenshot', 'preview_inspect', 'preview_resize', 'list_windows', 'read_terminal', 'read_tasks', 'mcp_resources', 'computer', 'screen_capture',
  'list_agents', 'cron_list', 'exit_plan_mode', 'read_database', 'app_help', 'system_info', 'count_and_sort', 'calculate_with_code', 'check_packages',
]);

// Parse a human interval string ("30s", "5m", "1h", "1m30s") into milliseconds (clamped 15s .. 24h).
export function parseLoopInterval(spec = '5m') {
  const s = String(spec || '').trim().toLowerCase();
  if (!s) return 5 * 60 * 1000;
  if (/^\d+$/.test(s)) return Math.min(Math.max(Number(s) * 1000, 15000), 24 * 3600 * 1000);
  if (!/^(?:\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?=\s|,|\d|$)[\s,]*)+$/.test(s)) return null;
  let total = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?=\s|,|\d|$)/g)) {
    const n = Number(m[1]);
    const u = m[2][0];
    if (u === 'h') total += n * 3600 * 1000;
    else if (u === 'm') total += n * 60 * 1000;
    else total += n * 1000;
  }
  if (!total) return null;
  return Math.min(Math.max(Math.round(total), 15000), 24 * 3600 * 1000);
}
