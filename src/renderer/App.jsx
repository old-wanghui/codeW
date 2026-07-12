import React, { useState, useEffect, useCallback, useRef, createContext } from 'react';
import Sidebar from './components/Sidebar';
import ChatView from './components/ChatView';
import SettingsPanel from './components/SettingsPanel';
import Toast from './components/Toast';
import FileTree from './components/FileTree';
import CodeTabs from './components/CodeTabs';
import GitPanel from './components/GitPanel';
import Terminal from './components/Terminal';
import { langs } from './i18n';

const LangContext = createContext('zh');

export default function App() {
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [toast, setToast] = useState(null);
  const [settings, setSettings] = useState({});
  const [lang, setLang] = useState('zh');
  const [isMaximized, setIsMaximized] = useState(false);
  const [apiReady, setApiReady] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);

  const [projectPath, setProjectPath] = useState(null);
  const [openTabs, setOpenTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [tabModifications, setTabModifications] = useState({}); // {tabId: content}
  const [codePanelOpen, setCodePanelOpen] = useState(false);
  const [editorMaximized, setEditorMaximized] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [gitPanelOpen, setGitPanelOpen] = useState(false);
  const [bottomPanel, setBottomPanel] = useState('input'); // 'input' | 'terminal' | 'git'
  const [bottomHeight, setBottomHeight] = useState(200);
  const bottomResizeRef = useRef(null);
  const [gitStatus, setGitStatus] = useState(null);
  const [editorRules, setEditorRules] = useState('');
  const [projectRules, setProjectRules] = useState('');
  const [rulesBannerDismissed, setRulesBannerDismissed] = useState(
    () => sessionStorage.getItem('codew-rules-banner') === '1'
  );
  const [diffPending, setDiffPending] = useState(null);
  const [fileTreeCtxMenu, setFileTreeCtxMenu] = useState(null); // {tabId, originalRange, newText}
  const [fileRefs, setFileRefs] = useState([]);

  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [codePanelWidth, setCodePanelWidth] = useState(320);
  const resizeRef = useRef(null);
  const maximizeFromRef = useRef(null);
  const fileCacheRef = useRef({}); // path → content

  const t = (path, vars) => {
    const keys = path.split('.');
    let val = langs[lang] || langs.zh;
    for (const k of keys) val = val?.[k];
    if (typeof val === 'string' && vars) for (const [k, v] of Object.entries(vars)) val = val.replace(`{${k}}`, v);
    return val ?? path;
  };
  const showToast = useCallback((m, type) => { setToast({ message: m, type }); setTimeout(() => setToast(null), 3000); }, []);
  const loadConversations = useCallback(async () => setConversations(await window.hermesAPI.listConversations()), []);
  const loadSettings = useCallback(async () => {
    const s = await window.hermesAPI.getAllSettings(); setSettings(s);
    if (s.language && langs[s.language]) setLang(s.language); setApiReady(s.apiKey && s.apiKey.trim());
  }, []);
  useEffect(() => { loadConversations(); loadSettings(); }, [loadConversations, loadSettings]);
  useEffect(() => { window.hermesAPI.isMaximized().then(setIsMaximized); const u = window.hermesAPI.onMaximizeChange(setIsMaximized); return u; }, []);
  useEffect(() => { const h = () => setShowSettings(true); window.addEventListener('openSettings', h); return () => window.removeEventListener('openSettings', h); }, []);
  useEffect(() => { const h = () => loadSettings(); window.addEventListener('settingsChanged', h); return () => window.removeEventListener('settingsChanged', h); }, [loadSettings]);

  const handleNewChat = async () => {
    if (!apiReady) { showToast('请先配置 API Key', 'error'); setShowSettings(true); return; }
    setChatLoading(true); const conv = await window.hermesAPI.createConversation();
    setConversations(prev => [conv, ...prev]); setActiveConvId(conv.id);
    setTimeout(() => setChatLoading(false), 800);
  };
  const handleOpenFolder = async () => {
    const dir = await window.hermesAPI.selectDir();
    if (dir) {
      setProjectPath(dir); setCodePanelOpen(true);
      // Save to recent projects
      const recent = JSON.parse(localStorage.getItem('codew-recent')||'[]');
      const updated = [dir, ...recent.filter(d=>d!==dir)].slice(0,10);
      localStorage.setItem('codew-recent', JSON.stringify(updated));
      // Save editor state
      sessionStorage.setItem('codew-project', dir);
      sessionStorage.setItem('codew-panel-open', '1');
      showToast(`已打开: ${dir}`);
    }
  };

  // Restore editor state on mount
  useEffect(() => {
    const saved = sessionStorage.getItem('codew-project');
    const panelOpen = sessionStorage.getItem('codew-panel-open');
    if (saved && panelOpen === '1') {
      setProjectPath(saved);
      setCodePanelOpen(true);
    }
  }, []);

  // Auto-save editor state
  useEffect(() => {
    if (projectPath) sessionStorage.setItem('codew-project', projectPath);
    sessionStorage.setItem('codew-panel-open', codePanelOpen ? '1' : '0');
  }, [projectPath, codePanelOpen]);

  const handleSelectFile = async (filePath) => {
    const name = filePath.split(/[/\\]/).pop();
    const existing = openTabs.find(t => t.path === filePath);
    if (existing) { setActiveTabId(existing.id); return; }
    const tabId = Date.now().toString(36);
    setOpenTabs(prev => [...prev, { id: tabId, path: filePath, name }]);
    setActiveTabId(tabId);
    if (fileCacheRef.current[filePath]) {
      setTabModifications(prev => ({ ...prev, [tabId]: fileCacheRef.current[filePath] }));
    } else {
      const result = await window.hermesAPI.readFile(filePath);
      if (result.error) { showToast(result.error, 'error'); return; }
      fileCacheRef.current[filePath] = result.content;
      setTabModifications(prev => ({ ...prev, [tabId]: result.content }));
    }
    setFileRefs(prev => prev.some(f => f.path === filePath) ? prev : [...prev, { path: filePath, name }]);
  };

  const handleTabContentChange = (tabId, content) => {
    setTabModifications(prev => ({ ...prev, [tabId]: content }));
  };

  const handleSaveTab = async (tabId) => {
    const tab = openTabs.find(t => t.id === tabId);
    if (!tab) return;
    const content = tabModifications[tabId];
    if (content === undefined) return;
    const result = await window.hermesAPI.writeFile(tab.path, content);
    if (result.error) { showToast(result.error, 'error'); return; }
    fileCacheRef.current[tab.path] = content;
    showToast(`已保存: ${tab.name}`);
  };

  const handleCloseTab = (tabId) => {
    setOpenTabs(prev => {
      const filtered = prev.filter(t => t.id !== tabId);
      if (activeTabId === tabId && filtered.length > 0) setActiveTabId(filtered[filtered.length - 1].id);
      else if (filtered.length === 0) setActiveTabId(null);
      return filtered;
    });
    setTabModifications(prev => { const n = { ...prev }; delete n[tabId]; return n; });
  };

  // Diff accept/reject
  const handleDiffAccept = () => {
    if (!diffPending) return;
    const { tabId, newText } = diffPending;
    setTabModifications(prev => ({ ...prev, [tabId]: newText }));
    const tab = openTabs.find(t => t.id === tabId);
    if (tab) fileCacheRef.current[tab.path] = newText;
    setDiffPending(null);
    showToast('已接受');
  };
  const handleDiffReject = () => { setDiffPending(null); showToast('已拒绝'); };

  const handleFileTreeContextMenu = (e, entry) => {
    setFileTreeCtxMenu({
      x: e.clientX, y: e.clientY,
      items: [
        { label: entry.isDirectory ? '展开/折叠' : '打开', action: () => { if (!entry.isDirectory) handleSelectFile(entry.path); } },
        { label: '复制路径', action: () => { navigator.clipboard.writeText(entry.path); showToast('已复制路径'); } },
      ]
    });
  };

  // Load rules
  useEffect(() => { (async () => { setEditorRules(await window.hermesAPI.getEditorRules() || ''); })(); }, []);
  useEffect(() => {
    if (!projectPath) { setProjectRules(''); return; }
    (async () => { setProjectRules(await window.hermesAPI.getProjectRules(projectPath) || ''); })();
  }, [projectPath]);

  // Poll git status
  useEffect(() => {
    if (!projectPath) { setGitStatus(null); return; }
    const poll = async () => {
      const s = await window.hermesAPI.gitStatus(projectPath);
      if (!s.error) setGitStatus(s);
    };
    poll();
    const iv = setInterval(poll, 10000);
    return () => clearInterval(iv);
  }, [projectPath]);

  const activeTab = openTabs.find(t => t.id === activeTabId);
  const isDirty = (tabId) => {
    if (!tabId) return false;
    const tab = openTabs.find(t => t.id === tabId);
    if (!tab) return false;
    return tabModifications[tabId] !== undefined && fileCacheRef.current[tab.path] !== tabModifications[tabId];
  };

  const handleMaximize = () => {
    const el = document.querySelector('.codex-right');
    if (el) maximizeFromRef.current = el.getBoundingClientRect();
    setEditorMaximized(true);
  };

  const startResize = (target) => (e) => {
    e.preventDefault();
    resizeRef.current = { target, startX: e.clientX, startSidebar: sidebarWidth, startCodePanel: codePanelWidth };
    document.addEventListener('mousemove', onResize); document.addEventListener('mouseup', stopResize);
  };
  const onResize = (e) => {
    if (!resizeRef.current) return;
    const { target, startX, startSidebar, startCodePanel } = resizeRef.current;
    if (target === 'sidebar') setSidebarWidth(Math.max(180, Math.min(400, startSidebar + e.clientX - startX)));
    if (target === 'code') setCodePanelWidth(Math.max(220, Math.min(600, startCodePanel - (e.clientX - startX))));
  };
  const stopResize = () => { resizeRef.current = null; document.removeEventListener('mousemove', onResize); document.removeEventListener('mouseup', stopResize); };

  const startBottomResize = (e) => {
    e.preventDefault();
    bottomResizeRef.current = { startY: e.clientY, startH: bottomHeight };
    document.addEventListener('mousemove', onBottomResize);
    document.addEventListener('mouseup', stopBottomResize);
  };
  const onBottomResize = (e) => {
    if (!bottomResizeRef.current) return;
    setBottomHeight(Math.max(60, Math.min(window.innerHeight * 0.65, bottomResizeRef.current.startH - (e.clientY - bottomResizeRef.current.startY))));
  };
  const stopBottomResize = () => { bottomResizeRef.current = null; document.removeEventListener('mousemove', onBottomResize); document.removeEventListener('mouseup', stopBottomResize); };

  const handleSaveSettings = async (newSettings) => {
    await window.hermesAPI.setAllSettings(newSettings); setSettings(newSettings);
    if (newSettings.language && langs[newSettings.language]) setLang(newSettings.language);
    const hasKey = newSettings.apiKey && newSettings.apiKey.trim(); setApiReady(hasKey);
    if (hasKey) await window.hermesAPI.startBridge(); else await window.hermesAPI.stopBridge();
    showToast(t('toast.saved'));
  };

  const conv = conversations.find(c => c.id === activeConvId);

  return (<LangContext.Provider value={lang}><div className="app-container">
    <Sidebar open={sidebarOpen} conversations={conversations} activeConvId={activeConvId}
      onNewChat={handleNewChat} onSelectConv={id => { setActiveConvId(id); setChatLoading(false); }}
      onDeleteConv={async id => { await window.hermesAPI.deleteConversation(id); if(activeConvId===id) setActiveConvId(null); await loadConversations(); showToast(t('toast.deleted')); }}
      onRenameConv={async (id,title)=>{ await window.hermesAPI.updateConversation({id,title}); await loadConversations(); }}
      onPinConv={async (id,pinned)=>{ await window.hermesAPI.updateConversation({id,pinned}); await loadConversations(); }}
      onOpenSettings={()=>setShowSettings(true)} t={t} apiReady={apiReady} width={sidebarWidth} />
    {sidebarOpen && <div className="resize-handle resize-handle-v" onMouseDown={startResize('sidebar')} />}
    <div className="main-area">
      <div className="top-bar">
        <button className="icon-btn toggle-sidebar" onClick={()=>setSidebarOpen(!sidebarOpen)}>{sidebarOpen?'◀':'▶'}</button>
        <span className="conv-title-display">{activeConvId ? conv?.title||'Chat' : t('app.title')}</span>
        <div className="top-bar-actions">
          {apiReady && <button className="icon-btn" onClick={handleOpenFolder} title="打开项目文件夹">📂</button>}
          <button className="icon-btn" onClick={()=>{if(projectPath&&codePanelOpen){setCodePanelOpen(false);setFileRefs([]);}else if(projectPath)setCodePanelOpen(true);else handleOpenFolder();}}
            title="切换代码面板" style={{opacity:projectPath?1:.5}}>🗂</button>
          <button className="icon-btn" onClick={()=>setBottomPanel(bottomPanel==='terminal'?'input':'terminal')}
            title="终端" style={{ color: bottomPanel==='terminal'?'var(--accent-primary)':'' }}>⬛</button>
          <button className="icon-btn" onClick={()=>setBottomPanel(bottomPanel==='git'?'input':'git')}
            title="Git" style={{ color: bottomPanel==='git'?'var(--accent-primary)':'' }}>⎇</button>
          <button className="icon-btn" onClick={()=>setShowSettings(true)}>⚙</button>
          <button className="icon-btn" onClick={()=>window.hermesAPI.minimize()}>─</button>
          <button className="icon-btn" onClick={()=>window.hermesAPI.maximize()}>{isMaximized?'❐':'□'}</button>
          <button className="icon-btn danger" onClick={()=>window.hermesAPI.close()}>✕</button>
        </div>
      </div>
      <div className="codex-layout">
        <div className="codex-chat">
          {!codePanelOpen && projectPath && !rulesBannerDismissed && (
            <div className="rules-banner">
              <span>💡 当前为助手模式，项目规则和编辑器规则未生效</span>
              <button onClick={() => { setRulesBannerDismissed(true); sessionStorage.setItem('codew-rules-banner', '1'); }}>✕</button>
            </div>
          )}
          <ChatView conversationId={activeConvId} conversations={conversations} onNewChat={handleNewChat}
            onConversationsChanged={loadConversations} settings={settings} showToast={showToast}
            t={t} apiReady={apiReady} projectPath={projectPath}
            chatLoading={chatLoading} onChatReady={()=>setChatLoading(false)}
            fileRefs={fileRefs} setFileRefs={setFileRefs}
            editorRules={editorRules} projectRules={projectRules}
            rulesActive={codePanelOpen} />
          <div className="resize-handle resize-handle-h" onMouseDown={startBottomResize} />
          <div className="bottom-panel" style={{ height: bottomPanel === 'input' ? 34 : bottomHeight }}>
            <div className="bottom-panel-header">
              <div style={{ display:'flex', gap:2 }}>
                <button className={`bottom-tab ${bottomPanel==='input'?'active':''}`}
                  onClick={()=>setBottomPanel('input')}>💬 输入</button>
                <button className={`bottom-tab ${bottomPanel==='terminal'?'active':''}`}
                  onClick={()=>setBottomPanel('terminal')}>⬛ 终端</button>
                <button className={`bottom-tab ${bottomPanel==='git'?'active':''}`}
                  onClick={()=>setBottomPanel('git')}>⎇ Git</button>
              </div>
            </div>
            {bottomPanel !== 'input' && (
              <div className="bottom-panel-body" style={bottomPanel==='git'?{padding:0,overflow:'hidden'}:{}}>
                {bottomPanel === 'terminal' && <Terminal projectPath={projectPath} />}
                {bottomPanel === 'git' && <GitPanel projectPath={projectPath} showToast={showToast}
                  editorRules={editorRules} projectRules={projectRules} />}
              </div>
            )}
          </div>
        </div>
        {codePanelOpen && projectPath && !editorMaximized && <div className="resize-handle resize-handle-v" onMouseDown={startResize('code')} />}
        {codePanelOpen && projectPath && (
          <div className={`codex-right ${editorMaximized?'maximized':''}`}
            style={editorMaximized?{'--from-x':maximizeFromRef.current?.x+'px','--from-y':maximizeFromRef.current?.y+'px','--from-w':maximizeFromRef.current?.width+'px','--from-h':maximizeFromRef.current?.height+'px'}:{width:codePanelWidth}}>
            <CodeTabs tabs={openTabs} activeTabId={activeTabId} tabModifications={tabModifications}
              onSelectTab={setActiveTabId} onCloseTab={handleCloseTab} onSaveTab={handleSaveTab}
              onContentChange={handleTabContentChange} isDirty={isDirty}
              onMaximize={handleMaximize} onRestore={()=>setEditorMaximized(false)} maximized={editorMaximized}
              projectPath={projectPath} onOpenFile={handleSelectFile}
              diffPending={diffPending} onDiffAccept={handleDiffAccept} onDiffReject={handleDiffReject}
              editorRules={editorRules} projectRules={projectRules} />
            <div className="codex-filetree">
              <FileTree rootPath={projectPath} onSelectFile={handleSelectFile} activePath={activeTab?.path}
                gitFiles={gitStatus ? Object.fromEntries(gitStatus.files.map(f => [f.file, f.status])) : {}}
                onContextMenu={handleFileTreeContextMenu} />
            </div>
          </div>
        )}
      </div>
    </div>
    {showSettings && <SettingsPanel settings={settings} onSave={handleSaveSettings} onClose={()=>setShowSettings(false)} showToast={showToast} t={t} />}
    {toast && <Toast message={toast.message} type={toast.type} />}
    {fileTreeCtxMenu && (
      <div className="context-menu" style={{ left: fileTreeCtxMenu.x, top: fileTreeCtxMenu.y, position:'fixed', zIndex:600 }}
        onClick={()=>setFileTreeCtxMenu(null)}>
        {fileTreeCtxMenu.items.map((i,n) => <div key={n} className="context-menu-item"
          onClick={()=>{ i.action(); setFileTreeCtxMenu(null); }}>{i.label}</div>)}
      </div>
    )}
  </div></LangContext.Provider>);
}
