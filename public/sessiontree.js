// Tree-structured sessions (Step 9): message `id` + `parentId` + `activeLeaf`.
// Pure ESM module (zero Node built-ins) importable by the browser page (public/app.js),
// server.js, and cli.js.
//
// Backward compatibility:
//   - Legacy linear sessions (no parentId / no activeLeaf) load as a single root->leaf path.
//   - Legacy keepBranch() sessions (s.rootBranch / msg.branch.tails) migrate into parentId nodes.
//   - Export/import JSON round-trips cleanly because all nodes live inside `session.messages`
//     with `id` + `parentId`, plus `session.activeLeaf`.

export const BRANCH_SUMMARY_PROMPT = `Summarize this abandoned conversation branch so its key findings can carry over into another branch of the same chat.
Be brief and concrete (3-6 short bullets):
- Goal or approach tried on this branch
- Concrete findings, facts, file paths, or command results learned
- Dead ends, bugs hit, or why this branch was left
Use ONLY what appears in the transcript below. Never invent details.`;

let idSeq = 0;
function defaultIdGen() {
  idSeq = (idSeq + 1) % 1_000_000;
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return `m_${globalThis.crypto.randomUUID().slice(0, 12)}`;
    }
  } catch { /* fallback below */ }
  return `m_${Date.now().toString(36)}_${idSeq.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function nextUniqueId(seen, idGen) {
  let id = '';
  for (let i = 0; i < 10; i++) {
    id = String(idGen());
    if (id && !seen.has(id)) { seen.add(id); return id; }
  }
  const fallback = `m_${Date.now().toString(36)}_${seen.size}_${Math.random().toString(36).slice(2, 8)}`;
  seen.add(fallback);
  return fallback;
}

function snippet(text, max = 72) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// Migrates legacy keepBranch() tails (owner.branch / s.rootBranch) into parentId tree nodes.
function flattenLegacyBranches(session, seen, idGen) {
  const extra = [];
  const collectTail = (tail, parentId) => {
    let prev = parentId;
    for (const m of tail || []) {
      if (!m || typeof m !== 'object') continue;
      if (!m.id || seen.has(m.id)) m.id = nextUniqueId(seen, idGen);
      else seen.add(m.id);
      m.parentId = prev;
      const legacy = m.branch;
      delete m.branch;
      extra.push(m);
      if (legacy && Array.isArray(legacy.tails)) {
        for (const sub of legacy.tails) if (Array.isArray(sub) && sub.length) collectTail(sub, m.id);
      }
      prev = m.id;
    }
  };

  const rootLegacy = session.rootBranch;
  if (rootLegacy && Array.isArray(rootLegacy.tails)) {
    for (const sub of rootLegacy.tails) if (Array.isArray(sub) && sub.length) collectTail(sub, null);
    delete session.rootBranch;
  }

  for (const m of session.messages) {
    if (!m || typeof m !== 'object') continue;
    const legacy = m.branch;
    if (legacy && Array.isArray(legacy.tails)) {
      delete m.branch;
      for (const sub of legacy.tails) if (Array.isArray(sub) && sub.length) collectTail(sub, m.id);
    }
  }

  if (extra.length) session.messages.push(...extra);
}

// Ensures every message in `session.messages` has unique `id` and valid `parentId`,
// and `session.activeLeaf` points to a valid message id (or null if empty).
// Idempotent and backward-compatible with old linear sessions and legacy branch tails.
export function ensureIds(session, { idGen = defaultIdGen } = {}) {
  if (!session || typeof session !== 'object') return session;
  if (!Array.isArray(session.messages)) session.messages = [];

  const seen = new Set();
  const hadAnyParent = session.messages.some((m) => m && typeof m === 'object' && m.parentId !== undefined);

  // 1. Assign missing/duplicate ids.
  for (const m of session.messages) {
    if (!m || typeof m !== 'object') continue;
    if (!m.id || typeof m.id !== 'string' || seen.has(m.id)) {
      m.id = nextUniqueId(seen, idGen);
    } else {
      seen.add(m.id);
    }
  }

  // 2. Chain parentIds for messages that lack them.
  let prevId = null;
  if (hadAnyParent && typeof session.activeLeaf === 'string' && seen.has(session.activeLeaf)) {
    prevId = session.activeLeaf;
  }
  for (let i = 0; i < session.messages.length; i++) {
    const m = session.messages[i];
    if (!m || typeof m !== 'object') continue;
    if (m.parentId === undefined) {
      m.parentId = !hadAnyParent
        ? (i === 0 ? null : session.messages[i - 1]?.id ?? null)
        : prevId;
      prevId = m.id;
    } else if (m.parentId !== null && (!seen.has(m.parentId) || m.parentId === m.id)) {
      // Repair broken or self-referential parent pointer cleanly.
      m.parentId = null;
      prevId = m.id;
    } else {
      prevId = m.id;
    }
  }

  // 3. Remember active tip before appending migrated legacy branches.
  let preLastId = null;
  for (let i = session.messages.length - 1; i >= 0; i--) {
    const m = session.messages[i];
    if (m && typeof m === 'object' && m.id) { preLastId = m.id; break; }
  }
  if (session.activeLeaf !== null && (!session.activeLeaf || !seen.has(session.activeLeaf))) {
    session.activeLeaf = preLastId;
  } else if (session.activeLeaf === undefined) {
    session.activeLeaf = preLastId;
  }

  // 4. Migrate any legacy keepBranch() tails if present.
  const hasLegacy = Boolean(session.rootBranch) || session.messages.some((m) => m && m.branch);
  if (hasLegacy) {
    flattenLegacyBranches(session, seen, idGen);
  }

  if (!session.messages.length) session.activeLeaf = null;
  return session;
}

function indexMessages(messages = []) {
  const byId = new Map();
  const children = new Map(); // parentId (string | null) -> [msg, ...]
  for (const m of messages) {
    if (!m || typeof m !== 'object' || !m.id) continue;
    byId.set(m.id, m);
    const pk = m.parentId ?? null;
    if (!children.has(pk)) children.set(pk, []);
    children.get(pk).push(m);
  }
  return { byId, children };
}

// Returns the ordered root -> leaf message path for `leafId` (defaulting to `session.activeLeaf`).
// Works on both tree-structured sessions and raw legacy linear sessions without mutating.
export function pathTo(session, leafId = undefined) {
  const msgs = Array.isArray(session) ? session : (Array.isArray(session?.messages) ? session.messages : []);
  if (!msgs.length) return [];

  const targetLeaf = leafId !== undefined ? leafId : session?.activeLeaf;
  if (targetLeaf === null) return [];

  const hasTree = msgs.some((m) => m && typeof m === 'object' && m.parentId !== undefined);
  if (!hasTree) {
    // Raw legacy linear session: single root->leaf path.
    if (targetLeaf) {
      const idx = msgs.findIndex((m) => m?.id === targetLeaf);
      return idx >= 0 ? msgs.slice(0, idx + 1) : [];
    }
    return msgs.slice();
  }

  const byId = new Map();
  for (const m of msgs) if (m?.id) byId.set(m.id, m);

  const startId = targetLeaf || msgs[msgs.length - 1]?.id;
  if (!startId || !byId.has(startId)) return [];

  const out = [];
  const visited = new Set();
  let cur = byId.get(startId);
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    out.push(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : null;
  }
  out.reverse();
  return out;
}

// Appends a new message onto the active branch, updating `session.activeLeaf`.
export function appendMessage(session, message, { idGen = defaultIdGen } = {}) {
  ensureIds(session, { idGen });
  const seen = new Set(session.messages.filter((m) => m && typeof m === 'object' && m.id).map((m) => m.id));
  const msg = { ...message };
  if (!msg.id || seen.has(msg.id)) msg.id = nextUniqueId(seen, idGen);
  if (msg.parentId === undefined) msg.parentId = session.activeLeaf ?? null;
  if (msg.ts === undefined) msg.ts = Date.now();
  session.messages.push(msg);
  session.activeLeaf = msg.id;
  return msg;
}

// Creates a sibling branch at `messageId` (edit/retry creates a sibling instead of erasing history).
//   - If `newMessage` is given: inserts `newMessage` with `parentId = target.parentId` (sibling of `messageId`)
//     or `parentId = target.id` when `{ asChild: true }`, and advances `session.activeLeaf` to `newMessage.id`.
//   - If `newMessage` is null/undefined: rewinds `session.activeLeaf` to `parentId` without deleting `messageId`
//     or its descendants, ready for the next `appendMessage()` to start the sibling branch.
export function branchFrom(session, messageId, newMessage = null, { asChild = false, idGen = defaultIdGen } = {}) {
  ensureIds(session, { idGen });
  const { byId } = indexMessages(session.messages);

  let parentId = null;
  if (messageId != null) {
    const target = byId.get(messageId);
    if (!target) throw new Error(`Message not found: ${messageId}`);
    parentId = asChild ? target.id : (target.parentId ?? null);
  }

  if (newMessage == null) {
    session.activeLeaf = parentId;
    return {
      session,
      message: null,
      parentId,
      activeLeaf: session.activeLeaf,
      path: pathTo(session, session.activeLeaf),
    };
  }

  const seen = new Set(session.messages.filter((m) => m && typeof m === 'object' && m.id).map((m) => m.id));
  const msg = {
    ...newMessage,
    id: (!newMessage.id || seen.has(newMessage.id)) ? nextUniqueId(seen, idGen) : newMessage.id,
    parentId,
    ts: newMessage.ts ?? Date.now(),
  };
  session.messages.push(msg);
  session.activeLeaf = msg.id;
  return {
    session,
    message: msg,
    parentId,
    activeLeaf: session.activeLeaf,
    path: pathTo(session, session.activeLeaf),
  };
}

// Finds the most recently updated leaf under `nodeId` (or `nodeId` itself if it has no children).
export function latestLeafUnder(session, nodeId) {
  if (!session || !Array.isArray(session.messages) || !nodeId) return null;
  const work = session.messages.some((m) => m?.parentId !== undefined)
    ? session
    : ensureIds({ ...session, messages: session.messages.map((m) => ({ ...m })) });
  const { byId, children } = indexMessages(work.messages);
  if (!byId.has(nodeId)) return null;

  let best = byId.get(nodeId);
  let bestOrder = work.messages.indexOf(best);
  const stack = [best];
  const visited = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    const kids = children.get(cur.id) || [];
    if (!kids.length) {
      const ord = work.messages.indexOf(cur);
      const curTs = Number(cur.ts || 0);
      const bestTs = Number(best.ts || 0);
      if ((children.get(best.id)?.length || 0) > 0 || curTs > bestTs || (curTs === bestTs && ord > bestOrder)) {
        best = cur;
        bestOrder = ord;
      }
    } else {
      for (const k of kids) stack.push(k);
    }
  }
  return best.id;
}

// Lists sibling nodes sharing the same parentId as `messageId` (useful for `< 1/2 >` nav controls).
export function siblingsOf(session, messageId) {
  const work = session?.messages?.some((m) => m?.parentId !== undefined)
    ? session
    : ensureIds({ ...session, messages: (session?.messages || []).map((m) => ({ ...m })) });
  const { byId, children } = indexMessages(work.messages || []);
  const node = byId.get(messageId);
  if (!node) return { parentId: null, siblings: [], index: -1, count: 0 };
  const pk = node.parentId ?? null;
  const sibs = (children.get(pk) || []).map((m) => m.id);
  return {
    parentId: pk,
    siblings: sibs,
    index: sibs.indexOf(node.id),
    count: sibs.length,
  };
}

// Lists all branches (leaves, plus activeLeaf if rewound to an interior node) with stable 1-based numbering.
export function listBranches(session) {
  if (!session || !Array.isArray(session.messages) || !session.messages.length) return [];
  const work = session.messages.some((m) => m?.parentId !== undefined)
    ? session
    : ensureIds({ ...session, messages: session.messages.map((m) => ({ ...m })) });

  const { byId, children } = indexMessages(work.messages);
  const leaves = [];
  for (const m of work.messages) {
    if (!m?.id) continue;
    const kids = children.get(m.id) || [];
    if (kids.length === 0) leaves.push(m);
  }

  // Include activeLeaf explicitly if rewound to an interior node (or null is ignored since no messages).
  const activeLeaf = work.activeLeaf && byId.has(work.activeLeaf)
    ? work.activeLeaf
    : (leaves[leaves.length - 1]?.id || null);
  if (activeLeaf && !leaves.some((l) => l.id === activeLeaf)) {
    const activeNode = byId.get(activeLeaf);
    if (activeNode) leaves.push(activeNode);
  }

  return leaves.map((leaf, idx) => {
    const p = pathTo(work, leaf.id);
    // Find nearest ancestor (including root null) where this branch diverged from another sibling.
    let branchPointId = null;
    let divergedMsg = null;
    for (let i = p.length - 1; i >= 0; i--) {
      const pk = p[i].parentId ?? null;
      const sibs = children.get(pk) || [];
      if (sibs.length > 1) {
        branchPointId = pk;
        divergedMsg = p[i];
        break;
      }
    }
    const visible = p.filter((m) => !m.hidden && m.role !== 'event');
    const users = visible.filter((m) => m.role === 'user');
    const assistants = visible.filter((m) => m.role === 'assistant' && m.content);
    const lastUser = users.at(-1);
    const lastAssistant = assistants.at(-1);
    const firstUser = users[0];
    const divergedText = divergedMsg ? snippet(divergedMsg.content || `[${divergedMsg.role}]`) : snippet(firstUser?.content || '');
    const label = divergedText || snippet(lastUser?.content || lastAssistant?.content || leaf.content || `(branch ${idx + 1})`);
    const updated = p.reduce((mx, m) => Math.max(mx, Number(m.ts || 0)), 0);

    return {
      index: idx + 1,
      leafId: leaf.id,
      active: leaf.id === activeLeaf,
      depth: p.length,
      turns: users.length,
      branchPointId,
      divergedMessageId: divergedMsg?.id || null,
      divergedSnippet: divergedText,
      lastUser: snippet(lastUser?.content || ''),
      lastAssistant: snippet(lastAssistant?.content || ''),
      label,
      updated,
    };
  });
}

// Switches `session.activeLeaf` to `leaf` (either a message id string or a 1-based branch number).
export function switchTo(session, leaf, { toLatestLeaf = false } = {}) {
  ensureIds(session);
  const previousLeaf = session.activeLeaf ?? null;

  if (leaf === null) {
    session.activeLeaf = null;
    return { ok: true, activeLeaf: null, previousLeaf, path: [] };
  }

  const { byId } = indexMessages(session.messages);
  let targetId = '';
  if (typeof leaf === 'number' && Number.isInteger(leaf)) {
    const branches = listBranches(session);
    const picked = branches[leaf - 1];
    if (!picked) return { ok: false, error: `No branch #${leaf} (available: 1..${branches.length}).`, activeLeaf: previousLeaf, path: pathTo(session) };
    targetId = picked.leafId;
  } else {
    const raw = String(leaf ?? '').trim();
    if (byId.has(raw)) {
      targetId = raw;
    } else if (/^\d+$/.test(raw)) {
      const n = Number(raw);
      const branches = listBranches(session);
      const picked = branches[n - 1];
      if (!picked) return { ok: false, error: `No branch #${n} (available: 1..${branches.length}).`, activeLeaf: previousLeaf, path: pathTo(session) };
      targetId = picked.leafId;
    } else {
      return { ok: false, error: `Branch leaf not found: ${raw}`, activeLeaf: previousLeaf, path: pathTo(session) };
    }
  }

  if (toLatestLeaf) {
    targetId = latestLeafUnder(session, targetId) || targetId;
  }
  session.activeLeaf = targetId;
  return {
    ok: true,
    activeLeaf: targetId,
    previousLeaf,
    path: pathTo(session, targetId),
  };
}

// Builds the model input for summarizing an abandoned branch (`fromLeafId`) relative to `targetLeafId`
// (defaulting to `session.activeLeaf`). Only includes messages after their lowest common ancestor.
// Pass `result.messages` directly into the existing model call helper (`complete()` in app / `callCliModel()` in CLI).
export function summarizeBranch(session, fromLeafId, {
  targetLeafId = session?.activeLeaf,
  maxChars = 12000,
} = {}) {
  const fromPath = pathTo(session, fromLeafId);
  const targetPath = targetLeafId ? pathTo(session, targetLeafId) : [];
  const targetIds = new Set(targetPath.filter((m) => m?.id).map((m) => m.id));

  let lcaId = null;
  let splitAt = 0;
  for (let i = 0; i < fromPath.length; i++) {
    if (fromPath[i]?.id && targetIds.has(fromPath[i].id)) {
      lcaId = fromPath[i].id;
      splitAt = i + 1;
    } else {
      break;
    }
  }

  const diverged = fromPath
    .slice(splitAt)
    .filter((m) => m && !m.hidden && m.role !== 'event');

  const lines = [];
  let len = 0;
  for (const m of diverged) {
    const roleLabel = m.role === 'user'
      ? 'User'
      : m.role === 'assistant'
        ? 'Assistant'
        : `Tool(${m.toolName || 'tool'})`;
    const body = m.role === 'tool'
      ? String(m.content || '').slice(0, 600)
      : String(m.content || '').slice(0, 2000);
    const calls = Array.isArray(m.toolCalls) && m.toolCalls.length
      ? ` [called: ${m.toolCalls.map((t) => t.name).join(', ')}]`
      : '';
    const entry = `${roleLabel}${calls}: ${body}`.trim();
    if (len + entry.length > maxChars) {
      const rem = Math.max(0, maxChars - len);
      if (rem > 40) lines.push(`${entry.slice(0, rem)}…`);
      break;
    }
    lines.push(entry);
    len += entry.length + 2;
  }

  const transcript = lines.join('\n\n');
  const messages = [
    { role: 'system', content: BRANCH_SUMMARY_PROMPT },
    {
      role: 'user',
      content: transcript
        ? `Abandoned branch transcript (${diverged.length} message${diverged.length === 1 ? '' : 's'} after split):\n\n${transcript}`
        : 'No messages diverged on this branch.',
    },
  ];

  return {
    ok: diverged.length > 0,
    fromLeafId: fromLeafId || null,
    targetLeafId: targetLeafId || null,
    lcaId,
    divergedCount: diverged.length,
    transcript,
    messages,
  };
}

export function formatBranchSummaryNote(summaryText, { branchLabel = '' } = {}) {
  const clean = String(summaryText || '').trim();
  if (!clean) return '';
  const head = branchLabel ? `Summary carried over from branch "${branchLabel}":` : 'Summary carried over from another branch of this chat:';
  return `[${head}\n${clean}\n]`;
}

// Builds a tree representation ready for a `/tree` modal or renderer.
export function getTreeStructure(session) {
  if (!session || !Array.isArray(session.messages) || !session.messages.length) {
    return { roots: [], nodes: [], activePathIds: [], activeLeaf: null, branches: [] };
  }
  const work = session.messages.some((m) => m?.parentId !== undefined)
    ? session
    : ensureIds({ ...session, messages: session.messages.map((m) => ({ ...m })) });
  const { children } = indexMessages(work.messages);
  const activePath = pathTo(work, work.activeLeaf);
  const activePathIds = activePath.map((m) => m.id);
  const activeSet = new Set(activePathIds);
  const branches = listBranches(work);
  const branchByLeaf = new Map(branches.map((b) => [b.leafId, b]));

  const nodes = work.messages.map((m) => {
    const kids = (children.get(m.id) || []).map((k) => k.id);
    const branch = branchByLeaf.get(m.id) || null;
    return {
      id: m.id,
      parentId: m.parentId ?? null,
      role: m.role,
      snippet: snippet(m.content || (m.toolCalls?.length ? `[${m.toolCalls.map((t) => t.name).join(', ')}]` : ''), 80),
      ts: m.ts || 0,
      children: kids,
      onActivePath: activeSet.has(m.id),
      isActiveLeaf: m.id === work.activeLeaf,
      branchIndex: branch ? branch.index : null,
    };
  });

  const roots = (children.get(null) || []).map((m) => m.id);
  return {
    roots,
    nodes,
    activePathIds,
    activeLeaf: work.activeLeaf ?? null,
    branches,
  };
}

// Formats a compact CLI `/tree` branch picker with 1-based numbers.
export function formatTreePicker(session) {
  const branches = listBranches(session);
  if (!branches.length) return 'No messages in this session yet.';
  const lines = [`Session branches (${branches.length}):`];
  for (const b of branches) {
    const mark = b.active ? '*' : ' ';
    const info = `${b.turns} turn${b.turns === 1 ? '' : 's'}, ${b.depth} msg${b.depth === 1 ? '' : 's'}`;
    lines.push(`${mark} ${b.index}. [${info}] ${b.label}${b.active ? ' (active)' : ''}`);
    if (b.lastUser && b.lastUser !== b.label) {
      lines.push(`     last user: ${b.lastUser}`);
    }
  }
  lines.push('Switch with `/tree <n>`, or summarize another branch into this one with `/tree summarize <n>`.');
  return lines.join('\n');
}

// ---- The page's view of a tree session (public/app.js): it works on the active path only, in s.messages, and keeps
// the other branches in s.treeRest until the chat is saved again.
// fromTree: a loaded session -> s.messages = the active path, s.treeRest = the rest (a plain chat is left alone).
// The time a chat had when it was last read from its file or written there, for who saves it whole (base, public/chatkeeping.js).
export const syncedAt = new WeakMap();
export function fromTree(session) {
  const s = session; if (s && typeof s === 'object') syncedAt.set(s, Number(s.updated) || 0);
  if (!s || !Array.isArray(s.messages) || !s.messages.some((m) => m && m.parentId !== undefined)) return s;
  const path = pathTo(s);
  if (!path.length) return s;
  const onPath = new Set(path.map((m) => m.id));
  const rest = s.messages.filter((m) => !onPath.has(m?.id));
  s.messages = path;
  if (rest.length) s.treeRest = rest; else delete s.treeRest;
  return s;
}
// toTree: what goes in the file. A new message on the path gets the one before it as its parent; the other
// branches follow, and activeLeaf is the path's end. A plain chat (no tree yet) comes back as it was.
// messages: copies of s.messages (their parentId may be set here).
export function toTree(session, messages) {
  if (!session?.treeRest?.length && !messages.some((m) => m.parentId !== undefined)) return { messages };
  for (let i = 0; i < messages.length; i++) if (messages[i].parentId === undefined) messages[i].parentId = i ? messages[i - 1].id : null;
  return { messages: [...messages, ...(session.treeRest || [])], activeLeaf: messages.at(-1)?.id ?? null };
}
// treeOf: the whole tree as a copy (the page's own kept versions, keepBranch tails, included as nodes).
export function treeOf(session) {
  const path = (session?.messages || []).map(({ streaming, checking, ...m }) => m);
  const t = JSON.parse(JSON.stringify({ ...toTree(session, path), ...(session?.rootBranch ? { rootBranch: session.rootBranch } : {}) }));
  return ensureIds(t);
}
