import React, { useCallback, useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  LayoutDashboard,
  Menu,
  PenLine,
  Search,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import { api, type ClientConfigResponse } from './lib/api';
import type { CreatorProfile, NoteDraft } from '../shared/types';
import { OverviewView } from './components/OverviewView';
import { CreatorsView } from './components/CreatorsView';
import { WriterView } from './components/WriterView';
import { VisualPublishView } from './components/VisualPublishView';
import { SettingsView } from './components/SettingsView';

type NavTab = 'overview' | 'creators' | 'writer' | 'visual' | 'settings';

export const App: React.FC = () => {
  const [nav, setNav] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [config, setConfig] = useState<ClientConfigResponse | null>(null);
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [drafts, setDrafts] = useState<NoteDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCreatorId, setSelectedCreatorId] = useState<string | null>(null);
  const [writerCreatorId, setWriterCreatorId] = useState<string | null>(null);
  const [writerResetNonce, setWriterResetNonce] = useState(0);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, crs, drs] = await Promise.all([
        api.getConfig(),
        api.getCreators(),
        api.getDrafts(),
      ]);
      setConfig(cfg);
      setCreators(crs);
      setDrafts(drs);
      setSelectedCreatorId((prev) => prev || crs[0]?.id || null);
      setActiveDraftId((prev) => prev || drs[0]?.id || null);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '无法连接本地工作台后端服务');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const navigate = (target: NavTab) => {
    setNav(target);
    setMobileMenuOpen(false);
  };

  const handleStartWriting = (creatorId: string) => {
    if (creatorId) setWriterCreatorId(creatorId);
    setActiveDraftId(null);
    setWriterResetNonce((n) => n + 1);
    navigate('writer');
  };

  const handleSelectCreatorAndInspect = (creatorId: string) => {
    setSelectedCreatorId(creatorId);
    navigate('creators');
  };

  const handleOpenDraftVisual = (draftId: string) => {
    setActiveDraftId(draftId);
    navigate('visual');
  };

  const textReady = Boolean(config?.text.hasKey);
  const imageReady = Boolean(config?.image.hasKey);

  const formatProviderShort = (p?: string) => {
    if (p === 'agy-cli') return '本地订阅 (Gemini/Claude)';
    if (p === 'codex-cli') return '本地订阅 (ChatGPT)';
    if (p === 'openai') return 'OpenAI API';
    return 'Gemini API';
  };

  return (
    <div className="app-shell">
      {/* Product Brand Header (Top Left of Framed Sheet L-chrome) */}
      <div className="app-brand">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#D92D47" />
          <path
            d="M7.5 16.5V7.5H12.4C14.1 7.5 15.2 8.4 15.2 9.9C15.2 11 14.5 11.8 13.4 12.1L15.6 16.5H13.3L11.4 12.5H9.6V16.5H7.5ZM9.6 10.9H12.1C12.8 10.9 13.2 10.5 13.2 9.9C13.2 9.3 12.8 9 12.1 9H9.6V10.9Z"
            fill="#FFFFFF"
          />
          <circle cx="17.2" cy="7.2" r="1.4" fill="#FFFFFF" />
        </svg>
        <span className="brand-title">RedMuse</span>
        <span className="brand-scope">小红书工作台</span>
      </div>

      {/* Top Bar (48px on tinted chrome ground, no border rule) */}
      <header className="app-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <button
            type="button"
            className="btn mobile-menu-btn"
            aria-label={mobileMenuOpen ? '关闭菜单' : '打开菜单'}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>

          <div className="topbar-search">
            <Search size={14} className="topbar-search-icon" />
            <input
              type="text"
              placeholder="搜索对标博主昵称或赛道..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (nav !== 'creators' && e.target.value.trim()) {
                  setNav('creators');
                }
              }}
            />
          </div>
        </div>

        <div className="topbar-status">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 30, fontSize: 12 }}
            onClick={() => navigate('settings')}
          >
            <span className={`status-dot ${textReady ? 'online' : 'warn'}`} />
            文本：{formatProviderShort(config?.text.provider)}
          </button>
          <button
            type="button"
            className="btn btn-ghost topbar-status-secondary"
            style={{ height: 30, fontSize: 12 }}
            onClick={() => navigate('settings')}
          >
            <span className={`status-dot ${imageReady ? 'online' : 'warn'}`} />
            生图：{config?.image.provider === 'agy-cli' ? 'Nano Banana 本地订阅' : formatProviderShort(config?.image.provider)}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside className={`app-sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="nav-group-label">创作流水线</div>
        <button
          type="button"
          className={`nav-item ${nav === 'overview' ? 'active' : ''}`}
          onClick={() => navigate('overview')}
        >
          <LayoutDashboard size={16} />
          <span>创作总览</span>
        </button>
        <button
          type="button"
          className={`nav-item ${nav === 'creators' ? 'active' : ''}`}
          onClick={() => navigate('creators')}
        >
          <Users size={16} />
          <span>对标博主库</span>
          <span className="nav-count">{creators.length}</span>
        </button>
        <button
          type="button"
          className={`nav-item ${nav === 'writer' ? 'active' : ''}`}
          onClick={() => navigate('writer')}
        >
          <PenLine size={16} />
          <span>原创仿写</span>
          <span className="nav-count">{drafts.length}</span>
        </button>
        <button
          type="button"
          className={`nav-item ${nav === 'visual' ? 'active' : ''}`}
          onClick={() => navigate('visual')}
        >
          <ImageIcon size={16} />
          <span>配图与发布</span>
        </button>

        <div className="nav-group-label">引擎与通道</div>
        <button
          type="button"
          className={`nav-item ${nav === 'settings' ? 'active' : ''}`}
          onClick={() => navigate('settings')}
        >
          <Settings2 size={16} />
          <span>模型与配置</span>
        </button>

        <div className="sidebar-footer">
          <div className="engine-summary-row">
            <span>文本</span>
            <span className="engine-summary-val">{config?.text.model || '未配置'}</span>
          </div>
          <div className="engine-summary-row">
            <span>生图</span>
            <span className="engine-summary-val">{config?.image.model || '未配置'}</span>
          </div>
        </div>
      </aside>

      {/* Main White Inset Sheet */}
      <main className="app-sheet">
        {loadError && (
          <div className="notice-box notice-negative">
            后端服务连接异常：{loadError}
          </div>
        )}

        {loading ? (
          <div style={{ padding: '32px 0', color: 'var(--muted)' }}>正在加载本地工作台数据...</div>
        ) : (
          <>
            {nav === 'overview' && (
              <OverviewView
                creators={creators}
                drafts={drafts}
                config={config}
                onSelectCreatorAndInspect={handleSelectCreatorAndInspect}
                onStartWriting={handleStartWriting}
                onOpenDraftVisual={handleOpenDraftVisual}
                onOpenSettings={() => navigate('settings')}
                onOpenCreators={() => navigate('creators')}
              />
            )}
            {nav === 'creators' && (
              <CreatorsView
                creators={creators}
                selectedCreatorId={selectedCreatorId}
                searchQuery={searchQuery}
                onSelectCreator={setSelectedCreatorId}
                onRefresh={refreshAll}
                onStartWriting={handleStartWriting}
                onOpenSettings={() => navigate('settings')}
              />
            )}
            {nav === 'writer' && (
              <WriterView
                creators={creators}
                drafts={drafts}
                initialCreatorId={writerCreatorId || selectedCreatorId}
                resetNonce={writerResetNonce}
                activeDraftId={activeDraftId}
                onSelectDraft={setActiveDraftId}
                onRefresh={refreshAll}
                onGoVisual={handleOpenDraftVisual}
                onOpenSettings={() => navigate('settings')}
              />
            )}
            {nav === 'visual' && (
              <VisualPublishView
                drafts={drafts}
                activeDraftId={activeDraftId}
                config={config}
                onSelectDraft={setActiveDraftId}
                onRefresh={refreshAll}
                onOpenSettings={() => navigate('settings')}
              />
            )}
            {nav === 'settings' && (
              <SettingsView config={config} onConfigSaved={refreshAll} />
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default App;
