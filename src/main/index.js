const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const { initDatabase, getDb } = require('./database');
const { registerIpcHandlers } = require('./ipc');

let mainWindow = null;
let bridgeProcess = null;
let bridgeLastError = '';
let bridgeStartAttempts = 0;

const BRIDGE_PORT = 9118;
const BRIDGE_URL = `http://127.0.0.1:${BRIDGE_PORT}`;

function getPythonPath() {
  return app.isPackaged ? path.join(process.resourcesPath, 'python') : path.join(__dirname, '../../python');
}
function getPythonExe() { return path.join(getPythonPath(), 'python.exe'); }

function startBridge() {
  if (bridgeProcess) { console.log('Bridge already running'); return; }

  const pythonExe = getPythonExe();
  const bridgeScript = path.join(getPythonPath(), 'bridge.py');
  const fs = require('fs');

  // Check if python.exe exists
  if (!fs.existsSync(pythonExe)) {
    bridgeLastError = `Python executable not found: ${pythonExe}`;
    console.error(`[bridge] ${bridgeLastError}`);
    return;
  }
  if (!fs.existsSync(bridgeScript)) {
    bridgeLastError = `Bridge script not found: ${bridgeScript}`;
    console.error(`[bridge] ${bridgeLastError}`);
    return;
  }

  bridgeStartAttempts++;
  bridgeLastError = '';
  console.log(`Starting Hermes Bridge (attempt ${bridgeStartAttempts}): ${pythonExe} ${bridgeScript}`);

  const sitePackages = path.join(getPythonPath(), 'Lib', 'site-packages');
  const hermesHome = path.join(app.getPath('userData'), 'hermes_data');
  // Ensure hermes_data directory exists
  if (!fs.existsSync(hermesHome)) fs.mkdirSync(hermesHome, { recursive: true });

  bridgeProcess = spawn(pythonExe, [bridgeScript, '--port', String(BRIDGE_PORT)], {
    cwd: getPythonPath(),
    env: {
      ...process.env,
      PYTHONPATH: sitePackages,
      HERMES_HOME: hermesHome,
      PYTHONUNBUFFERED: '1',
      // Pass through essential Windows env vars
      SYSTEMROOT: process.env.SYSTEMROOT,
      WINDIR: process.env.WINDIR,
      COMSPEC: process.env.COMSPEC,
      PATH: process.env.PATH,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let startupOutput = '';

  bridgeProcess.stdout.on('data', d => {
    const s = d.toString().trim();
    if (s) { console.log(`[bridge] ${s}`); startupOutput += s + '\n'; }
  });
  bridgeProcess.stderr.on('data', d => {
    const s = d.toString().trim();
    if (s) {
      console.error(`[bridge:err] ${s}`);
      bridgeLastError = s;
      startupOutput += '[STDERR] ' + s + '\n';
    }
  });
  bridgeProcess.on('error', err => {
    bridgeLastError = `Spawn failed: ${err.message}`;
    console.error(`[bridge] ${bridgeLastError}`);
    bridgeProcess = null;
  });
  bridgeProcess.on('exit', (code, signal) => {
    const reason = signal ? `killed by ${signal}` : `exit code ${code}`;
    console.log(`[bridge] Exited: ${reason}`);
    if (code !== 0 && !signal) {
      bridgeLastError = `Bridge exited with code ${code}. Output: ${startupOutput.slice(-500)}`;
    }
    bridgeProcess = null;
  });
}

function stopBridge() { if (bridgeProcess) { bridgeProcess.kill(); bridgeProcess = null; bridgeLastError = ''; } }

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: Math.min(1400, width), height: Math.min(900, height), minWidth: 900, minHeight: 600,
    title: 'codeW', icon: path.join(__dirname, '../../assets/icon_256.png'),
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
    show: false, backgroundColor: '#0f0f13', titleBarStyle: 'hiddenInset', frame: process.platform === 'darwin',
  });
  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  await initDatabase();
  registerIpcHandlers(ipcMain);

  // Bridge lifecycle
  ipcMain.handle('bridge:getUrl', () => BRIDGE_URL);
  ipcMain.handle('bridge:status', () => !!bridgeProcess);
  ipcMain.handle('bridge:error', () => bridgeLastError);
  ipcMain.handle('bridge:start', () => { startBridge(); return true; });
  ipcMain.handle('bridge:stop', () => { stopBridge(); return true; });

  // Auto-start bridge on launch: always try (even without apiKey)
  // The bridge provides /health and /v1/models endpoints regardless of API key
  console.log('[main] Auto-starting bridge on launch...');
  startBridge();

  createWindow();

  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => { mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize(); });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized());
  mainWindow.on('maximize', () => mainWindow?.webContents?.send('window:maximizeChange', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents?.send('window:maximizeChange', false));

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => stopBridge());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') { const db = getDb(); if (db) db.close(); app.quit(); } });
