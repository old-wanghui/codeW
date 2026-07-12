import React, { useEffect, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

loader.config({ monaco });

// ── 5 Chinese-named custom themes ──
const THEMES = [
  {
    id: 'moonlight', name: '月光蓝',
    base: 'vs-dark',
    colors: { 'editor.background': '#1e2030', 'editor.foreground': '#c8d3f5', 'editor.lineHighlightBackground': '#2a2d3e', 'editor.selectionBackground': '#3d4f7a', 'editorCursor.foreground': '#82aaff', 'editorLineNumber.foreground': '#444a73' },
    rules: [
      { token: 'comment', foreground: '636da6', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c099ff' },
      { token: 'string', foreground: 'c3e88d' },
      { token: 'number', foreground: 'ffc777' },
      { token: 'type', foreground: '82aaff' },
      { token: 'function', foreground: '65bcff' },
      { token: 'variable', foreground: 'c8d3f5' },
    ]
  },
  {
    id: 'sunset', name: '日落橙',
    base: 'vs-dark',
    colors: { 'editor.background': '#1f1a18', 'editor.foreground': '#e8d5c4', 'editor.lineHighlightBackground': '#2c2420', 'editor.selectionBackground': '#5a3d30', 'editorCursor.foreground': '#f0a060', 'editorLineNumber.foreground': '#5a4030' },
    rules: [
      { token: 'comment', foreground: '8a7060', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'f0a060' },
      { token: 'string', foreground: 'b8d888' },
      { token: 'number', foreground: 'e8b870' },
      { token: 'type', foreground: 'f0c090' },
      { token: 'function', foreground: 'e8a040' },
      { token: 'variable', foreground: 'e8d5c4' },
    ]
  },
  {
    id: 'forest', name: '森林绿',
    base: 'vs-dark',
    colors: { 'editor.background': '#1a1f1c', 'editor.foreground': '#c8d6c0', 'editor.lineHighlightBackground': '#242c26', 'editor.selectionBackground': '#3a5a3a', 'editorCursor.foreground': '#70c070', 'editorLineNumber.foreground': '#446044' },
    rules: [
      { token: 'comment', foreground: '5a7050', fontStyle: 'italic' },
      { token: 'keyword', foreground: '70c070' },
      { token: 'string', foreground: 'a0d090' },
      { token: 'number', foreground: 'c0d880' },
      { token: 'type', foreground: '80d080' },
      { token: 'function', foreground: '60b060' },
      { token: 'variable', foreground: 'c8d6c0' },
    ]
  },
  {
    id: 'mono', name: '极简灰',
    base: 'vs',
    colors: { 'editor.background': '#f5f5f5', 'editor.foreground': '#333333', 'editor.lineHighlightBackground': '#e8e8e8', 'editor.selectionBackground': '#d0d0d0', 'editorCursor.foreground': '#000000', 'editorLineNumber.foreground': '#aaaaaa' },
    rules: [
      { token: 'comment', foreground: '999999', fontStyle: 'italic' },
      { token: 'keyword', foreground: '000000', fontStyle: 'bold' },
      { token: 'string', foreground: '666666' },
      { token: 'number', foreground: '444444' },
      { token: 'type', foreground: '555555' },
      { token: 'function', foreground: '333333' },
      { token: 'variable', foreground: '333333' },
    ]
  },
  {
    id: 'cyber', name: '赛博紫',
    base: 'hc-black',
    colors: { 'editor.background': '#0a0014', 'editor.foreground': '#e0d0ff', 'editor.lineHighlightBackground': '#1a0030', 'editor.selectionBackground': '#4a0080', 'editorCursor.foreground': '#ff00ff', 'editorLineNumber.foreground': '#603080' },
    rules: [
      { token: 'comment', foreground: '603080', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff40ff', fontStyle: 'bold' },
      { token: 'string', foreground: '00ff88' },
      { token: 'number', foreground: 'ff80ff' },
      { token: 'type', foreground: 'c040ff' },
      { token: 'function', foreground: 'ff60ff' },
      { token: 'variable', foreground: 'e0d0ff' },
    ]
  },
];

// Theme JSON export helper
export function getThemesJSON() { return JSON.stringify(THEMES.map(t => ({ id: t.id, name: t.name, base: t.base, colors: t.colors, rules: t.rules })), null, 2); }

let themesRegistered = false;
function registerThemes(m) {
  if (themesRegistered) return;
  themesRegistered = true;
  for (const t of THEMES) {
    m.editor.defineTheme(t.id, { base: t.base, inherit: true, rules: t.rules.map(r => ({ ...r })), colors: t.colors });
  }
}

const LANG_MAP = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  py: 'python', pyi: 'python',
  html: 'html', css: 'css', scss: 'scss', less: 'less',
  json: 'json', jsonc: 'json', md: 'markdown', mdx: 'markdown',
  yml: 'yaml', yaml: 'yaml', toml: 'toml', xml: 'xml', sql: 'sql',
  sh: 'shell', bash: 'shell', bat: 'bat', ps1: 'powershell',
  c: 'c', h: 'c', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp',
  java: 'java', go: 'go', rs: 'rust', rb: 'ruby',
  php: 'php', swift: 'swift', kt: 'kotlin',
};

function getLanguage(filePath) {
  if (!filePath) return 'plaintext';
  const name = filePath.split(/[/\\]/).pop().toLowerCase();
  if (name === 'dockerfile') return 'dockerfile';
  if (name === 'makefile') return 'makefile';
  const ext = name.includes('.') ? name.split('.').pop() : '';
  return LANG_MAP[ext] || 'plaintext';
}

export default function CodeViewer({ filePath, content, onChange, readOnly }) {
  const [code, setCode] = useState(content || '');
  const [theme, setTheme] = useState(() => localStorage.getItem('codew-editor-theme') || 'moonlight');

  useEffect(() => { setCode(content || ''); }, [content, filePath]);

  return (
    <div className="code-viewer">
      <div className="code-viewer-toolbar">
        <span className="code-viewer-path" title={filePath}>{filePath ? filePath.split(/[/\\]/).pop() : '未打开'}</span>
        <select
          value={theme}
          onChange={e => { setTheme(e.target.value); localStorage.setItem('codew-editor-theme', e.target.value); }}
          style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: 4, color: 'var(--text-primary)', fontSize: 10, padding: '2px 6px', outline: 'none' }}
        >
          {THEMES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <Editor
        height="100%"
        language={getLanguage(filePath)}
        value={code}
        onChange={(v) => { setCode(v || ''); if (onChange) onChange(v || ''); }}
        theme={theme}
        onMount={(editor, m) => registerThemes(m)}
        beforeMount={(m) => registerThemes(m)}
        options={{
          readOnly: readOnly || false,
          minimap: { enabled: false },
          fontSize: 12,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          tabSize: 2,
          automaticLayout: true,
          padding: { top: 6 },
          renderLineHighlight: 'line',
          cursorBlinking: 'smooth',
          smoothScrolling: true,
          bracketPairColorization: { enabled: true },
        }}
      />
    </div>
  );
}
