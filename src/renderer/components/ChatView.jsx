import React, { useState, useEffect, useRef, useCallback } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';

marked.setOptions({
  highlight: (code, lang) => { if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang }).value; return hljs.highlightAuto(code).value; },
  breaks: true, gfm: true,
});

// ── @ mention file search ──
async function searchProjectFiles(dirPath, query) {
  const q = query.toLowerCase();
  const results = [];
  async function walk(dir) {
    const entries = await window.hermesAPI.listDir(dir);
    if (entries.error) return;
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__') continue;
      const rel = e.path;
      if (e.name.toLowerCase().includes(q)) results.push({ name: e.name, path: e.path, isDir: e.isDirectory });
      if (results.length >= 20) return;
    }
  }
  await walk(dirPath);
  return results.slice(0, 10);
}

export default function ChatView({ conversationId, conversations, onNewChat, onConversationsChanged, settings, showToast, t, apiReady, projectPath, onChatReady, fileRefs, setFileRefs, chatLoading, editorRules, projectRules, rulesActive }) {
  const buildPrompt = (base) => {
    let p = base || 'You are a helpful AI assistant.';
    if (rulesActive) {
      if (projectRules) p = `# 项目规则 (.codewrules.md)\n${projectRules}\n\n---\n${p}`;
      if (editorRules) p = `# 编辑器规则\n${editorRules}\n\n---\n${p}`;
    }
    return p;
  };
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState('');
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:9118');
  const [bridgeReady, setBridgeReady] = useState(false);
  const [bridgeError, setBridgeError] = useState('');
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  // @ mention state
  const [atResults, setAtResults] = useState([]);
  const [atIndex, setAtIndex] = useState(0);
  const [atVisible, setAtVisible] = useState(false);

  const conv = conversations.find(c => c.id === conversationId);

  const savedModels = (() => { try { return JSON.parse(settings.savedModels || '[]'); } catch { return []; } })();
  const currentModelId = (() => {
    const match = savedModels.find(m => m.modelName === settings.modelName);
    return match ? match.id : (savedModels.length > 0 ? savedModels[0].id : '');
  })();

  useEffect(() => { window.hermesAPI.getBridgeUrl().then(setBridgeUrl); }, []);

  useEffect(() => {
    if (!apiReady) { setBridgeReady(false); return; }
    let cancelled = false;
    const check = async () => {
      try {
        const running = await window.hermesAPI.bridgeStatus();
        if (!running) { if (!cancelled) setBridgeReady(false); return; }
        for (let i = 0; i < 3; i++) {
          try {
            const resp = await fetch(`${bridgeUrl}/health`, { signal: AbortSignal.timeout(3000) });
            if (resp.ok && !cancelled) { setBridgeReady(true); if (onChatReady) onChatReady(); return; }
          } catch { if (i < 2) await new Promise(r => setTimeout(r, 800)); }
        }
      } catch {}
    };
    const t = setTimeout(check, 2000);
    const iv = setInterval(check, 5000);
    return () => { cancelled = true; clearTimeout(t); clearInterval(iv); };
  }, [bridgeUrl, apiReady]);

  const handleModelChange = async (e) => {
    const id = e.target.value;
    if (id === '__manage__') { window.dispatchEvent(new CustomEvent('openSettings')); return; }
    const model = savedModels.find(m => m.id === id);
    if (model) {
      await window.hermesAPI.setAllSettings({ ...settings, modelName: model.modelName, baseUrl: model.baseUrl, apiKey: model.apiKey });
      window.dispatchEvent(new CustomEvent('settingsChanged'));
      showToast(`已切换: ${model.name}`);
    }
  };

  const loadMessages = useCallback(async () => {
    if (!conversationId) { setMessages([]); return; }
    setMessages(await window.hermesAPI.listMessages(conversationId));
  }, [conversationId]);
  useEffect(() => { loadMessages(); setStreaming(false); setStreamContent(''); }, [conversationId, loadMessages]);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, streamContent]);

  // ── @ mention logic ──
  const handleInputChange = useCallback(async (e) => {
    const val = e.target.value;
    setInput(val);

    // Detect @ pattern: last word starting with @
    const cursorPos = e.target.selectionStart;
    const beforeCursor = val.slice(0, cursorPos);
    const atMatch = beforeCursor.match(/@(\S*)$/);

    if (atMatch && projectPath) {
      const query = atMatch[1];
      if (query.length >= 0) {
        const results = await searchProjectFiles(projectPath, query);
        setAtResults(results);
        setAtVisible(results.length > 0);
        setAtIndex(0);
        return;
      }
    }
    setAtVisible(false);
  }, [projectPath]);

  const insertAtMention = (file) => {
    // Deduplicate: don't add same file twice
    setFileRefs(prev => {
      if (prev.some(f => f.path === file.path)) return prev;
      return [...prev, { path: file.path, name: file.name }];
    });
    // Remove @query from input
    const cursorPos = textareaRef.current?.selectionStart || input.length;
    const beforeCursor = input.slice(0, cursorPos);
    const atIdx = beforeCursor.lastIndexOf('@');
    const afterCursor = input.slice(cursorPos);
    const space = atIdx === 0 ? '' : ' ';
    setInput(input.slice(0, atIdx) + afterCursor);
    setAtVisible(false);
    textareaRef.current?.focus();
  };

  const removeFileRef = (path) => {
    setFileRefs(prev => prev.filter(f => f.path !== path));
  };

  const handleKeyDown = (e) => {
    if (atVisible) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAtIndex(i => Math.min(i + 1, atResults.length - 1)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setAtIndex(i => Math.max(i - 1, 0)); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insertAtMention(atResults[atIndex]); return; }
      if (e.key === 'Escape') { setAtVisible(false); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    let cid = conversationId;
    if (!cid) { const nc = await window.hermesAPI.createConversation(); cid = nc.id; onConversationsChanged(); }
    // Build message with file references
    let msgContent = trimmed;
    if (fileRefs.length > 0) {
      const fileContext = fileRefs.map(f => `@${f.path}`).join('\n');
      msgContent = fileContext + '\n\n' + trimmed;
    }
    await window.hermesAPI.addMessage({ conversationId: cid, role: 'user', content: msgContent });
    setInput(''); setFileRefs([]); await loadMessages();
    onConversationsChanged();
    setStreaming(true); setStreamContent('');

    const allMsgs = await window.hermesAPI.listMessages(cid);
    const apiMessages = [{ role: 'system', content: buildPrompt(settings.systemPrompt) }];
    for (const m of allMsgs) apiMessages.push({ role: m.role, content: m.content });

    try {
      const resp = await fetch(`${bridgeUrl}/v1/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: apiMessages, model: settings.modelName, base_url: settings.baseUrl, api_key: settings.apiKey, temperature: parseFloat(settings.temperature || '0.7'), max_tokens: parseInt(settings.maxTokens || '4096'), stream: true }),
      });
      if (!resp.ok) { const err = await resp.text(); throw new Error(`API ${resp.status}: ${err}`); }
      const reader = resp.body.getReader(); const decoder = new TextDecoder(); let full = '', buf = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') { setStreaming(false); setStreamContent(''); if (full) { await window.hermesAPI.addMessage({ conversationId: cid, role: 'assistant', content: full }); await loadMessages(); onConversationsChanged(); } return; }
          try { const json = JSON.parse(data); if (json.error) throw new Error(json.error); const delta = json.choices?.[0]?.delta?.content; if (delta) { full += delta; setStreamContent(full); } } catch (e) { if (e.message && !e.message.includes('JSON')) throw e; }
        }
      }
      setStreaming(false); setStreamContent('');
      if (full) { await window.hermesAPI.addMessage({ conversationId: cid, role: 'assistant', content: full }); await loadMessages(); onConversationsChanged(); }
    } catch (err) { setStreaming(false); setStreamContent(''); showToast(String(err.message || err), 'error'); }
  };

  useEffect(() => { if (textareaRef.current) { textareaRef.current.style.height = 'auto'; textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 150) + 'px'; } }, [input]);

  const handlePaste = useCallback(async (e) => {
    const items = e.clipboardData?.items; if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        try {
          const dataUrl = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
          setInput(prev => prev + `![image](${dataUrl})`);
          showToast('已粘贴图片');
        } catch (err) { showToast('图片粘贴失败', 'error'); }
        return;
      }
    }
  }, [showToast]);

  const handleFileUpload = useCallback(async (e) => {
    const files = e.target.files; if (!files?.length) return;
    for (const file of files) {
      try {
        if (file.type.startsWith('image/')) {
          const dataUrl = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); });
          setInput(prev => prev + `![${file.name}](${dataUrl})`);
        } else {
          const objUrl = URL.createObjectURL(file);
          setInput(prev => prev + `\n📎 [${file.name} (${(file.size / 1024).toFixed(1)} KB)](${objUrl})\n`);
        }
      } catch (err) { showToast(`读取失败: ${file.name}`, 'error'); }
    }
    showToast(`已添加 ${files.length} 个文件`);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [showToast]);

  const html = (s) => ({ __html: marked.parse(s) });

  if (!apiReady) return (
    <div className="chat-view">
      <div className="messages-container"><div className="empty-state">
        <div className="big-icon">🔑</div><h2>{t('chat.noApiTitle')}</h2><p>{t('chat.noApiDesc')}</p>
        <button className="btn btn-primary" onClick={() => window.dispatchEvent(new CustomEvent('openSettings'))}>⚙ {t('chat.configureApi')}</button>
      </div></div>
    </div>
  );

  if (!conversationId && messages.length === 0) return (
    <div className="chat-view">
      <div className="messages-container"><div className="empty-state">
        <div className="big-icon">⚡</div><h2>{t('emptyState.title')}</h2><p>{t('emptyState.desc')}</p>
        {!bridgeReady && <div style={{ marginTop: 16 }}>
          <p style={{ color: 'var(--warning)', fontSize: '12px', marginBottom: 8 }}>{bridgeError ? `⚠ ${bridgeError}` : t('chat.bridgeConnecting')}</p>
          <button className="btn btn-secondary btn-sm" onClick={async () => { await window.hermesAPI.startBridge(); showToast('正在启动桥接...'); }}>🔄 重新启动桥接</button>
        </div>}
        <button className="btn btn-primary" onClick={onNewChat} style={{ marginTop: 16 }}>{t('chat.newChat')}</button>
      </div></div>
    </div>
  );

  return (
    <div className="chat-view">
      <div className="messages-container">
        {messages.map(msg => (
          <div key={msg.id} className={`message ${msg.role}`}>
            <div className="msg-avatar">{msg.role === 'user' ? '👤' : '⚡'}</div>
            <div className="msg-content" dangerouslySetInnerHTML={html(msg.content)} />
          </div>
        ))}
        {streaming && streamContent && (
          <div className="message assistant"><div className="msg-avatar">⚡</div><div className="msg-content streaming-cursor" dangerouslySetInnerHTML={html(streamContent)} /></div>
        )}
        {streaming && !streamContent && (
          <div className="message assistant"><div className="msg-avatar">⚡</div><div className="msg-content"><div className="typing-indicator"><span/><span/><span/></div></div></div>
        )}
        <div ref={messagesEndRef} />
      </div>
      <div className="input-area">
        {/* File reference chips */}
        {fileRefs.length > 0 && (
          <div className="file-refs-bar">
            {fileRefs.map(f => (
              <span key={f.path} className="file-ref-chip" title={f.path}>
                <span className="file-ref-icon">📄</span>
                <span className="file-ref-name">{f.name}</span>
                <button className="file-ref-remove" onClick={() => removeFileRef(f.path)} title="移除引用">×</button>
              </span>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, paddingLeft: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('chat.model')}:</span>
          <select value={currentModelId} onChange={handleModelChange} style={{ background: 'var(--bg-tertiary)', border: savedModels.length === 0 ? '2px solid var(--danger)' : '1px solid var(--border-color)', borderRadius: 4, color: savedModels.length === 0 ? 'var(--danger)' : 'var(--text-primary)', fontSize: 11, padding: '3px 8px', outline: 'none', maxWidth: 200 }}>
            {savedModels.length === 0 ? <option value="">⚠ {t('chat.noModels')}</option> : savedModels.map(m => <option key={m.id} value={m.id}>{m.name} ({m.modelName})</option>)}
            <option disabled>──────────</option>
            <option value="__manage__">⚙ {t('chat.manageModels')}</option>
          </select>
          {!bridgeReady && <span style={{ fontSize: 10, color: 'var(--warning)', marginLeft: 'auto' }} title={bridgeError}>{t('chat.bridgeOffline')}</span>}
        </div>
        <div className="input-box" style={{ position: 'relative' }}>
          <input type="file" accept="image/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.csv,.json,.xml,.zip,.rar,.7z" multiple style={{ display: 'none' }} ref={fileInputRef} onChange={handleFileUpload} />
          <button className="attach-btn" onClick={() => fileInputRef.current?.click()} title="上传文件 / 图片" disabled={streaming}>📎</button>
          <textarea ref={textareaRef} value={input} onChange={handleInputChange} onKeyDown={handleKeyDown} onPaste={handlePaste}
            placeholder={chatLoading ? '正在准备对话环境...' : streaming ? t('chat.thinking') : t('chat.placeholder') + (projectPath ? '  (输入 @ 引用项目文件)' : '')} rows={1} disabled={streaming || chatLoading} />
          <button className="send-btn" onClick={handleSend} disabled={!input.trim() || streaming || chatLoading}>
            {chatLoading ? <span className="input-spinner" /> : streaming ? '■' : '↑'}
          </button>
          {/* @ mention dropdown */}
          {atVisible && (
            <div className="at-mention-dropdown">
              {atResults.map((f, i) => (
                <div key={f.path} className={`at-mention-item ${i === atIndex ? 'active' : ''}`}
                  onClick={() => insertAtMention(f)} onMouseEnter={() => setAtIndex(i)}>
                  <span>{f.isDir ? '📁' : '📄'}</span>
                  <span className="at-name">{f.name}</span>
                  <span className="at-path">{f.path}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        {conversationId && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: 4 }}>
            <button className="icon-btn" onClick={async () => { if (confirm(t('chat.clearConfirm'))) { await window.hermesAPI.clearMessages(conversationId); await loadMessages(); showToast(t('chat.cleared')); } }} style={{ fontSize: '11px' }}>{t('chat.clear')}</button>
            <button className="icon-btn" onClick={async () => {
              if (!conversationId) return; const data = await window.hermesAPI.exportConversation(conversationId);
              if (data.error) return showToast(data.error, 'error');
              const text = data.messages.map(m => `[${m.role.toUpperCase()}] ${new Date(m.created_at).toLocaleString()}\n${m.content}\n`).join('\n---\n\n');
              const blob = new Blob([text], { type: 'text/plain' }); const a = document.createElement('a');
              a.href = URL.createObjectURL(blob); a.download = `${(data.conversation.title||'chat').replace(/[^a-zA-Z0-9]/g,'_')}.txt`; a.click(); URL.revokeObjectURL(a.href); showToast(t('chat.exported'));
            }} style={{ fontSize: '11px' }}>{t('chat.export')}</button>
          </div>
        )}
      </div>
    </div>
  );
}
