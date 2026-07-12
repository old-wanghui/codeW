import React, { useState, useEffect } from 'react';

const FILE_ICONS = {
  js: '🟨', jsx: '🟨', ts: '🟦', tsx: '🟦', py: '🐍', html: '🌐', css: '🎨', scss: '🎨', json: '📋', yml: '⚙', yaml: '⚙', toml: '⚙', md: '📝', txt: '📄',
  svg: '🖼', png: '🖼', jpg: '🖼', xml: '📰', sql: '🗄', sh: '💻', bash: '💻', bat: '💻', ps1: '💻', c: '⚙', cpp: '⚙', java: '☕', go: '🔵', rs: '🦀', rb: '💎',
  php: '🐘', swift: '🍎', dockerfile: '🐳', env: '🔒', pdf: '📕', doc: '📘', docx: '📘', xls: '📗',
};

function getFileIcon(name, isDir) {
  if (isDir) return '📁';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return FILE_ICONS[ext] || FILE_ICONS[name.toLowerCase()] || '📄';
}
function getGitStyle(name, gitMap) {
  const status = gitMap?.[name]; if (!status) return {};
  const colors = { modified: '#e2b714', added: '#4caf50', deleted: '#e74c3c', untracked: '#8b5cf6' };
  return { color: colors[status] };
}

function TreeNode({ entry, depth, onSelectFile, activePath, gitMap, onContextMenu }) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState(null);
  const isDir = entry.isDirectory;

  const handleClick = async () => {
    if (isDir) { if (!expanded && !children) { const kids = await loadDir(entry.path); setChildren(kids); } setExpanded(!expanded); }
    else onSelectFile(entry.path);
  };

  return (<div>
    <div className={`file-tree-item ${entry.path===activePath?'active':''}`} style={{ paddingLeft: 12+depth*16+'px' }}
      onClick={handleClick} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); if(onContextMenu) onContextMenu(e, entry); }}>
      <span className="file-icon">{isDir?(expanded?'📂':'📁'):getFileIcon(entry.name,false)}</span>
      <span className="file-name" style={!isDir?getGitStyle(entry.name,gitMap):{}}>{entry.name}</span>
    </div>
    {isDir && expanded && children && children.map(c => <TreeNode key={c.path} entry={c} depth={depth+1} onSelectFile={onSelectFile} activePath={activePath} gitMap={gitMap} onContextMenu={onContextMenu} />)}
  </div>);
}

async function loadDir(dirPath) {
  const entries = await window.hermesAPI.listDir(dirPath);
  if (entries.error) return [];
  return entries.filter(e => !e.name.startsWith('.') && e.name!=='node_modules' && e.name!=='__pycache__' && e.name!=='.git')
    .sort((a,b) => a.isDirectory!==b.isDirectory ? (a.isDirectory?-1:1) : a.name.localeCompare(b.name));
}

export default function FileTree({ rootPath, onSelectFile, activePath, gitFiles, onContextMenu }) {
  const [tree, setTree] = useState([]);
  useEffect(() => { if (rootPath) loadDir(rootPath).then(setTree); else setTree([]); }, [rootPath]);

  return (<div className="file-tree">
    <div className="file-tree-header"><span className="file-tree-title">📁 {rootPath?rootPath.split(/[/\\]/).pop()||rootPath:'项目'}</span></div>
    <div className="file-tree-body">
      {tree.map(e => <TreeNode key={e.path} entry={e} depth={0} onSelectFile={onSelectFile} activePath={activePath} gitMap={gitFiles||{}} onContextMenu={onContextMenu} />)}
      {tree.length===0 && rootPath && <div style={{padding:16,color:'var(--text-muted)',fontSize:12,textAlign:'center'}}>空文件夹</div>}
    </div>
  </div>);
}
