const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hermesAPI', {
  // Bridge lifecycle
  getBridgeUrl: () => ipcRenderer.invoke('bridge:getUrl'),
  bridgeStatus: () => ipcRenderer.invoke('bridge:status'),
  bridgeError: () => ipcRenderer.invoke('bridge:error'),
  startBridge: () => ipcRenderer.invoke('bridge:start'),
  stopBridge: () => ipcRenderer.invoke('bridge:stop'),

  // Conversations
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  createConversation: (title) => ipcRenderer.invoke('conversations:create', title),
  updateConversation: (data) => ipcRenderer.invoke('conversations:update', data),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),
  getConversation: (id) => ipcRenderer.invoke('conversations:get', id),

  // Messages
  listMessages: (conversationId) => ipcRenderer.invoke('messages:list', conversationId),
  addMessage: (data) => ipcRenderer.invoke('messages:add', data),
  clearMessages: (conversationId) => ipcRenderer.invoke('messages:clear', conversationId),

  // Settings
  getSetting: (key) => ipcRenderer.invoke('settings:get', key),
  getAllSettings: () => ipcRenderer.invoke('settings:getAll'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', { key, value }),
  setAllSettings: (settings) => ipcRenderer.invoke('settings:setAll', settings),

  // Permissions
  listPermissions: () => ipcRenderer.invoke('permissions:list'),
  updatePermission: (id, granted) => ipcRenderer.invoke('permissions:update', { id, granted }),
  grantAllPermissions: () => ipcRenderer.invoke('permissions:grantAll'),
  revokeAllPermissions: () => ipcRenderer.invoke('permissions:revokeAll'),

  // File operations
  selectDir: () => ipcRenderer.invoke('file:selectDir'),
  listDir: (dirPath) => ipcRenderer.invoke('file:listDir', dirPath),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke('file:write', { filePath, content }),

  // Export
  exportConversation: (id) => ipcRenderer.invoke('export:conversation', id),

  // System operations
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  systemExec: (command, cwd) => ipcRenderer.invoke('system:exec', { command, cwd }),
  systemPip: (pkg) => ipcRenderer.invoke('system:pip', pkg),

  // Git operations
  gitStatus: (dir) => ipcRenderer.invoke('git:status', dir),
  gitDiff: (dir, file, status, staged) => ipcRenderer.invoke('git:diff', { dir, file, status, staged }),
  gitLog: (dir, limit) => ipcRenderer.invoke('git:log', { dir, limit }),
  gitBranches: (dir) => ipcRenderer.invoke('git:branches', dir),
  gitCommit: (dir, message) => ipcRenderer.invoke('git:commit', { dir, message }),
  gitPush: (dir) => ipcRenderer.invoke('git:push', dir),
  gitStage: (dir, file) => ipcRenderer.invoke('git:stage', { dir, file }),
  gitUnstage: (dir, file) => ipcRenderer.invoke('git:unstage', { dir, file }),
  gitRestore: (dir, file) => ipcRenderer.invoke('git:restore', { dir, file }),
  gitSwitchBranch: (dir, branch) => ipcRenderer.invoke('git:switchBranch', { dir, branch }),
  gitCreateBranch: (dir, branch) => ipcRenderer.invoke('git:createBranch', { dir, branch }),
  gitPull: (dir) => ipcRenderer.invoke('git:pull', dir),
  gitStash: (dir) => ipcRenderer.invoke('git:stash', dir),
  gitStashPop: (dir) => ipcRenderer.invoke('git:stashPop', dir),
  gitRevertFile: (dir, file) => ipcRenderer.invoke('git:revertFile', { dir, file }),
  gitDeleteBranch: (dir, branch) => ipcRenderer.invoke('git:deleteBranch', { dir, branch }),
  gitFileHistory: (dir, file, limit) => ipcRenderer.invoke('git:fileHistory', { dir, file, limit }),

  // Rules
  getEditorRules: () => ipcRenderer.invoke('rules:getEditor'),
  setEditorRules: (content) => ipcRenderer.invoke('rules:setEditor', content),
  getProjectRules: (projectPath) => ipcRenderer.invoke('rules:getProject', projectPath),
  setProjectRules: (projectPath, content) => ipcRenderer.invoke('rules:setProject', { projectPath, content }),

  // Window controls
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onMaximizeChange: (cb) => { const h = (_, v) => cb(v); ipcRenderer.on('window:maximizeChange', h); return () => ipcRenderer.removeListener('window:maximizeChange', h); },
});
