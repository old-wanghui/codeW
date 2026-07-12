import React, { useState, useRef, useEffect, useCallback } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
loader.config({ monaco });

const THEMES = [
  { id: 'moonlight', name: '月光蓝', base: 'vs-dark', colors: { 'editor.background': '#1e2030', 'editor.foreground': '#c8d3f5', 'editor.lineHighlightBackground': '#2a2d3e', 'editor.selectionBackground': '#3d4f7a' }, rules: [{ token: 'comment', foreground: '636da6' },{ token: 'keyword', foreground: 'c099ff' },{ token: 'string', foreground: 'c3e88d' },{ token: 'number', foreground: 'ffc777' }] },
  { id: 'sunset', name: '日落橙', base: 'vs-dark', colors: { 'editor.background': '#1f1a18', 'editor.foreground': '#e8d5c4', 'editor.lineHighlightBackground': '#2c2420' }, rules: [{ token: 'comment', foreground: '8a7060' },{ token: 'keyword', foreground: 'f0a060' },{ token: 'string', foreground: 'b8d888' }] },
  { id: 'forest', name: '森林绿', base: 'vs-dark', colors: { 'editor.background': '#1a1f1c', 'editor.foreground': '#c8d6c0', 'editor.lineHighlightBackground': '#242c26' }, rules: [{ token: 'comment', foreground: '5a7050' },{ token: 'keyword', foreground: '70c070' },{ token: 'string', foreground: 'a0d090' }] },
  { id: 'mono', name: '极简灰', base: 'vs', colors: { 'editor.background': '#f5f5f5', 'editor.foreground': '#333333' }, rules: [{ token: 'comment', foreground: '999999' },{ token: 'keyword', foreground: '000000', fontStyle: 'bold' }] },
  { id: 'cyber', name: '赛博紫', base: 'hc-black', colors: { 'editor.background': '#0a0014', 'editor.foreground': '#e0d0ff' }, rules: [{ token: 'comment', foreground: '603080' },{ token: 'keyword', foreground: 'ff40ff', fontStyle: 'bold' },{ token: 'string', foreground: '00ff88' }] },
];
let themesOK = false;
function regThemes(m) { if (themesOK) return; themesOK = true; for (const t of THEMES) m.editor.defineTheme(t.id, { base: t.base, inherit: true, rules: t.rules.map(r => ({...r})), colors: t.colors }); }

const LANG_MAP = { js:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',py:'python',html:'html',css:'css',scss:'scss',json:'json',md:'markdown',yml:'yaml',yaml:'yaml',toml:'toml',xml:'xml',sql:'sql',sh:'shell',bash:'shell',bat:'bat',ps1:'powershell',c:'c',cpp:'cpp',java:'java',go:'go',rs:'rust',rb:'ruby',php:'php',swift:'swift',kt:'kotlin' };
function getLang(p) { if(!p) return 'plaintext'; const n = p.split(/[/\\]/).pop().toLowerCase(); if(n==='dockerfile') return 'dockerfile'; const e = n.includes('.')?n.split('.').pop():''; return LANG_MAP[e]||'plaintext'; }

async function callAI(messages, settings) {
  const resp = await fetch('http://127.0.0.1:9118/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, model: settings.modelName||'gpt-4o', base_url: settings.baseUrl, api_key: settings.apiKey, temperature: 0.3, max_tokens: 1024, stream: false }),
  });
  if (!resp.ok) throw new Error(`API ${resp.status}`);
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '';
}

// ── Ctrl+P Quick File Search ──
function QuickPick({ projectPath, onSelect, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (!q) { setResults([]); return; }
    searchFiles(projectPath, q).then(setResults);
    setIdx(0);
  }, [q]);

  const submit = (r) => { if (r) onSelect(r.path); onClose(); };

  return (
    <div className="quick-pick-overlay" onClick={onClose}>
      <div className="quick-pick-box" onClick={e => e.stopPropagation()}>
        <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key==='ArrowDown'){e.preventDefault();setIdx(i=>Math.min(i+1,results.length-1));} if(e.key==='ArrowUp'){e.preventDefault();setIdx(i=>Math.max(i-1,0));} if(e.key==='Enter'){e.preventDefault();submit(results[idx]);} if(e.key==='Escape') onClose(); }}
          placeholder="搜索文件..." style={{ width:'100%', padding:'10px 14px', border:'none', background:'var(--bg-tertiary)', color:'var(--text-primary)', fontSize:14, outline:'none', borderBottom:'1px solid var(--border-color)' }} />
        <div className="quick-pick-list">
          {results.map((r,i) => (
            <div key={r.path} className={`quick-pick-item ${i===idx?'active':''}`}
              onClick={() => submit(r)} onMouseEnter={() => setIdx(i)}>
              <span>📄</span>
              <span className="qp-name">{r.name}</span>
              <span className="qp-path">{r.path}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

async function searchFiles(dir, query) {
  const q = query.toLowerCase(); const res = [];
  async function walk(d) {
    const entries = await window.hermesAPI.listDir(d);
    if (entries.error) return;
    for (const e of entries) {
      if (e.name.startsWith('.')||e.name==='node_modules'||e.name==='__pycache__') continue;
      if (e.name.toLowerCase().includes(q)) res.push(e);
      if (res.length >= 50) return;
    }
  }
  await walk(dir);
  return res;
}

// ── Global Search (Ctrl+Shift+F) ──
function GlobalSearch({ projectPath, onOpenFile, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [srch, setSrch] = useState(false);

  const doSearch = async () => {
    if (!q.trim()) return;
    setSrch(true);
    const all = [];
    async function walk(dir) {
      const entries = await window.hermesAPI.listDir(dir);
      if (entries.error) return;
      for (const e of entries) {
        if (e.name.startsWith('.') || e.name==='node_modules' || e.name==='__pycache__' || e.name==='.git') continue;
        if (e.isDirectory) { await walk(e.path); }
        else {
          try {
            const f = await window.hermesAPI.readFile(e.path);
            if (f.content) {
              const lines = f.content.split('\n');
              lines.forEach((line, i) => { if (line.toLowerCase().includes(q.toLowerCase())) all.push({ file: e.path, name: e.name, line: i+1, text: line.trim().slice(0,120) }); });
            }
          } catch {}
        }
        if (all.length > 200) break;
      }
    }
    await walk(projectPath);
    setResults(all.slice(0, 100));
    setSrch(false);
  };

  return (<div className="quick-pick-overlay" onClick={onClose}>
    <div className="quick-pick-box" style={{ maxWidth: 700 }} onClick={e=>e.stopPropagation()}>
      <div style={{ display:'flex', borderBottom:'1px solid var(--border-color)' }}>
        <input value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter') doSearch(); if(e.key==='Escape') onClose(); }}
          placeholder="搜索项目内容..." autoFocus
          style={{ flex:1, padding:'10px 14px', border:'none', background:'var(--bg-tertiary)', color:'var(--text-primary)', fontSize:14, outline:'none' }} />
        <button onClick={doSearch} style={{ padding:'0 14px', background:'var(--accent-primary)', border:'none', color:'#fff', cursor:'pointer', fontWeight:600, fontSize:13 }}>搜索</button>
      </div>
      <div className="quick-pick-list" style={{ maxHeight: 400 }}>
        {srch && <div style={{padding:16,color:'var(--text-muted)',fontSize:12,textAlign:'center'}}>搜索中...</div>}
        {!srch && results.length===0 && q && <div style={{padding:16,color:'var(--text-muted)',fontSize:12,textAlign:'center'}}>无结果</div>}
        {results.map((r,i) => (
          <div key={i} className="quick-pick-item" onClick={()=>{ onOpenFile(r.file); onClose(); }}
            style={{ flexDirection:'column', alignItems:'flex-start', gap:2 }}>
            <span style={{ fontSize:11, color:'var(--accent-primary)' }}>{r.name}:{r.line}</span>
            <span style={{ fontSize:12, color:'var(--text-secondary)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', width:'100%' }}>{r.text}</span>
          </div>
        ))}
      </div>
    </div>
  </div>);
}

// ── Ctrl+? Shortcut Panel ──
const SHORTCUTS = [
  ['Ctrl+S','保存文件'],['Ctrl+P','快速搜索文件'],['Ctrl+Shift+F','全局搜索'],
  ['Ctrl+I','AI 行内编辑'],['Ctrl+?','显示此面板'],
  ['Tab','接受 AI 补全'],['Escape','取消补全/关闭弹窗'],
];
function ShortcutPanel({ onClose }) {
  useEffect(() => { const h = e => { if (e.key==='Escape') onClose(); }; window.addEventListener('keydown',h); return ()=>window.removeEventListener('keydown',h); }, []);
  return (
    <div className="quick-pick-overlay" onClick={onClose}>
      <div className="shortcut-panel" onClick={e => e.stopPropagation()}>
        <h3>⌨ 快捷键</h3>
        <table><tbody>
          {SHORTCUTS.map(([k,v]) => <tr key={k}><td className="sc-key">{k}</td><td>{v}</td></tr>)}
        </tbody></table>
        <button className="btn btn-secondary btn-sm" onClick={onClose}>关闭</button>
      </div>
    </div>
  );
}

// ── Tab Bar ──
function TabBar({ tabs, activeTabId, tabModifications, onSelectTab, onCloseTab, isDirty, onMaximize, onRestore, maximized, onContextMenu }) {
  return (
    <div className="code-tabs-bar">
      <div className="code-tabs-list">
        {tabs.map(t => (
          <div key={t.id} className={`code-tab ${t.id===activeTabId?'active':''}`}
            onClick={() => onSelectTab(t.id)} onContextMenu={e => { e.preventDefault(); onContextMenu(e, t); }} title={t.path}>
            <span className="code-tab-icon">{isDirty(t.id) ? '●' : '📄'}</span>
            <span className="code-tab-name">{t.name}</span>
            <button className="code-tab-close" onClick={e=>{e.stopPropagation();onCloseTab(t.id);}}>×</button>
          </div>
        ))}
      </div>
      <div className="code-tabs-actions">
        <button className="code-tab-btn" onClick={maximized?onRestore:onMaximize} title={maximized?'还原':'最大化'}>{maximized?'🗗':'🗖'}</button>
      </div>
    </div>
  );
}

// ── Tab Context Menu ──
function TabContextMenu({ x, y, tabs, tabId, activeTabId, onCloseTab, onClose }) {
  const tab = tabs.find(t => t.id === tabId);
  const others = tabs.filter(t => t.id !== tabId);
  const rightOf = tabs.slice(tabs.findIndex(t => t.id === tabId) + 1);
  useEffect(() => { const h = () => onClose(); window.addEventListener('click', h); return () => window.removeEventListener('click', h); }, []);

  const items = [
    { label: '关闭', action: () => onCloseTab(tabId), danger: false },
    { label: `关闭其他 (${others.length})`, action: () => others.forEach(t => onCloseTab(t.id)), danger: false, disabled: others.length === 0 },
    { label: `关闭右侧 (${rightOf.length})`, action: () => rightOf.forEach(t => onCloseTab(t.id)), danger: false, disabled: rightOf.length === 0 },
    { label: '关闭所有', action: () => tabs.forEach(t => onCloseTab(t.id)), danger: true },
  ];

  return (
    <div className="context-menu" style={{ left: x, top: y }} onClick={onClose}>
      {items.filter(i => !i.disabled).map((i, n) => (
        <div key={n} className={`context-menu-item ${i.danger?'danger':''}`} onClick={i.action}>{i.label}</div>
      ))}
    </div>
  );
}

// ── Diff View ──
function DiffView({ original, modified, filePath, onAccept, onReject }) {
  return (
    <div className="diff-view">
      <div className="diff-toolbar">
        <span>变更预览 · {filePath?.split(/[/\\]/).pop()}</span>
        <div className="diff-actions">
          <button className="btn btn-primary btn-sm" onClick={onAccept}>✅ 接受</button>
          <button className="btn btn-secondary btn-sm" onClick={onReject}>❌ 拒绝</button>
        </div>
      </div>
      <Editor height="100%" language={getLang(filePath)} theme="vs-dark"
        original={original} modified={modified}
        options={{ readOnly: true, minimap: { enabled: false }, fontSize: 12, lineNumbers: 'on', scrollBeyondLastLine: false, automaticLayout: true, renderSideBySide: true }} />
    </div>
  );
}

// ── Inline Edit ──
function InlineEdit({ editor, onClose, settings, tab, tabContent, onDiff }) {
  const [input, setInput] = useState('');
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const handleSubmit = async () => {
    if (!input.trim()) return;
    const selection = editor.getModel().getValueInRange(editor.getSelection());
    const fileLang = getLang(tab.path);
    const ctxStart = Math.max(1, editor.getSelection().startLineNumber - 30);
    const beforeCode = editor.getModel().getValueInRange({ startLineNumber: ctxStart, startColumn: 1, endLineNumber: editor.getSelection().startLineNumber, endColumn: 1 });
    const afterCode = editor.getModel().getValueInRange({ startLineNumber: editor.getSelection().endLineNumber, startColumn: 1, endLineNumber: Math.min(editor.getModel().getLineCount(), editor.getSelection().endLineNumber + 10), endColumn: 1 });

    try {
      const msgs = [
        { role: 'system', content: `你是代码编辑助手。根据选中的代码和修改指令，返回完整的修改后代码。只返回替换选中部分的代码，不要任何解释。语言：${fileLang}` },
        { role: 'user', content: `上下文：\n\`\`\`${fileLang}\n${beforeCode}[选中开始]${selection}[选中结束]${afterCode}\n\`\`\`\n\n指令：${input.trim()}\n\n返回替换选中部分的代码。` }
      ];
      const result = await callAI(msgs, settings);
      if (onDiff) {
        onDiff(result.trim());
      } else {
        editor.executeEdits('ai-inline', [{ range: editor.getSelection(), text: result.trim() }]);
      }
    } catch (e) { /* ignore */ }
    onClose();
  };

  return (
    <div className="inline-edit-overlay" style={{ top: '40px' }}>
      <div className="inline-edit-box">
        <textarea ref={inputRef} value={input} onChange={e=>setInput(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();handleSubmit();} if(e.key==='Escape')onClose();}}
          placeholder="描述修改... (Enter 确认, Esc 取消)" rows={2} />
        <div className="inline-edit-actions">
          <span className="inline-edit-hint">Ctrl+I · 行内编辑</span>
          <button className="btn btn-primary btn-sm" onClick={handleSubmit} disabled={!input.trim()}>修改</button>
        </div>
      </div>
    </div>
  );
}

// ── MAIN ──
export default function CodeTabs({ tabs, activeTabId, tabModifications, onSelectTab, onCloseTab, onSaveTab, onContentChange, isDirty, onMaximize, onRestore, maximized, projectPath, onOpenFile, diffPending, onDiffAccept, onDiffReject, editorRules, projectRules }) {
  const [settings, setSettings] = useState({});
  const [showQuickPick, setShowQuickPick] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [ctxMenu, setCtxMenu] = useState(null);

  useEffect(() => { (async()=>{const s=await window.hermesAPI.getAllSettings();setSettings(s);})(); }, []);

  // Ctrl+P
  useEffect(() => {
    const h = e => { if ((e.ctrlKey||e.metaKey) && e.key==='p') { e.preventDefault(); setShowQuickPick(true); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Ctrl+Shift+F global search
  useEffect(() => {
    const h = e => { if ((e.ctrlKey||e.metaKey) && e.shiftKey && e.key==='f') { e.preventDefault(); setShowGlobalSearch(true); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Ctrl+?
  useEffect(() => {
    const h = e => { if ((e.ctrlKey||e.metaKey) && e.shiftKey && e.key==='?') { e.preventDefault(); setShowShortcuts(true); }
      else if ((e.ctrlKey||e.metaKey) && e.key==='?') { e.preventDefault(); setShowShortcuts(true); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  return (<>
    <TabBar tabs={tabs} activeTabId={activeTabId} tabModifications={tabModifications}
      onSelectTab={onSelectTab} onCloseTab={onCloseTab} isDirty={isDirty}
      onMaximize={onMaximize} onRestore={onRestore} maximized={maximized}
      onContextMenu={(e, tab) => setCtxMenu({ x: e.clientX, y: e.clientY, tabId: tab.id })} />
    {ctxMenu && <TabContextMenu {...ctxMenu} tabs={tabs} activeTabId={activeTabId} onCloseTab={onCloseTab} onClose={() => setCtxMenu(null)} />}
    {showQuickPick && <QuickPick projectPath={projectPath} onSelect={onOpenFile} onClose={() => setShowQuickPick(false)} />}
    {showShortcuts && <ShortcutPanel onClose={() => setShowShortcuts(false)} />}
    {showGlobalSearch && <GlobalSearch projectPath={projectPath} onOpenFile={onOpenFile} onClose={() => setShowGlobalSearch(false)} />}

    {/* Diff View */}
    {diffPending && activeTabId && (
      <DiffView original={tabModifications[activeTabId] || ''} modified={diffPending.newText}
        filePath={tabs.find(t=>t.id===activeTabId)?.path} onAccept={onDiffAccept} onReject={onDiffReject} />
    )}

    {/* Editor */}
    {!diffPending && activeTabId && (
      <TabEditor tab={tabs.find(t=>t.id===activeTabId)} content={tabModifications[activeTabId]||''}
        onContentChange={(c) => onContentChange(activeTabId,c)} onSave={() => onSaveTab(activeTabId)}
        isDirty={isDirty(activeTabId)} settings={settings}
        editorRules={editorRules} projectRules={projectRules} />
    )}

    {/* Editor placeholder */}
    {!activeTabId && !diffPending && (
      <div className="codex-editor"><div className="codex-editor-empty">Ctrl+P 搜索文件 · 或点击文件树打开</div></div>
    )}
  </>);
}

// ── Editor Component ──
function TabEditor({ tab, content, onContentChange, onSave, isDirty, settings, editorRules, projectRules }) {
  const buildPrompt = (base) => {
    let p = base || '';
    if (projectRules) p = `# 项目规则\n${projectRules}\n\n---\n${p}`;
    if (editorRules) p = `# 编辑器规则\n${editorRules}\n\n---\n${p}`;
    return p;
  };
  const [theme, setTheme] = useState(() => localStorage.getItem('codew-editor-theme')||'moonlight');
  const [inlineEdit, setInlineEdit] = useState(false);
  const [mdPreview, setMdPreview] = useState(false);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const compRef = useRef(null);
  const saveTimerRef = useRef(null);

  // Auto-save after 2s debounce
  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (isDirty) saveTimerRef.current = setTimeout(onSave, 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [content, isDirty]);

  // Ctrl+S
  useEffect(() => {
    const h = e => { if ((e.ctrlKey||e.metaKey) && e.key==='s') { e.preventDefault(); onSave(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onSave]);

  const handleMount = useCallback((editor, m) => {
    editorRef.current = editor; monacoRef.current = m;
    editor.addAction({ id: 'ai-edit', label: 'AI 行内编辑',
      keybindings: [m.KeyMod.CtrlCmd | m.KeyCode.KeyI],
      run: () => { const sel = editor.getSelection(); if(!sel||sel.isEmpty()) return; setInlineEdit(true); } });

    // Ghost text provider
    compRef.current = m.languages.registerInlineCompletionsProvider({ pattern: '**' }, {
      provideInlineCompletions: async (model, pos, ctx, token) => {
        if (token.isCancellationRequested || ctx.triggerKind !== m.languages.InlineCompletionTriggerKind.Automatic) return;
        const line = model.getLineContent(pos.lineNumber);
        const before = line.slice(0, pos.column-1).trimEnd();
        if (!before || before.length < 3) return;
        try {
          const ctxBefore = model.getValueInRange({ startLineNumber: Math.max(1,pos.lineNumber-8), startColumn:1, endLineNumber:pos.lineNumber, endColumn:pos.column });
          const msgs = [
            { role:'system', content:`补全引擎。返回从光标开始的代码片段（不超过1行）。不要重复已有代码。语言：${getLang(tab.path)}` },
            { role:'user', content:`上下文：\n\`\`\`\n${ctxBefore}[CURSOR]\n\`\`\`\n补全：` }
          ];
          const r = await callAI(msgs, settings);
          if (!r) return { items: [] };
          const c = r.split('\n')[0].trim();
          return c ? { items: [{ insertText: c, range: new m.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column) }] } : { items: [] };
        } catch { return { items: [] }; }
      }, freeInlineCompletions: () => {}
    });
  }, [tab.path]);

  useEffect(() => () => { if (compRef.current) compRef.current.dispose(); }, []);

  const tabContent = content !== undefined ? content : '';

  return (
    <div className="code-viewer" style={{ position: 'relative' }}>
      <div className="code-viewer-toolbar">
        <span className="code-viewer-path" title={tab.path}>
          {tab.path?.split(/[/\\]/).slice(-2).join(' / ')}{isDirty ? ' ●' : ''}
        </span>
        <div style={{display:'flex',gap:4,alignItems:'center'}}>
          {tab.path?.endsWith('.md') && (
            <button className="code-tab-btn" onClick={()=>setMdPreview(!mdPreview)} title="Markdown 预览"
              style={{color:mdPreview?'var(--accent-primary)':''}}>👁</button>
          )}
          <select value={theme} onChange={e=>{setTheme(e.target.value);localStorage.setItem('codew-editor-theme',e.target.value);}}
            style={{ background:'var(--bg-tertiary)',border:'1px solid var(--border-color)',borderRadius:4,color:'var(--text-primary)',fontSize:10,padding:'2px 6px',outline:'none' }}>
            {THEMES.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      </div>
      {inlineEdit && <InlineEdit editor={editorRef.current} onClose={()=>setInlineEdit(false)} settings={settings} tab={tab} tabContent={tabContent}
        onDiff={(newText) => {
          const sel = editorRef.current.getSelection();
          if (sel && !sel.isEmpty()) {
            editorRef.current.executeEdits('ai-inline', [{ range: sel, text: newText }]);
          }
          setInlineEdit(false);
        }} />}
      <Editor height="100%" language={getLang(tab.path)} value={tabContent}
        onChange={v => onContentChange(v||'')} theme={theme}
        onMount={handleMount} beforeMount={m => regThemes(m)}
        options={{ readOnly:false, minimap:{enabled:false}, fontSize:12, lineNumbers:'on', scrollBeyondLastLine:false, wordWrap:'on', tabSize:2, automaticLayout:true, padding:{top:6}, renderLineHighlight:'line', cursorBlinking:'smooth', bracketPairColorization:{enabled:true}, inlineSuggest:{enabled:true}, suggest:{showWords:false} }} />
    </div>
  );
}
