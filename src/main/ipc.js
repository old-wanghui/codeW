const { getDb } = require('./database');
const crypto = require('crypto');
const fsp = require('fs').promises;
const path = require('path');
const uuidv4 = () => crypto.randomUUID();

function registerIpcHandlers(ipcMain) {
  // === Conversations ===
  ipcMain.handle('conversations:list', () => {
    const db = getDb();
    const maxConvs = getSetting(db, 'maxConversations', '99');
    return db.prepare(
      'SELECT * FROM conversations ORDER BY pinned DESC, updated_at DESC LIMIT ?'
    ).all(parseInt(maxConvs));
  });

  ipcMain.handle('conversations:create', (_, title) => {
    const db = getDb();
    const now = Date.now();
    const id = uuidv4();
    const model = getSetting(db, 'modelName', 'gpt-4o');
    db.prepare(
      'INSERT INTO conversations (id, title, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, title || 'New Conversation', model, now, now);
    return { id, title: title || 'New Conversation', model, created_at: now, updated_at: now, pinned: 0 };
  });

  ipcMain.handle('conversations:update', (_, { id, title, pinned }) => {
    const db = getDb();
    const now = Date.now();
    if (title !== undefined) db.prepare('UPDATE conversations SET title=?, updated_at=? WHERE id=?').run(title, now, id);
    if (pinned !== undefined) db.prepare('UPDATE conversations SET pinned=?, updated_at=? WHERE id=?').run(pinned ? 1 : 0, now, id);
    return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  });

  ipcMain.handle('conversations:delete', (_, id) => {
    getDb().prepare('DELETE FROM conversations WHERE id = ?').run(id);
    return { success: true };
  });

  ipcMain.handle('conversations:get', (_, id) => {
    return getDb().prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  });

  // === Messages ===
  ipcMain.handle('messages:list', (_, conversationId) => {
    return getDb().prepare('SELECT * FROM messages WHERE conversation_id=? ORDER BY created_at ASC').all(conversationId);
  });

  ipcMain.handle('messages:add', (_, { conversationId, role, content }) => {
    const db = getDb();
    const now = Date.now();
    const r = db.prepare('INSERT INTO messages (conversation_id,role,content,created_at) VALUES (?,?,?,?)')
      .run(conversationId, role, content, now);
    db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(now, conversationId);

    // Auto-title: use first user message as conversation title
    if (role === 'user') {
      const conv = db.prepare('SELECT title FROM conversations WHERE id=?').get(conversationId);
      if (conv && conv.title === 'New Conversation') {
        // Count user messages — if this is the first one, set title
        const userMsgCount = db.prepare(
          'SELECT COUNT(*) as n FROM messages WHERE conversation_id=? AND role=\'user\''
        ).get(conversationId);
        if (userMsgCount && userMsgCount.n === 1) {
          const maxLen = 40;
          let autoTitle = content.replace(/\n/g, ' ').trim();
          if (autoTitle.length > maxLen) autoTitle = autoTitle.slice(0, maxLen) + '...';
          if (autoTitle) {
            db.prepare('UPDATE conversations SET title=?, updated_at=? WHERE id=?').run(autoTitle, now, conversationId);
          }
        }
      }
    }

    // Auto-prune excess conversations
    const max = parseInt(getSetting(db, 'maxConversations', '99'));
    const cnt = db.prepare('SELECT COUNT(*) as n FROM conversations').get();
    if (cnt.n > max) {
      db.prepare('DELETE FROM conversations WHERE id IN (SELECT id FROM conversations ORDER BY pinned DESC, updated_at ASC LIMIT ?)').run(cnt.n - max);
    }
    return { id: r.lastInsertRowid, conversationId, role, content, created_at: now };
  });

  ipcMain.handle('messages:clear', (_, conversationId) => {
    getDb().prepare('DELETE FROM messages WHERE conversation_id=?').run(conversationId);
    return { success: true };
  });

  // === Settings ===
  ipcMain.handle('settings:get', (_, key) => getSetting(getDb(), key, null));
  ipcMain.handle('settings:getAll', () => {
    const rows = getDb().prepare('SELECT * FROM settings').all();
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
  });
  ipcMain.handle('settings:set', (_, { key, value }) => {
    getDb().prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=?').run(key, String(value), String(value));
    return { success: true };
  });
  ipcMain.handle('settings:setAll', (_, settings) => {
    const db = getDb();
    const stmt = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=?');
    db.transaction((items) => { for (const [k, v] of Object.entries(items)) stmt.run(k, String(v), String(v)); })(settings);
    return { success: true };
  });

  // === Permissions ===
  ipcMain.handle('permissions:list', () => getDb().prepare('SELECT * FROM permissions ORDER BY category, name').all());
  ipcMain.handle('permissions:update', (_, { id, granted }) => {
    const db = getDb();
    const now = Date.now();
    db.prepare('UPDATE permissions SET granted=?, granted_at=?, updated_at=? WHERE id=?').run(granted ? 1 : 0, granted ? now : null, now, id);
    return db.prepare('SELECT * FROM permissions WHERE id=?').get(id);
  });
  ipcMain.handle('permissions:grantAll', () => {
    const db = getDb();
    const now = Date.now();
    db.prepare('UPDATE permissions SET granted=1, granted_at=?, updated_at=?').run(now, now);
    return db.prepare('SELECT * FROM permissions ORDER BY category, name').all();
  });
  ipcMain.handle('permissions:revokeAll', () => {
    const db = getDb();
    const now = Date.now();
    db.prepare('UPDATE permissions SET granted=0, granted_at=NULL, updated_at=?').run(now);
    return db.prepare('SELECT * FROM permissions ORDER BY category, name').all();
  });

  // === File Operations ===
  ipcMain.handle('file:selectDir', async () => {
    const { dialog } = require('electron');
    const win = require('electron').BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('file:listDir', async (_, dirPath) => {
    try {
      const entries = await fsp.readdir(dirPath, { withFileTypes: true });
      return entries.map(e => ({ name: e.name, isDirectory: e.isDirectory(), path: path.join(dirPath, e.name) }));
    } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('file:read', async (_, filePath) => {
    try {
      const content = await fsp.readFile(filePath, 'utf-8');
      return { content, path: filePath };
    } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('file:write', async (_, { filePath, content }) => {
    try {
      await fsp.writeFile(filePath, content, 'utf-8');
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  });

  // === System Operations ===
  const BRIDGE_URL = 'http://127.0.0.1:9118';

  ipcMain.handle('system:info', async () => {
    try {
      const resp = await fetch(`${BRIDGE_URL}/v1/system/info`);
      return await resp.json();
    } catch (e) { return { error: 'Bridge not running' }; }
  });

  ipcMain.handle('system:exec', async (_, { command, cwd }) => {
    try {
      const params = new URLSearchParams({ command });
      if (cwd) params.append('cwd', cwd);
      const resp = await fetch(`${BRIDGE_URL}/v1/system/exec?${params}`, { method: 'POST' });
      return await resp.json();
    } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('system:pip', async (_, pkg) => {
    try {
      const resp = await fetch(`${BRIDGE_URL}/v1/system/pip?package=${encodeURIComponent(pkg)}`, { method: 'POST' });
      return await resp.json();
    } catch (e) { return { error: e.message }; }
  });

  // === Git Operations ===
  function git(dir, ...args) {
    try {
      const { execSync } = require('child_process');
      return execSync(`git ${args.join(' ')}`, { cwd: dir, encoding: 'utf-8', maxBuffer: 10*1024*1024, timeout: 30000 }).trim();
    } catch (e) { return ''; }
  }

  ipcMain.handle('git:status', (_, dir) => {
    if (!dir) return { error: 'No project path' };
    const out = git(dir, 'status', '--porcelain', '-u');
    if (!out && out !== '') return { error: 'Not a git repo' };
    const files = out.split('\n').filter(Boolean).map(line => {
      const xy = line.slice(0, 2);
      const file = line.slice(3).trim();
      let status = 'unmodified';
      if (xy.includes('M')) status = 'modified';
      else if (xy.includes('A')) status = 'added';
      else if (xy.includes('D')) status = 'deleted';
      else if (xy.includes('R')) status = 'renamed';
      else if (xy.includes('?')) status = 'untracked';
      else if (xy.includes('U')) status = 'conflict';
      const staged = xy[0] !== ' ' && xy[0] !== '?';
      // Get change stats
      let additions = 0, deletions = 0;
      try {
        const statArgs = staged ? ['diff', '--staged', '--numstat', '--', file] : ['diff', '--numstat', '--', file];
        const stat = git(dir, ...statArgs);
        if (stat) { const [a, d] = stat.split('\t'); additions = parseInt(a) || 0; deletions = parseInt(d) || 0; }
      } catch {}
      return { file, status, staged, additions, deletions };
    });
    return { files, branch: git(dir, 'branch', '--show-current') || 'unknown', isRepo: true };
  });

  ipcMain.handle('git:diff', (_, { dir, file, status, staged }) => {
    const fs = require('fs'); const p = require('path'); const fullPath = p.join(dir, file);
    let result = '';

    // Try diff variants, most reliable first
    const cmds = staged
      ? [['diff','--cached','--',file], ['diff','--staged','--',file], ['diff','HEAD','--',file]]
      : [['diff','HEAD','--',file], ['diff','--',file], ['diff',file]];

    for (const args of cmds) {
      try {
        const { execSync } = require('child_process');
        result = execSync(`git ${args.join(' ')}`, { cwd: dir, encoding:'utf-8', maxBuffer:50*1024*1024, timeout:15000, stdio:['pipe','pipe','pipe'] }).trim();
        if (result) break;
      } catch (e) { result = ''; }
    }
    if (result) return { diff: result };

    // Untracked/added: show content
    if ((status==='untracked'||status==='added') && fs.existsSync(fullPath)) {
      try { return { diff: fs.readFileSync(fullPath,'utf-8').split('\n').map(l=>'+'+l).join('\n') }; } catch {}
    }

    // Last resort: try without file path
    try {
      const { execSync } = require('child_process');
      result = execSync('git diff HEAD', { cwd: dir, encoding:'utf-8', maxBuffer:50*1024*1024, timeout:15000 }).trim();
    } catch {}
    return { diff: result || '(无差异)' };
  });

  ipcMain.handle('git:log', (_, { dir, limit }) => {
    const out = git(dir, 'log', `-${limit || 20}`, '--oneline', '--decorate', '--graph');
    return { log: out };
  });

  ipcMain.handle('git:branches', (_, dir) => {
    const out = git(dir, 'branch', '-a');
    const current = git(dir, 'branch', '--show-current');
    return { branches: out, current };
  });

  ipcMain.handle('git:commit', (_, { dir, message }) => {
    if (!message) return { error: 'Commit message required' };
    try {
      const { execSync } = require('child_process');
      execSync('git add -A', { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      const out = execSync(`git commit -m "${message.replace(/"/g,'\\"')}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:push', (_, dir) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync('git push', { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:stage', (_, { dir, file }) => {
    try {
      const { execSync } = require('child_process');
      execSync(`git add -- "${file}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:unstage', (_, { dir, file }) => {
    try {
      const { execSync } = require('child_process');
      execSync(`git reset HEAD -- "${file}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:restore', (_, { dir, file }) => {
    try {
      const { execSync } = require('child_process');
      execSync(`git checkout -- "${file}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:switchBranch', (_, { dir, branch }) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync(`git checkout "${branch}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:createBranch', (_, { dir, branch }) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync(`git checkout -b "${branch}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:pull', (_, dir) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync('git pull', { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:stash', (_, dir) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync('git stash push -m "codeW auto stash"', { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:stashPop', (_, dir) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync('git stash pop', { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:deleteBranch', (_, { dir, branch }) => {
    try {
      const { execSync } = require('child_process');
      const out = execSync(`git branch -d "${branch}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true, output: out };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:revertFile', (_, { dir, file }) => {
    try {
      const { execSync } = require('child_process');
      execSync(`git checkout HEAD -- "${file}"`, { cwd: dir, encoding:'utf-8', stdio:'pipe' });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.stderr || e.message }; }
  });

  ipcMain.handle('git:fileHistory', (_, { dir, file, limit }) => {
    const out = git(dir, 'log', `-${limit || 10}`, '--oneline', '--', file);
    return { log: out };
  });

  // === Rules ===
  const rulesDir = path.join(require('electron').app.getPath('userData'), 'codew');

  ipcMain.handle('rules:getEditor', () => {
    try { return fsp.readFileSync(path.join(rulesDir, 'editor-rules.md'), 'utf-8'); } catch { return ''; }
  });

  ipcMain.handle('rules:setEditor', (_, content) => {
    if (!require('fs').existsSync(rulesDir)) require('fs').mkdirSync(rulesDir, { recursive: true });
    fsp.writeFileSync(path.join(rulesDir, 'editor-rules.md'), content, 'utf-8');
    return { ok: true };
  });

  ipcMain.handle('rules:getProject', (_, projectPath) => {
    if (!projectPath) return '';
    try { return fsp.readFileSync(path.join(projectPath, '.codewrules.md'), 'utf-8'); } catch { return ''; }
  });

  ipcMain.handle('rules:setProject', (_, { projectPath, content }) => {
    fsp.writeFileSync(path.join(projectPath, '.codewrules.md'), content, 'utf-8');
    return { ok: true };
  });
  ipcMain.handle('export:conversation', (_, id) => {
    const db = getDb();
    const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(id);
    if (!conv) return { error: 'Not found' };
    return { conversation: conv, messages: db.prepare('SELECT * FROM messages WHERE conversation_id=? ORDER BY created_at ASC').all(id) };
  });
}

function getSetting(db, key, fallback) {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return r ? r.value : fallback;
}

module.exports = { registerIpcHandlers };
