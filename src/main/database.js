const Database = require('better-sqlite3');
const path = require('path');
const { app } = require('electron');
const fs = require('fs');

let db = null;

function getDataDir() {
  const userDataPath = app.getPath('userData');
  return userDataPath;
}

function getDbPath() {
  return path.join(getDataDir(), 'hermes-desktop.db');
}

async function initDatabase() {
  const dbPath = getDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'New Conversation',
      model TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      granted INTEGER NOT NULL DEFAULT 1,
      granted_at INTEGER,
      updated_at INTEGER NOT NULL
    );

    -- Default settings
    INSERT OR IGNORE INTO settings (key, value) VALUES
      ('maxConversations', '99'),
      ('modelProvider', 'openai'),
      ('modelName', 'gpt-4o'),
      ('apiKey', ''),
      ('baseUrl', 'https://api.openai.com/v1'),
      ('temperature', '0.7'),
      ('maxTokens', '4096'),
      ('systemPrompt', 'You are Hermes, an AI assistant. Be helpful, concise, and accurate.'),
      ('theme', 'dark'),
      ('language', 'zh');

    -- Default permissions (all granted by default)
    INSERT OR IGNORE INTO permissions (id, name, description, category, granted, updated_at) VALUES
      ('filesystem', '文件系统访问', '读取和写入计算机上的文件', 'system', 1, strftime('%s','now')*1000),
      ('clipboard', '剪贴板访问', '读取和写入剪贴板内容', 'system', 1, strftime('%s','now')*1000),
      ('camera', '摄像头访问', '使用计算机摄像头', 'hardware', 1, strftime('%s','now')*1000),
      ('microphone', '麦克风访问', '使用计算机麦克风', 'hardware', 1, strftime('%s','now')*1000),
      ('screen', '屏幕捕获', '捕获屏幕内容', 'system', 1, strftime('%s','now')*1000),
      ('network', '网络访问', '向外部服务发送网络请求', 'network', 1, strftime('%s','now')*1000),
      ('notifications', '桌面通知', '发送桌面通知', 'system', 1, strftime('%s','now')*1000),
      ('process', '进程管理', '查看和管理运行中的进程', 'system', 1, strftime('%s','now')*1000),
      ('screenshot', '截图', '对桌面进行截图', 'system', 1, strftime('%s','now')*1000),
      ('terminal', '终端访问', '在终端中执行命令', 'system', 1, strftime('%s','now')*1000),
      ('browser', '浏览器控制', '控制浏览器进行网页自动化', 'system', 1, strftime('%s','now')*1000),
      ('input', '输入模拟', '模拟键盘和鼠标输入', 'system', 1, strftime('%s','now')*1000);

    -- Migrate existing installs: grant any previously-denied permissions
    UPDATE permissions SET granted=1, granted_at=strftime('%s','now')*1000 WHERE granted=0;
  `);

  return db;
}

function getDb() {
  return db;
}

module.exports = { initDatabase, getDb, getDataDir };
