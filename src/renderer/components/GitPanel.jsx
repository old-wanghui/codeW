import React, { useState, useEffect } from 'react';

const STATUS_COLORS = { modified: '#e2b714', added: '#4caf50', deleted: '#e74c3c', untracked: '#8b5cf6', renamed: '#3498db' };
const STATUS_LABELS = { modified: 'M', added: 'A', deleted: 'D', untracked: 'U', renamed: 'R' };

async function callAI(messages, settings) {
  const resp = await fetch('http://127.0.0.1:9118/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, model: settings.modelName||'gpt-4o', base_url: settings.baseUrl, api_key: settings.apiKey, temperature: 0.3, max_tokens: 256, stream: false }),
  });
  if (!resp.ok) throw new Error(`API ${resp.status}`);
  return (await resp.json()).choices?.[0]?.message?.content || '';
}

function CtxMenu({ x, y, items, onClose }) {
  useEffect(() => { const h = () => onClose(); window.addEventListener('click', h); return () => window.removeEventListener('click', h); }, []);
  return <div className="context-menu" style={{ left: x, top: y, position:'fixed', zIndex:600 }} onClick={onClose}>
    {items.map((i, n) => <div key={n} className={`context-menu-item ${i.danger?'danger':''}`}
      onClick={()=>{ i.action(); onClose(); }}>{i.label}</div>)}
  </div>;
}

export default function GitPanel({ projectPath, showToast, editorRules, projectRules }) {
  const buildPrompt = (base) => {
    let p = base || '';
    if (projectRules) p = `# 项目规则\n${projectRules}\n\n---\n${p}`;
    if (editorRules) p = `# 编辑器规则\n${editorRules}\n\n---\n${p}`;
    return p;
  };
  const [status, setStatus] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [diffText, setDiffText] = useState('');
  const [commitMsg, setCommitMsg] = useState('');
  const [settings, setSettings] = useState({});
  const [genLoading, setGenLoading] = useState(false);
  const [branchList, setBranchList] = useState('');
  const [showBranches, setShowBranches] = useState(false);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [stagedExpanded, setStagedExpanded] = useState(true);
  const [changesExpanded, setChangesExpanded] = useState(true);

  useEffect(() => { (async () => { const s = await window.hermesAPI.getAllSettings(); setSettings(s); })(); }, []);

  const refresh = async () => {
    if (!projectPath) return;
    const s = await window.hermesAPI.gitStatus(projectPath);
    if (s.error) return; setStatus(s);
    const b = await window.hermesAPI.gitBranches(projectPath);
    setBranchList(b.branches || '');
  };
  useEffect(() => { refresh(); }, [projectPath]);
  useEffect(() => { const iv = setInterval(refresh, 8000); return () => clearInterval(iv); }, [projectPath]);

  const handleFileClick = async (file, status, staged) => {
    setSelectedFile({ file, status });
    const d = await window.hermesAPI.gitDiff(projectPath, file, status, staged);
    setDiffText(d.diff || '(无差异 — 请先暂存文件)');
  };
  const handleStage = async (file) => {
    setSelectedFile(null);
    const r = await window.hermesAPI.gitStage(projectPath, file);
    if (r.error) { showToast(r.error, 'error'); return; }
    await refresh(); setStagedExpanded(true);
  };
  const handleUnstage = async (file) => {
    setSelectedFile(null);
    const r = await window.hermesAPI.gitUnstage(projectPath, file);
    if (!r.ok) { showToast(r.error || '取消暂存失败', 'error'); return; }
    await new Promise(r => setTimeout(r, 200)); // Let git sync
    await refresh(); setChangesExpanded(true);
  };
  const handleRestore = async (file) => {
    if (!confirm('放弃对 ' + file + ' 的修改？此操作不可恢复。')) return;
    setSelectedFile(null);
    const r = await window.hermesAPI.gitRestore(projectPath, file);
    if (r.error) { showToast(r.error, 'error'); return; }
    await refresh(); showToast('已还原: ' + file);
  };
  const handleCommit = async () => {
    if (!commitMsg.trim()) { showToast('请输入提交信息', 'error'); return; }
    const r = await window.hermesAPI.gitCommit(projectPath, commitMsg.trim());
    if (r.error) { showToast(r.error, 'error'); return; }
    showToast('提交成功'); setCommitMsg(''); await refresh();
  };
  const handlePush = async () => { const r = await window.hermesAPI.gitPush(projectPath); if (r.error) { showToast(r.error, 'error'); return; } showToast('推送成功'); };
  const handlePull = async () => { const r = await window.hermesAPI.gitPull(projectPath); showToast(r.output || '已是最新'); refresh(); };
  const handleSwitchBranch = async (branch) => {
    await window.hermesAPI.gitSwitchBranch(projectPath, branch.trim());
    showToast('已切换到: ' + branch.trim()); setShowBranches(false); refresh();
  };
  const handleCreateBranch = async () => {
    const name = prompt('新分支名称:');
    if (!name?.trim()) return;
    await window.hermesAPI.gitCreateBranch(projectPath, name.trim());
    showToast('已创建: ' + name.trim()); refresh();
  };
  const handleAIGenerateCommit = async () => {
    setGenLoading(true);
    try {
      const msgs = [
        { role: 'system', content: buildPrompt('生成 git 提交信息。格式: type: 简短描述。只返回提交信息。') },
        { role: 'user', content: `变更:\n${(status.files||[]).map(f=>`${f.status} ${f.file}`).join('\n')}` }
      ];
      setCommitMsg((await callAI(msgs, settings)).trim());
      showToast('已生成');
    } catch (e) { showToast('生成失败', 'error'); }
    setGenLoading(false);
  };
  const handleFileCtxMenu = (e, f) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, items: [
      f.staged ? { label: '取消暂存', action: ()=>handleUnstage(f.file) } : { label: '暂存更改', action: ()=>handleStage(f.file) },
      { label: '放弃更改', action: ()=>handleRestore(f.file), danger: true },
      { label: '复制路径', action: ()=>{ navigator.clipboard.writeText(f.file); showToast('已复制'); } },
    ]});
  };

  if (!status || !status.isRepo) return (
    <div className="git-panel"><div style={{ padding:20, color:'var(--text-muted)', fontSize:13, textAlign:'center' }}>{projectPath?'不是 Git 仓库':'未打开项目'}</div></div>
  );

  const changes = status.files || [];
  const stagedFiles = changes.filter(f => f.staged);
  const unstagedFiles = changes.filter(f => !f.staged);
  const branches = branchList.split('\n').filter(Boolean).map(b => b.replace('* ', '').trim());

  const FileRow = ({ f }) => (
    <div className={`scm-file ${selectedFile?.file===f.file?'active':''}`}
      onClick={() => handleFileClick(f.file, f.status, f.staged)}
      onContextMenu={e => handleFileCtxMenu(e, f)}>
      <span className="scm-status" style={{color:STATUS_COLORS[f.status]||'#999'}}>{STATUS_LABELS[f.status]}</span>
      <span className="scm-name">{f.file.split(/[/\\]/).pop()}</span>
      <span className="scm-folder">{f.file.includes('/')||f.file.includes('\\')?f.file.split(/[/\\]/).slice(0,-1).join('/'):''}</span>
      {(f.additions>0||f.deletions>0)&&<span className="scm-stat"><span style={{color:'#4caf50'}}>+{f.additions}</span> <span style={{color:'#e74c3c'}}>-{f.deletions}</span></span>}
      <div className="scm-actions">
        {f.staged
          ? <button className="scm-btn" onClick={e=>{e.stopPropagation();handleUnstage(f.file);}} title="取消暂存">−</button>
          : <><button className="scm-btn" onClick={e=>{e.stopPropagation();handleStage(f.file);}} title="暂存">+</button>
             <button className="scm-btn danger" onClick={e=>{e.stopPropagation();handleRestore(f.file);}} title="放弃">↺</button></>}
      </div>
    </div>
  );

  return (<div className="git-panel">
    {/* Header: branch + actions */}
    <div className="scm-header">
      <div className="scm-branch" onClick={()=>setShowBranches(!showBranches)}>
        ⎇ <strong>{status.branch}</strong> ▾
      </div>
      <div className="scm-header-actions">
        <button className="scm-header-btn" onClick={handlePull} title="拉取">⬇</button>
        <button className="scm-header-btn" onClick={handlePush} title="推送">⬆</button>
        <button className="scm-header-btn" onClick={refresh} title="刷新">↻</button>
        <button className="scm-header-btn" onClick={()=>setCtxMenu({x:0,y:0,items:[
          {label:'暂存所有',action:()=>{changes.forEach(f=>handleStage(f.file));refresh();}},
          {label:'新建分支',action:handleCreateBranch},
        ]})} title="更多">⋯</button>
      </div>
    </div>

    {showBranches && (
      <div className="git-branch-dropdown">
        {branches.map(b => (
          <div key={b} className={`git-branch-item ${b===status.branch?'active':''}`} onClick={()=>handleSwitchBranch(b)}>
            {b===status.branch?'● ':''}{b}
          </div>
        ))}
      </div>
    )}

    {ctxMenu && <CtxMenu {...ctxMenu} onClose={()=>setCtxMenu(null)} />}

    {/* Commit area */}
    <div className="scm-commit">
      <textarea value={commitMsg} onChange={e=>setCommitMsg(e.target.value)}
        placeholder="提交信息 (Ctrl+Enter 提交)" rows={2}
        onKeyDown={e=>{ if(e.key==='Enter'&&e.ctrlKey){e.preventDefault();handleCommit();} }} />
      <div className="scm-commit-actions">
        <button className="btn btn-secondary btn-sm" onClick={handleAIGenerateCommit} disabled={genLoading||changes.length===0}>
          {genLoading?'⏳':'🤖'} AI</button>
        <button className="btn btn-primary btn-sm" onClick={handleCommit} disabled={!commitMsg.trim()}>✓ 提交</button>
      </div>
    </div>

    {/* Staged Changes */}
    {stagedFiles.length > 0 && <>
      <div className="scm-section" onClick={()=>setStagedExpanded(!stagedExpanded)}>
        <span className="scm-arrow">{stagedExpanded?'▾':'▸'}</span> 已暂存的更改 ({stagedFiles.length})
      </div>
      {stagedExpanded && stagedFiles.map(f => <FileRow key={f.file} f={f} />)}
    </>}

    {/* Changes */}
    <div className="scm-section" onClick={()=>setChangesExpanded(!changesExpanded)}>
      <span className="scm-arrow">{changesExpanded?'▾':'▸'}</span> 更改 ({unstagedFiles.length})
    </div>
    {changesExpanded && unstagedFiles.map(f => <FileRow key={f.file} f={f} />)}
    {changes.length===0 && <div style={{padding:'12px 0',color:'var(--text-muted)',fontSize:12,textAlign:'center'}}>无更改</div>}

    {/* Diff */}
    {selectedFile && (
      <div className="git-diff-view">
        <div className="git-diff-header">
          <span>{selectedFile.file.split(/[/\\]/).pop()}</span>
          <button onClick={()=>setSelectedFile(null)}>✕</button>
        </div>
        <pre className="git-diff-content">{diffText}</pre>
      </div>
    )}
  </div>);
}
