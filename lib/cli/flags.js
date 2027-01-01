// The flags of `comedy` and `comedy run`, moved out of cli.js.
import path from 'node:path';

export function createFlags({ cmd }) {
  function parseFlags(argv) {
    const opts = { rest: [], unknown: [] };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      const next = argv[i + 1];
      if (a === '--mode' && next) opts.mode = argv[++i];
      else if (a === '--perm' && next) opts.perm = argv[++i];
      else if (a === '--model' && next) opts.model = argv[++i];
      else if (a === '--attach' && next) (opts.attach ||= []).push(argv[++i]);
      else if ((a === '--dir' || a === '-C') && next) { const d = argv[++i]; opts.dir = /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(d) ? d : path.resolve(d); } // ssh/wsl/docker/devcontainer URLs keep their scheme
      else if (a === '--yes' || a === '-y') opts.yes = true;
      else if ((a === '--max-turns' || a === '--max-steps') && next) opts.maxTurns = Math.max(1, Math.min(200, parseInt(argv[++i], 10) || 25));
      else if (a === '--effort' && next) opts.effort = String(argv[++i]).toLowerCase().replace(/^auto$/, 'on');
      else if (a === '--print' || a === '-p') opts.print = true;
      else if (a === '--output-format' && next) opts.format = String(argv[++i]).toLowerCase();
      else if (a === '--json') opts.format = 'json';
      else if (a === '--continue' || a === '-c') opts.cont = true;
      else if ((a === '--resume' || a === '-r') && next && !next.startsWith('-')) opts.resume = argv[++i];
      else if (a === '--resume' || a === '-r') opts.resume = 'pick';
      else if (a === '--no-save') opts.noSave = true;
      else if (a === '--dry-run' || a === '--uninstall' || a === '--doctor') opts[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = true; // comedy setup-ide / ci-init
      else if (a === '--force') opts.force = true; // comedy ci-init
      else if (a === '--out' && next) opts.out = String(argv[++i]); // comedy ci-init
      else if (a === '--trace' && next) opts.trace = String(argv[++i]); // comedy run --trace <file.jsonl>: write the turn's reasoning trace
      else if (a === '--trigger' && next) opts.trigger = String(argv[++i]); // comedy ci-init
      else if (a === '--ablate') opts.ablate = true;
      else if (a === '--title' && next) opts.title = String(argv[++i]).slice(0, 120);
      else if (a === '--automation' && next) opts.automation = String(argv[++i]).slice(0, 80); // run by the server's scheduler
      // Permission rules for this run only (the "flag" scope, public/permrules.js): --allow "run_command(npm test)"
      else if (['--allow', '--ask', '--deny'].includes(a) && next) (opts.rules ||= []).push(`${a.slice(2)} ${argv[++i]}`);
      else if ((a === '--allowedTools' || a === '--allowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `allow ${t}`));
      else if ((a === '--disallowedTools' || a === '--disallowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `deny ${t}`));
      else if (a === '--fallback-model' && next) opts.fallback = String(argv[++i]).split(',').map((x) => x.trim()).filter(Boolean);
      else if (a === '--max-budget-usd' && next) opts.budget = Math.max(0, Number(argv[++i]) || 0);
      else if (a === '--archived') opts.archived = true; // comedy sessions --archived: the archived chats
      else if (a === '--all') opts.all = true; // comedy sessions --all: every chat, not only the newest 25
      else if (a === '--category' && next) opts.category = String(argv[++i]).toLowerCase(); // comedy memory add/list
      else if (a === '--project') opts.project = true; // comedy memory / comedy vault: scope to current project
      else if (a === '--json-schema' && next) opts.jsonSchema = String(argv[++i]);
      else if (a === '--advisor' && next) opts.advisor = String(argv[++i]);
      else if (a === '--fast') opts.fast = true;
      else if (a === '--bg' || a === '--background') opts.bg = true;
      else if (a === '--session-id' && next) opts.sessionId = String(argv[++i]);
      else if (a === '--fork-session') opts.fork = true;
      else if (a === '--from-pr' && next) opts.fromPr = String(argv[++i]);
      else if (a === '--input-format' && next) opts.inputFormat = String(argv[++i]).toLowerCase();
      else if (a === '--permission-prompt-tool' && next) opts.permTool = String(argv[++i]);
      else if (a === '--question-prompt-tool' && next) opts.questionTool = String(argv[++i]);
      else if (a === '--include-partial-messages') opts.partial = true;
      else if (a === '--include-hook-events') opts.hookEvents = true;
      else if (a === '--bare') opts.profile = 'bare';
      else if (a === '--safe-mode') opts.profile = 'safe';
      else if (a === '--restricted') opts.profile = 'restricted';
      else if (a === '--trust') opts.trust = 'trusted';
      else if (a.startsWith('--trust=')) opts.trust = a.slice('--trust='.length).toLowerCase() === 'session' ? 'session' : 'trusted';
      else if (a === '--sha256' && next) opts.sha256 = String(argv[++i]).trim();
      else if (a === '--only' && next) opts.only = String(argv[++i]); // comedy export-all / import-all: only these parts
      else if (a === '--vault' || a.startsWith('--vault=')) opts.vault = a.slice(8) || true; // comedy export-all: the notes of the connected vault, or of this one
      else if (a === '--vault-to' && next) opts.vaultTo = path.resolve(argv[++i]); // comedy import-all: where the notes go
      else if (a === '--keys') opts.keys = true; // comedy export-all / import-all: the API keys too, locked with a password
      else if (a === '--help' || a === '-h') opts.help = true;
      else if (a === '--version' || a === '-v') opts.version = true;
      else if (a === '-') opts.stdin = true; // read the prompt from what is piped in
      else if (cmd === 'rewind' && ['--both', '--code', '--chat', '--code-only', '--chat-only', '--code-and-chat'].includes(a.toLowerCase())) opts.rewindMode = a.toLowerCase();
      else if (['benchmark', 'bench'].includes(cmd) && /^--(?:runs|against|open)$/.test(a) && next) (opts.bench ||= {})[a.slice(2)] = String(argv[++i]);
      else if (cmd === 'test' && a === '--base' && next) opts.base = String(argv[++i]);
      else if (cmd === 'test' && a.startsWith('--base=')) opts.base = a.slice('--base='.length);
      else if (cmd === 'test' && a === '--headed') opts.headed = true;
      else if (a === '--') { opts.rest.push(...argv.slice(i + 1)); break; } // (what follows is text, whatever it begins with)
      else if (a.startsWith('-') && a.length > 1 && !/\s/.test(a)) opts.unknown.push(a); // ("- check the mail\n- tidy up" is a list, not an option: automations begin like that)
      else opts.rest.push(a);
    }
    return opts;
  }

  return { parseFlags };
}
