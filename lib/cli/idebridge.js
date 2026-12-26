// What the IDE that started `comedy acp` does for it: files and terminals of its own. Moved out of cli.js.
import fs from 'node:fs';
import path from 'node:path';

export function createIdeBridge({ acpCaps, acpPending, emit, srv, live }) {
  let acpReqSeq = 0;
  function acpHostCall(op, params, signal) {
    if (live.JSON_MODE !== 'stream-json') return Promise.reject(new Error('ACP bridge unavailable'));
    const id = `acp_${++acpReqSeq}_${Date.now().toString(36)}`;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        if (!acpPending.has(id)) return;
        acpPending.delete(id);
        emit({ type: 'acp_cancel', id });
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      };
      if (signal?.aborted) { reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); return; }
      signal?.addEventListener('abort', onAbort, { once: true });
      acpPending.set(id, {
        resolve: (v) => { signal?.removeEventListener('abort', onAbort); resolve(v); },
        reject: (e) => { signal?.removeEventListener('abort', onAbort); reject(e); },
      });
      emit({ type: 'acp_request', id, op, params });
    });
  }
  function acpToolFn(name) {
    if (live.JSON_MODE !== 'stream-json') return null;
    const isLocalWs = (ws) => !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws || '').trim());
    const absOf = (ws, p) => srv.resolveIn(ws, p);
    if (name === 'read_file' && acpCaps.fsRead) {
      return async (args, ws, ctx) => {
        if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
        const file = absOf(ws, args?.path);
        const ext = path.extname(file).toLowerCase();
        if (['.pdf', '.docx', '.xlsx', '.pptx', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ipynb'].includes(ext)) return srv.tools.read_file(args, ws, ctx);
        try {
          const res = await acpHostCall('fs_read', { path: file, ...(args?.offset ? { line: Number(args.offset) } : {}), ...(args?.limit ? { limit: Number(args.limit) } : {}) }, ctx?.signal);
          const content = String(res?.content ?? '');
          srv.observe?.(ctx?.sessionId, file, content);
          const start = Math.max(1, Number(args?.offset) || 1);
          const lines = content.split(/\r?\n/);
          return lines.map((l, i) => `${String(start + i).padStart(5)}  ${l.length > 2000 ? `${l.slice(0, 2000)} …[line cut at 2000 characters]` : l}`).join('\n');
        } catch (e) {
          if (e?.name === 'AbortError') throw e;
          return srv.tools.read_file(args, ws, ctx);
        }
      };
    }
    if (name === 'write_file' && acpCaps.fsWrite) {
      return async (args, ws, ctx) => {
        if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
        const file = absOf(ws, args?.path);
        const content = String(args?.content ?? '');
        const existed = fs.existsSync(file);
        let before = '';
        if (existed) { try { before = fs.readFileSync(file, 'utf8'); } catch {} }
        if (existed) {
          const why = srv.changeProblem?.({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'write', existed, before, after: content });
          if (why) throw new Error(why);
        }
        await srv.beforeChange?.(ctx, file);
        await acpHostCall('fs_write', { path: file, content }, ctx?.signal);
        await srv.afterChange?.(ctx, file);
        srv.observe?.(ctx?.sessionId, file, content);
        if (!existed) srv.markCreated?.(ctx?.sessionId, file);
        return `${existed ? 'Overwrote' : 'Created'} ${file} via IDE (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)`;
      };
    }
    if ((name === 'edit_file' || name === 'multi_edit') && acpCaps.fsRead && acpCaps.fsWrite) {
      return async (args, ws, ctx) => {
        if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
        const file = absOf(ws, args?.path);
        const rd = await acpHostCall('fs_read', { path: file }, ctx?.signal);
        const before = String(rd?.content ?? '');
        let next = before;
        let count = 0;
        let line = 1;
        if (name === 'edit_file') {
          const planned = srv.planEdit(before, args, path.basename(file));
          next = planned.next; count = planned.count; line = planned.line;
        } else {
          const edits = Array.isArray(args?.edits) ? args.edits : [];
          if (!edits.length) throw new Error('edits array is required');
          for (let i = 0; i < edits.length; i++) {
            const planned = srv.planEdit(next, edits[i] || {}, path.basename(file));
            next = planned.next; count += planned.count; line = planned.line;
          }
        }
        const why = srv.changeProblem?.({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'edit', existed: true, before, after: next });
        if (why) throw new Error(why);
        await srv.beforeChange?.(ctx, file);
        await acpHostCall('fs_write', { path: file, content: next }, ctx?.signal);
        await srv.afterChange?.(ctx, file);
        srv.observe?.(ctx?.sessionId, file, next);
        return `Edited ${file} via IDE: ${count} change${count === 1 ? '' : 's'} (around line ${line}).`;
      };
    }
    if (name === 'run_command' && acpCaps.terminal) {
      return async (args, ws, ctx) => {
        if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
        const command = String(args?.command || '').trim();
        if (!command) throw new Error('command is required');
        const cwd = args?.cwd ? absOf(ws, args.cwd) : absOf(ws, '.');
        const timeout = Math.min(Math.max(Number(args?.timeout_seconds || args?.timeout) || 120, 1), 600) * 1000;
        const res = await acpHostCall('terminal_run', { command, cwd, timeout }, ctx?.signal);
        const out = String(res?.output || '').trim() || '(no output)';
        const code = res?.timedOut ? 'timeout' : (res?.exitCode ?? 0);
        return `${out}\n[exit code ${code}]`;
      };
    }
    return null;
  }

  return { acpToolFn };
}
