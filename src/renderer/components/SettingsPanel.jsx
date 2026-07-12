import React, { useState, useEffect } from 'react';

const Tooltip = ({ text }) => {
  const [show, setShow] = useState(false);
  return (
    <span style={{ position: 'relative', display: 'inline-flex', marginLeft: 6, cursor: 'help' }}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 16, height: 16, borderRadius: '50%', background: 'var(--bg-hover)', color: 'var(--text-muted)', fontSize: 10, fontWeight: 700 }}>?</span>
      {show && (
        <span style={{ position: 'absolute', bottom: '120%', left: '50%', transform: 'translateX(-50%)', background: 'var(--bg-active)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: 6, padding: '8px 12px', fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-line', minWidth: 280, maxWidth: 380, zIndex: 1000, boxShadow: '0 4px 16px rgba(0,0,0,0.5)', pointerEvents: 'none' }}>
          {text}
        </span>
      )}
    </span>
  );
};

// Simple UUID generator (crypto.randomUUID not available in all contexts)
const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export default function SettingsPanel({ settings, onSave, onClose, showToast, t }) {
  const [activeTab, setActiveTab] = useState('model');
  const [form, setForm] = useState({ ...settings });
  const [permissions, setPermissions] = useState([]);
  const [savedModels, setSavedModels] = useState([]);
  const [editingModel, setEditingModel] = useState(null); // null | model object
  const [modelFormName, setModelFormName] = useState('');

  useEffect(() => { setForm({ ...settings }); }, [settings]);
  useEffect(() => { (async () => setPermissions(await window.hermesAPI.listPermissions()))(); }, []);

  // Load saved models from settings
  useEffect(() => {
    try {
      const raw = settings.savedModels || '[]';
      setSavedModels(JSON.parse(raw));
    } catch { setSavedModels([]); }
  }, [settings]);

  const h = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = () => { onSave(form); onClose(); };

  const handleTogglePerm = async (perm) => {
    const u = await window.hermesAPI.updatePermission(perm.id, !perm.granted);
    setPermissions(p => p.map(x => x.id === perm.id ? u : x));
    showToast(`${perm.name}: ${u.granted ? t('settings.permissions.granted') : t('settings.permissions.denied')}`);
  };

  const getPermIcon = (cat) => ({ system: '💻', hardware: '📷', network: '🌐' }[cat] || '📋');

  const presets = [
    { name: t('presetNames.OpenAI GPT-4o'), baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o' },
    { name: t('presetNames.DeepSeek V3'), baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { name: t('presetNames.Qwen Max'), baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-max' },
    { name: t('presetNames.Claude (OpenRouter)'), baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4' },
  ];

  // ── Saved model management ──
  const saveCurrentAsModel = () => {
    const name = modelFormName.trim();
    if (!name) { showToast(t('settings.model.modelNameRequired'), 'error'); return; }
    const newModel = {
      id: genId(),
      name,
      baseUrl: form.baseUrl || '',
      apiKey: form.apiKey || '',
      modelName: form.modelName || '',
    };
    const updated = [...savedModels.filter(m => m.id !== (editingModel?.id)), newModel];
    setSavedModels(updated);
    setForm(p => ({ ...p, savedModels: JSON.stringify(updated) }));
    setEditingModel(null);
    setModelFormName('');
    showToast(`✅ ${name} ${editingModel ? '已更新' : '已保存'}`);
  };

  const editSavedModel = (model) => {
    setEditingModel(model);
    setModelFormName(model.name);
    h('baseUrl', model.baseUrl);
    h('apiKey', model.apiKey);
    h('modelName', model.modelName);
  };

  const deleteSavedModel = (model) => {
    if (!confirm(t('settings.model.deleteModelConfirm').replace('{name}', model.name))) return;
    const updated = savedModels.filter(m => m.id !== model.id);
    setSavedModels(updated);
    setForm(p => ({ ...p, savedModels: JSON.stringify(updated) }));
    if (editingModel?.id === model.id) { setEditingModel(null); setModelFormName(''); }
    showToast(`已删除: ${model.name}`);
  };

  const selectSavedModel = (model) => {
    h('baseUrl', model.baseUrl);
    h('apiKey', model.apiKey);
    h('modelName', model.modelName);
    showToast(`已切换到: ${model.name}`);
  };

  const renderTab = () => {
    switch (activeTab) {
      case 'model': return (
        <div>
          {/* API Config */}
          <div className="settings-section">
            <h4>{t('settings.model.apiConfig')}</h4>
            <div className="form-group"><label>{t('settings.model.baseUrl')}<Tooltip text={t('settings.model.baseUrlTooltip')} /></label>
              <input value={form.baseUrl||''} onChange={e=>h('baseUrl',e.target.value)} placeholder="https://api.openai.com/v1"/>
              <div className="form-hint">{t('settings.model.baseUrlHint')}</div></div>
            <div className="form-group"><label>{t('settings.model.apiKey')}<Tooltip text={t('settings.model.apiKeyTooltip')} /></label>
              <input type="password" value={form.apiKey||''} onChange={e=>h('apiKey',e.target.value)} placeholder="sk-..."/>
              <div className="form-hint">{t('settings.model.apiKeyHint')}</div></div>
            <div className="form-group"><label>{t('settings.model.modelName')}<Tooltip text={t('settings.model.modelNameTooltip')} /></label>
              <input value={form.modelName||''} onChange={e=>h('modelName',e.target.value)} placeholder="gpt-4o"/>
              <div className="form-hint">{t('settings.model.modelNameHint')}</div></div>
          </div>
          {/* Params */}
          <div className="settings-section">
            <h4>{t('settings.model.modelParams')}</h4>
            <div className="form-row">
              <div className="form-group"><label>{t('settings.model.temperature')} ({form.temperature||'0.7'})<Tooltip text={t('settings.model.temperatureTooltip')} /></label>
                <input type="range" min="0" max="2" step="0.1" value={form.temperature||'0.7'} onChange={e=>h('temperature',e.target.value)} style={{width:'100%'}}/></div>
              <div className="form-group"><label>{t('settings.model.maxTokens')}<Tooltip text={t('settings.model.maxTokensTooltip')} /></label>
                <input type="number" value={form.maxTokens||'4096'} onChange={e=>h('maxTokens',e.target.value)} min="256" max="128000" step="256"/></div>
            </div>
          </div>
          {/* System Prompt */}
          <div className="settings-section">
            <h4>{t('settings.model.systemPrompt')}<Tooltip text={t('settings.model.systemPromptTooltip')} /></h4>
            <div className="form-group"><textarea value={form.systemPrompt||''} onChange={e=>h('systemPrompt',e.target.value)} rows={4}/></div>
          </div>
          {/* Presets */}
          <div className="settings-section">
            <h4>{t('settings.model.presets')}<Tooltip text={t('settings.model.presetsTooltip')} /></h4>
            <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
              {presets.map(p=>(
                <button key={p.name} className="btn btn-secondary btn-sm" onClick={()=>{h('baseUrl',p.baseUrl);h('modelName',p.model);showToast(p.name);}}>{p.name}</button>
              ))}
            </div>
          </div>
          {/* Saved Models */}
          <div className="settings-section">
            <h4>{t('settings.model.savedModels')}<Tooltip text={t('settings.model.savedModelsTooltip')} /></h4>
            {/* Save current config form */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
              <input
                value={modelFormName}
                onChange={e => setModelFormName(e.target.value)}
                placeholder={t('settings.model.modelNamePlaceholder')}
                style={{
                  flex: 1, fontSize: 13,
                  padding: '8px 12px', background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm, 6px)',
                  color: 'var(--text-primary)', fontFamily: 'var(--font-sans)',
                  outline: 'none',
                }}
                onFocus={e => e.target.style.borderColor = 'var(--accent-primary)'}
                onBlur={e => e.target.style.borderColor = 'var(--border-color)'}
              />
              <button className="btn btn-primary btn-sm" onClick={saveCurrentAsModel}>
                {editingModel ? '✏️ 更新' : t('settings.model.saveCurrent')}
              </button>
              {editingModel && (
                <button className="btn btn-secondary btn-sm" onClick={() => { setEditingModel(null); setModelFormName(''); }}>
                  取消
                </button>
              )}
            </div>
            {/* Saved models list */}
            {savedModels.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('settings.model.noSavedModels')}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {savedModels.map(model => (
                  <div key={model.id} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '10px 12px', background: 'var(--bg-tertiary)',
                    borderRadius: 6, border: '1px solid var(--border-color)',
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
                        {model.name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {model.modelName} @ {model.baseUrl}
                      </div>
                    </div>
                    <button className="btn btn-secondary btn-sm" onClick={() => selectSavedModel(model)}
                      style={{ fontSize: 11 }} title="应用此配置">
                      ✓ 应用
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => editSavedModel(model)}
                      style={{ fontSize: 11 }} title={t('settings.model.editModel')}>
                      ✏️
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => deleteSavedModel(model)}
                      style={{ fontSize: 11 }} title={t('settings.model.deleteModel')}>
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );

      case 'general': return (
        <div>
          <div className="settings-section">
            <h4>{t('settings.general.convLimit')}</h4>
            <div className="form-group"><label>{t('settings.general.maxConversations')}<Tooltip text={t('settings.general.maxConversationsTooltip')} /></label>
              <input type="number" value={form.maxConversations||'99'} onChange={e=>h('maxConversations',e.target.value)} min="1" max="999" step="1"/></div>
          </div>
          <div className="settings-section">
            <h4>{t('settings.general.appearance')}</h4>
            <div className="form-group"><label>{t('settings.general.language')}<Tooltip text={t('settings.general.languageTooltip')} /></label>
              <select value={form.language||'zh'} onChange={e=>h('language',e.target.value)}>
                <option value="zh">中文</option><option value="en">English</option>
              </select></div>
          </div>
          <div className="settings-section">
            <h4>{t('settings.general.dataMgmt')}</h4>
            <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
              <button className="btn btn-secondary btn-sm" onClick={async()=>{const list=await window.hermesAPI.listConversations();for(const c of list)await window.hermesAPI.deleteConversation(c.id);showToast(t('settings.general.clearedAll'));}}>
                {t('settings.general.clearAll')}
              </button>
              <button className="btn btn-danger btn-sm" onClick={async()=>{if(confirm(t('settings.general.factoryResetConfirm'))){const list=await window.hermesAPI.listConversations();for(const c of list)await window.hermesAPI.deleteConversation(c.id);await window.hermesAPI.setAllSettings({maxConversations:'99',modelName:'gpt-4o',apiKey:'',baseUrl:'https://api.openai.com/v1',temperature:'0.7',maxTokens:'4096',systemPrompt:'You are Hermes, an AI assistant.',language:form.language||'zh'});showToast(t('settings.general.resetDone'));onClose();}}}>
                {t('settings.general.factoryReset')}
              </button>
            </div>
          </div>
        </div>
      );

      case 'permissions': return (
        <div>
          <div className="settings-section">
            <h4>{t('settings.permissions.title')}</h4>
            <p style={{fontSize:'13px',color:'var(--text-secondary)',marginBottom:'16px',lineHeight:1.6}}>{t('settings.permissions.desc')}</p>
            <div style={{display:'flex',gap:'8px',marginBottom:'16px'}}>
              <button className="btn btn-primary btn-sm" onClick={async()=>{const u=await window.hermesAPI.grantAllPermissions();setPermissions(u);showToast(t('toast.allGranted'));}}>{t('settings.permissions.grantAll')}</button>
              <button className="btn btn-secondary btn-sm" onClick={async()=>{const u=await window.hermesAPI.revokeAllPermissions();setPermissions(u);showToast(t('toast.allRevoked'));}}>{t('settings.permissions.revokeAll')}</button>
            </div>
          </div>
          <div className="permission-grid">
            {permissions.map(perm=>(
              <div key={perm.id} className={`permission-card ${perm.granted?'granted':''}`} onClick={()=>handleTogglePerm(perm)}>
                <div className="perm-icon">{getPermIcon(perm.category)}</div>
                <div className="perm-info">
                  <div className="perm-name">{perm.name}</div>
                  <div className="perm-desc">{perm.description}</div>
                  <span className={`perm-badge ${perm.granted?'granted':'denied'}`}>
                    {perm.granted ? `✓ ${t('settings.permissions.granted')}` : `✗ ${t('settings.permissions.denied')}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="settings-section" style={{marginTop:'20px'}}>
            <h4>{t('settings.permissions.stats')}</h4>
            <div style={{fontSize:'13px',color:'var(--text-secondary)'}}>
              <div>{t('settings.permissions.granted')}: {permissions.filter(p=>p.granted).length} / {permissions.length}</div>
              <div>{t('settings.permissions.denied')}: {permissions.filter(p=>!p.granted).length} / {permissions.length}</div>
            </div>
          </div>
        </div>
      );

      case 'about': return (
        <div>
          <div className="settings-section">
            <h4>{t('settings.about.title')}</h4>
            <div style={{fontSize:'13px',color:'var(--text-secondary)',lineHeight:1.8}}>
              <p><strong>{t('settings.about.version')}:</strong> 1.0.0</p>
              <p><strong>{t('settings.about.builtWith')}:</strong> Electron + React + Vite</p>
              <p><strong>{t('settings.about.database')}:</strong> SQLite（仅本地存储）</p>
              <p><strong>{t('settings.about.aiBackend')}:</strong> Hermes Agent v0.18.2 + Python 3.11</p>
              <br/>
              <p>{t('settings.about.description')}</p>
              <br/>
              <p><strong>{t('settings.about.features')}:</strong></p>
              <ul style={{paddingLeft:'20px'}}>
                {t('settings.about.featuresList').map((f,i)=><li key={i}>{f}</li>)}
              </ul>
              <br/>
              <p><strong>{t('settings.about.providers')}:</strong></p>
              <p>{t('settings.about.providersDesc')}</p>
            </div>
          </div>
          <div className="settings-section">
            <h4>{t('settings.about.copyright')}</h4>
            <div style={{fontSize:'13px',color:'var(--text-secondary)',lineHeight:1.8}}>
              <p><strong>{t('settings.about.author')}:</strong> keven_wanghui</p>
              <p><strong>{t('settings.about.email')}:</strong> keven_wanghui@outlook.com</p>
              <p><strong>{t('settings.about.license')}:</strong> MIT</p>
              <p style={{marginTop:'8px',color:'var(--text-muted)'}}>© 2026 keven_wanghui. All rights reserved.</p>
            </div>
          </div>
        </div>
      );
      default: return null;
    }
  };

  const tabs = ['model','general','permissions','about'];

  return (
    <div className="settings-overlay">
      <div className="settings-panel">
        <div className="settings-header">
          <h3>{t('settings.title')}</h3>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="settings-tabs">
          {tabs.map(id=>(<div key={id} className={`settings-tab ${activeTab===id?'active':''}`} onClick={()=>setActiveTab(id)}>{t(`settings.tabs.${id}`)}</div>))}
        </div>
        <div className="settings-content">{renderTab()}</div>
        <div className="settings-footer">
          <button className="btn btn-secondary" onClick={onClose}>{t('settings.cancel')}</button>
          <button className="btn btn-primary" onClick={handleSave}>{t('settings.save')}</button>
        </div>
      </div>
    </div>
  );
}
