import React from 'react';

export default function Sidebar({ open, conversations, activeConvId, onNewChat, onSelectConv, onDeleteConv, onRenameConv, onPinConv, onOpenSettings, t, apiReady, width }) {
  return (
    <div className={`sidebar ${open ? '' : 'collapsed'}`} style={open ? { width, minWidth: width } : {}}>
      <div className="sidebar-header">
        <div className="logo-icon">⚡</div>
        <span className="logo">codeW</span>
      </div>
      <button className="new-chat-btn" onClick={onNewChat} style={apiReady ? {} : { opacity: 0.5, cursor: 'not-allowed' }}>
        <span>+</span> {t('sidebar.newChat')}
      </button>
      <div className="conversation-list">
        {conversations.map(conv => (
          <div key={conv.id} className={`conv-item ${conv.id === activeConvId ? 'active' : ''}`}
            onClick={() => onSelectConv(conv.id)}>
            {conv.pinned ? <span className="conv-pin">📌</span> : <span>💬</span>}
            <span className="conv-title">{conv.title}</span>
            <div className="conv-actions">
              <button className="icon-btn" onClick={e => { e.stopPropagation(); const n = prompt(t('sidebar.renamePrompt'), conv.title); if (n?.trim()) onRenameConv(conv.id, n.trim()); }}
                title={t('sidebar.rename')}>✏</button>
              <button className="icon-btn" onClick={e => { e.stopPropagation(); onPinConv(conv.id, !conv.pinned); }}
                title={conv.pinned ? t('sidebar.unpin') : t('sidebar.pin')}>
                {conv.pinned ? '📌' : '📍'}
              </button>
              <button className="icon-btn danger" onClick={e => { e.stopPropagation(); if (confirm(t('sidebar.deleteConfirm', { title: conv.title }))) onDeleteConv(conv.id); }}
                title={t('sidebar.delete')}>🗑</button>
            </div>
          </div>
        ))}
        {conversations.length === 0 && (
          <div style={{ padding: '20px 16px', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', whiteSpace: 'pre-line' }}>
            {t('sidebar.noConversations')}
          </div>
        )}
      </div>
      <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border-color)' }}>
        <button className="btn btn-secondary" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}
          onClick={onOpenSettings}>{t('sidebar.settings')}</button>
      </div>
    </div>
  );
}
