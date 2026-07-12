import React, { useState, useRef, useEffect } from 'react';

export default function Terminal({ projectPath }) {
  const [output, setOutput] = useState([]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const outputRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight; }, [output]);
  useEffect(() => { if (inputRef.current) inputRef.current.focus(); }, []);

  const runCmd = async (cmd) => {
    if (!cmd.trim()) return;
    setHistory(prev => [...prev, cmd]);
    setHistIdx(-1);
    setOutput(prev => [...prev, { type: 'cmd', text: `$ ${cmd}` }]);
    setRunning(true);
    try {
      const r = await window.hermesAPI.systemExec(cmd, projectPath);
      const ok = r.ok !== false;
      if (r.stdout) setOutput(prev => [...prev, { type: ok ? 'out' : 'err', text: r.stdout }]);
      if (r.stderr) setOutput(prev => [...prev, { type: 'err', text: r.stderr }]);
      if (r.error) setOutput(prev => [...prev, { type: 'err', text: r.error }]);
    } catch (e) { setOutput(prev => [...prev, { type: 'err', text: e.message }]); }
    setRunning(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') { runCmd(input); setInput(''); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); const i = Math.min(histIdx + 1, history.length - 1); setHistIdx(i); setInput(history[history.length - 1 - i] || ''); }
    if (e.key === 'ArrowDown') { e.preventDefault(); const i = Math.max(histIdx - 1, -1); setHistIdx(i); setInput(i === -1 ? '' : history[history.length - 1 - i] || ''); }
  };

  return (<div className="real-terminal">
    <div className="terminal-output" ref={outputRef}>
      {output.map((l, i) => <div key={i} className={`terminal-line ${l.type}`}>{l.text}</div>)}
      {running && <div className="terminal-line out">⏳</div>}
    </div>
    <div className="terminal-input-line">
      <span className="terminal-prompt">$</span>
      <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)}
        onKeyDown={handleKeyDown} disabled={running} placeholder="输入命令..." spellCheck={false} autoFocus />
    </div>
  </div>);
}
