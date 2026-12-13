import React, { useEffect, useMemo, useState } from 'react';
import {
  Dna,
  DownloadCloud,
  Link2,
  LogIn,
  PenLine,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { CreatorProfile } from '../../shared/types';

interface CreatorsViewProps {
  creators: CreatorProfile[];
  selectedCreatorId: string | null;
  searchQuery: string;
  onSelectCreator: (id: string) => void;
  onRefresh: () => Promise<void>;
  onStartWriting: (creatorId: string) => void;
  onOpenSettings: () => void;
}

export const CreatorsView: React.FC<CreatorsViewProps> = ({
  creators,
  selectedCreatorId,
  searchQuery,
  onSelectCreator,
  onRefresh,
  onStartWriting,
  onOpenSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'dna' | 'notes'>('dna');
  const [showAddCreator, setShowAddCreator] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);

  // Xiaohongshu browser login state
  const [xhsSession, setXhsSession] = useState<{
    hasChrome: boolean;
    loggedIn: boolean;
    lastLoginAt: string | null;
  } | null>(null);
  const [loggingInXhs, setLoggingInXhs] = useState(false);

  // Add creator form (single-field auto-discovery!)
  const [creatorQuery, setCreatorQuery] = useState('');
  const [creatingCreator, setCreatingCreator] = useState(false);

  // Add note sample form (optional manual fallback)
  const [noteUrl, setNoteUrl] = useState('');
  const [extractingUrl, setExtractingUrl] = useState(false);
  const [extractHint, setExtractHint] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteLikes, setNoteLikes] = useState('');
  const [noteCollects, setNoteCollects] = useState('');
  const [noteCoverStyle, setNoteCoverStyle] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Auto-sync & Style DNA analysis state + Live Progress Tracker
  const [syncingCreatorId, setSyncingCreatorId] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<{
    creatorId: string;
    percent: number;
    stage: string;
    detail: string;
    status: 'running' | 'done' | 'error';
    startedAt: number;
    logs: Array<{ time: string; stage: string; detail: string }>;
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [needsXhsLoginPrompt, setNeedsXhsLoginPrompt] = useState(false);

  useEffect(() => {
    if (!syncProgress || syncProgress.status !== 'running') return;
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - syncProgress.startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [syncProgress?.status, syncProgress?.startedAt]);

  const loadXhsSession = async () => {
    try {
      const s = await api.getXhsSession();
      setXhsSession(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadXhsSession();
  }, []);

  const filteredCreators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return creators;
    return creators.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.niche.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q)
    );
  }, [creators, searchQuery]);

  const activeCreator = useMemo(
    () =>
      filteredCreators.find((c) => c.id === selectedCreatorId) ||
      filteredCreators[0] ||
      creators[0] ||
      null,
    [filteredCreators, creators, selectedCreatorId]
  );

  const handleOpenXhsLogin = async () => {
    setLoggingInXhs(true);
    setActionError(null);
    setActionSuccess('正在打开 Chrome 小红书窗口，请在弹出的浏览器中扫码登录，登录成功后窗口会自动保存状态并关闭...');
    try {
      const res = await api.openXhsLogin();
      await loadXhsSession();
      setNeedsXhsLoginPrompt(false);
      setActionSuccess(res.message);
    } catch (err) {
      setActionSuccess(null);
      setActionError(err instanceof Error ? err.message : '登录小红书失败');
    } finally {
      setLoggingInXhs(false);
    }
  };

  const handleAutoSyncCreator = (creatorId: string, autoAnalyze = true) => {
    setSyncingCreatorId(creatorId);
    setActionError(null);
    setActionSuccess(null);
    setNeedsXhsLoginPrompt(false);
    setElapsedSec(0);

    const nowTime = () =>
      new Date().toLocaleTimeString('zh-CN', { hour12: false });

    setSyncProgress({
      creatorId,
      percent: 2,
      stage: '连接抓取服务',
      detail: '正在建立实时进度通道...',
      status: 'running',
      startedAt: Date.now(),
      logs: [{ time: nowTime(), stage: '启动任务', detail: '开始自动抓取博主笔记与拆解风格 DNA' }],
    });

    const url = `/api/creators/${encodeURIComponent(creatorId)}/auto-sync-stream?maxNotes=6&autoAnalyze=${
      autoAnalyze ? '1' : '0'
    }`;
    const es = new EventSource(url);

    es.addEventListener('progress', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          percent: number;
          stage: string;
          detail: string;
        };
        setSyncProgress((prev) => ({
          creatorId,
          percent: data.percent,
          stage: data.stage,
          detail: data.detail,
          status: 'running',
          startedAt: prev?.startedAt || Date.now(),
          logs: [...(prev?.logs || []), { time: nowTime(), stage: data.stage, detail: data.detail }].slice(-12),
        }));
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('done', async (ev) => {
      es.close();
      try {
        const res = JSON.parse((ev as MessageEvent).data) as {
          message: string;
          analyzed?: boolean;
          needsLogin?: boolean;
        };
        await onRefresh();
        await loadXhsSession();
        setSyncProgress((prev) =>
          prev
            ? { ...prev, percent: 100, status: 'done', stage: '执行完成', detail: res.message }
            : null
        );
        setActionSuccess(res.message);
        if (res.needsLogin) setNeedsXhsLoginPrompt(true);
        if (res.analyzed) setActiveTab('dna');
      } finally {
        setSyncingCreatorId(null);
      }
    });

    es.addEventListener('fail', (ev) => {
      es.close();
      let msg = '自动抓取失败';
      let needsLogin = false;
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          error?: string;
          needsLogin?: boolean;
        };
        msg = data.error || msg;
        needsLogin = Boolean(data.needsLogin);
      } catch {
        // ignore
      }
      setSyncProgress((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              stage: '任务中断',
              detail: msg,
              logs: [...prev.logs, { time: nowTime(), stage: '失败', detail: msg }].slice(-12),
            }
          : null
      );
      setActionError(msg);
      if (needsLogin || msg.includes('登录') || msg.includes('验证') || msg.includes('拦截')) {
        setNeedsXhsLoginPrompt(true);
      }
      setSyncingCreatorId(null);
    });

    es.onerror = () => {
      es.close();
      setSyncingCreatorId((curr) => {
        if (curr === creatorId) {
          setActionError('实时进度连接意外断开，请检查本地服务是否正常或稍后重试。');
          setSyncProgress((prev) =>
            prev && prev.status === 'running'
              ? { ...prev, status: 'error', stage: '连接中断', detail: '与后端的实时通道已断开' }
              : prev
          );
          return null;
        }
        return curr;
      });
    };
  };

  const handleCreateCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorQuery.trim()) return;
    setCreatingCreator(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const created = await api.createCreator({
        query: creatorQuery.trim(),
      } as Partial<CreatorProfile> & { query: string });
      await onRefresh();
      onSelectCreator(created.id);
      setShowAddCreator(false);
      setActiveTab('dna');
      setCreatorQuery('');

      // Automatically crawl profile info (nickname, redId, followers, cadence, top notes) + AI Style DNA!
      handleAutoSyncCreator(created.id, true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '添加博主失败');
    } finally {
      setCreatingCreator(false);
    }
  };

  const handleExtractUrl = async () => {
    if (!noteUrl.trim()) return;
    setExtractingUrl(true);
    setExtractHint(null);
    try {
      const res = await api.extractUrl(noteUrl.trim());
      if (res.ok) {
        if (res.title) setNoteTitle(res.title);
        if (res.content) setNoteContent(res.content);
        setExtractHint('已提取链接文本，请核对标题与正文后保存。');
      } else {
        setExtractHint(res.message || '请手动复制笔记文案粘贴到下方。');
      }
    } catch (err) {
      setExtractHint(err instanceof Error ? err.message : '抓取失败，请直接粘贴文案。');
    } finally {
      setExtractingUrl(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCreator || !noteTitle.trim() || !noteContent.trim()) return;
    setSavingNote(true);
    setActionError(null);
    try {
      const tags = noteTags
        .split(/[\s,，]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      await api.addCreatorNote(activeCreator.id, {
        title: noteTitle.trim(),
        content: noteContent.trim(),
        tags,
        likes: Number(noteLikes || 0),
        collects: Number(noteCollects || 0),
        coverStyleNote: noteCoverStyle.trim(),
        sourceUrl: noteUrl.trim(),
      });
      await onRefresh();
      setShowAddNote(false);
      setNoteUrl('');
      setNoteTitle('');
      setNoteContent('');
      setNoteTags('');
      setNoteLikes('');
      setNoteCollects('');
      setNoteCoverStyle('');
      setExtractHint(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '导入笔记样本失败');
    } finally {
      setSavingNote(false);
    }
  };

  const handleAnalyzeDNA = async () => {
    if (!activeCreator) return;
    setAnalyzing(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await api.analyzeCreator(activeCreator.id);
      await onRefresh();
      setActiveTab('dna');
      setActionSuccess('风格 DNA 拆解已完成！');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '风格 DNA 拆解失败');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeleteCreator = async (id: string) => {
    if (!window.confirm('确定删除这位对标博主及其所有样本吗？')) return;
    try {
      await api.deleteCreator(id);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!activeCreator) return;
    try {
      await api.deleteCreatorNote(activeCreator.id, noteId);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '删除样本失败');
    }
  };

  const isSyncingActive = Boolean(activeCreator && syncingCreatorId === activeCreator.id);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">对标博主库与风格 DNA</h1>
          <p className="page-subtitle">
            输入博主主页链接或昵称，一键自动抓取高赞代表作并拆解风格 DNA，无需手动复制粘贴。
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={handleOpenXhsLogin}
            disabled={loggingInXhs}
          >
            <LogIn size={14} />
            {loggingInXhs
              ? '等待扫码登录中...'
              : xhsSession?.loggedIn
                ? '小红书已登录（可重登）'
                : '登录小红书（扫码一次）'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowAddCreator(true)}
          >
            <Plus size={15} />
            新增对标博主
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div
          className="notice-box notice-positive"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{actionSuccess}</span>
          {needsXhsLoginPrompt && (
            <button type="button" className="btn" onClick={handleOpenXhsLogin} disabled={loggingInXhs}>
              <LogIn size={14} />
              扫码登录以抓取完整正文
            </button>
          )}
        </div>
      )}

      {actionError && (
        <div
          className="notice-box notice-negative"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{actionError}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {needsXhsLoginPrompt && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleOpenXhsLogin}
                disabled={loggingInXhs}
              >
                <LogIn size={14} />
                {loggingInXhs ? '等待扫码中...' : '打开小红书扫码登录（只需一次）'}
              </button>
            )}
            {actionError.includes('API Key') && (
              <button type="button" className="btn" onClick={onOpenSettings}>
                去配置模型
              </button>
            )}
          </div>
        </div>
      )}

      <div className="split-workspace">
        {/* Left Creator List */}
        <div className="panel" style={{ padding: 14 }}>
          <div className="panel-header" style={{ marginBottom: 8, padding: '0 6px' }}>
            <h2 className="panel-title" style={{ fontSize: 14 }}>
              博主列表
            </h2>
            <span className="panel-meta num">{filteredCreators.length} 位</span>
          </div>
          {filteredCreators.length === 0 ? (
            <div className="empty-slot">暂无匹配博主，点击右上角新增。</div>
          ) : (
            <div className="row-list">
              {filteredCreators.map((c) => {
                const isSelected = activeCreator?.id === c.id;
                return (
                  <div
                    key={c.id}
                    className={`row-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectCreator(c.id)}
                  >
                    <div
                      className="creator-avatar"
                      style={{
                        background: `hsl(${c.avatarHue}, 52%, 93%)`,
                        color: `hsl(${c.avatarHue}, 55%, 28%)`,
                      }}
                    >
                      {c.avatarInitial}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 500,
                          fontSize: 14,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {c.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {c.niche} · {c.notes.length} 篇样本
                      </div>
                    </div>
                    <span
                      className={`pill ${c.styleDNA ? 'pill-positive' : 'pill-neutral'}`}
                    >
                      {syncingCreatorId === c.id
                        ? '抓取中'
                        : c.styleDNA
                          ? '已拆解'
                          : '待分析'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        {!activeCreator ? (
          <div className="panel">
            <div className="empty-slot">请先在左侧选择或新增一位你喜欢的对标博主。</div>
          </div>
        ) : (
          <div className="panel">
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 16,
                marginBottom: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  className="creator-avatar"
                  style={{
                    width: 46,
                    height: 46,
                    fontSize: 18,
                    background: `hsl(${activeCreator.avatarHue}, 52%, 93%)`,
                    color: `hsl(${activeCreator.avatarHue}, 55%, 28%)`,
                  }}
                >
                  {activeCreator.avatarInitial}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                      {activeCreator.name}
                    </h2>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {activeCreator.handle}
                    </span>
                    {activeCreator.isTemplate && (
                      <span className="pill pill-neutral">内置示例</span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                    {activeCreator.niche} · 粉丝{' '}
                    <span className="num">
                      {activeCreator.followers > 0
                        ? activeCreator.followers.toLocaleString()
                        : '—'}
                    </span>{' '}
                    · 均赞{' '}
                    <span className="num">
                      {activeCreator.avgLikes > 0
                        ? activeCreator.avgLikes.toLocaleString()
                        : '—'}
                    </span>{' '}
                    · {activeCreator.postingFrequency}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {!activeCreator.isTemplate && (
                  <button
                    type="button"
                    className="btn btn-accent"
                    onClick={() => handleAutoSyncCreator(activeCreator.id, true)}
                    disabled={isSyncingActive || analyzing}
                  >
                    <DownloadCloud size={14} />
                    {isSyncingActive ? '正在自动抓取笔记并拆解 DNA...' : '一键抓取并拆解 DNA'}
                  </button>
                )}
                {activeCreator.notes.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={handleAnalyzeDNA}
                    disabled={analyzing || isSyncingActive}
                  >
                    {analyzing ? <RefreshCw size={14} /> : <Dna size={14} />}
                    {analyzing ? 'AI 拆解中...' : '重新拆解 DNA'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onStartWriting(activeCreator.id)}
                >
                  <PenLine size={14} />
                  模仿此风格去原创
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="删除博主"
                  onClick={() => handleDeleteCreator(activeCreator.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            {/* Real-time Crawl & DNA Progress Panel */}
            {syncProgress && syncProgress.creatorId === activeCreator.id && (
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 16,
                  marginBottom: 16,
                  background: '#fafafa',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className={`pill ${
                        syncProgress.status === 'done'
                          ? 'pill-positive'
                          : syncProgress.status === 'error'
                            ? 'pill-negative'
                            : 'pill-accent'
                      }`}
                    >
                      {syncProgress.status === 'running'
                        ? '进行中'
                        : syncProgress.status === 'done'
                          ? '已完成'
                          : '已中断'}
                    </span>
                    <strong style={{ fontSize: 14 }}>{syncProgress.stage}</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {syncProgress.percent}% · 已用时 {elapsedSec}s
                    </span>
                    {syncProgress.status !== 'running' && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ height: 24, padding: '0 6px' }}
                        aria-label="收起进度面板"
                        onClick={() => setSyncProgress(null)}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="originality-bar-track" style={{ margin: '6px 0 10px' }}>
                  <div
                    className="originality-bar-fill"
                    style={{
                      width: `${syncProgress.percent}%`,
                      background:
                        syncProgress.status === 'done'
                          ? 'var(--positive)'
                          : syncProgress.status === 'error'
                            ? 'var(--negative)'
                            : 'var(--accent)',
                    }}
                  />
                </div>

                <div style={{ fontSize: 13, color: 'var(--text)', marginBottom: 10 }}>
                  {syncProgress.detail}
                </div>

                <div
                  style={{
                    maxHeight: 136,
                    overflowY: 'auto',
                    borderTop: '1px solid var(--rule)',
                    paddingTop: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  {syncProgress.logs.map((log, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        gap: 8,
                        fontSize: 12,
                        color: i === syncProgress.logs.length - 1 ? 'var(--text)' : 'var(--muted)',
                      }}
                    >
                      <span className="mono" style={{ flexShrink: 0, color: 'var(--faint)' }}>
                        {log.time}
                      </span>
                      <span style={{ fontWeight: 500, flexShrink: 0 }}>[{log.stage}]</span>
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {log.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="tabs-bar" style={{ marginBottom: 18 }}>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'dna' ? 'active' : ''}`}
                onClick={() => setActiveTab('dna')}
              >
                风格 DNA 画像
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'notes' ? 'active' : ''}`}
                onClick={() => setActiveTab('notes')}
              >
                历史笔记样本 ({activeCreator.notes.length})
              </button>
            </div>

            {activeTab === 'dna' && (
              <div>
                {!activeCreator.styleDNA ? (
                  <div className="empty-slot" style={{ padding: 32 }}>
                    <div style={{ fontWeight: 500, color: 'var(--text)', marginBottom: 6 }}>
                      {isSyncingActive
                        ? `正在后台自动访问「${activeCreator.name}」小红书主页并抓取高赞笔记...`
                        : `尚未拆解「${activeCreator.name}」的风格 DNA`}
                    </div>
                    <div style={{ marginBottom: 16 }}>
                      {isSyncingActive
                        ? '抓取完成后将自动调用 AI 拆解人设、钩子公式、结构节奏与超越机会点，请稍候约 20–40 秒。'
                        : '不用手动一条条复制！直接点击下方按钮，系统会自动打开博主主页抓取最近 6 篇高赞笔记并立刻完成风格 DNA 拆解。'}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-accent btn-lg"
                        onClick={() => handleAutoSyncCreator(activeCreator.id, true)}
                        disabled={isSyncingActive || analyzing}
                      >
                        <DownloadCloud size={15} />
                        {isSyncingActive ? '自动抓取并拆解中...' : '一键自动抓取笔记并拆解 DNA'}
                      </button>
                      {!xhsSession?.loggedIn && (
                        <button
                          type="button"
                          className="btn btn-lg"
                          onClick={handleOpenXhsLogin}
                          disabled={loggingInXhs}
                        >
                          <LogIn size={15} />
                          {loggingInXhs ? '等待扫码...' : '先登录小红书（推荐）'}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div
                      style={{
                        background: 'var(--raised)',
                        borderRadius: 8,
                        padding: 16,
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>
                        核心护城河与定位摘要
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--text)', marginBottom: 10 }}>
                        {activeCreator.styleDNA.summary}
                      </div>
                      <div className="chip-list">
                        <span className="pill pill-accent">人设：{activeCreator.styleDNA.persona}</span>
                        <span className="pill pill-neutral num">
                          均标题 {activeCreator.styleDNA.cadenceProfile.avgTitleLength} 字
                        </span>
                        <span className="pill pill-neutral num">
                          均段落 {activeCreator.styleDNA.cadenceProfile.avgParagraphs} 段
                        </span>
                        <span className="pill pill-neutral">
                          Emoji 密度：{activeCreator.styleDNA.cadenceProfile.emojiDensity}
                        </span>
                      </div>
                    </div>

                    <div className="dna-grid">
                      <div className="dna-block">
                        <div className="dna-block-title">语气特征与自然口癖</div>
                        <div className="chip-list" style={{ marginBottom: 10 }}>
                          {activeCreator.styleDNA.toneKeywords.map((k) => (
                            <span key={k} className="pill pill-neutral">
                              {k}
                            </span>
                          ))}
                        </div>
                        <ul className="plain-list">
                          {activeCreator.styleDNA.signaturePhrases.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="dna-block">
                        <div className="dna-block-title">标题与开篇钩子公式</div>
                        <ul className="plain-list">
                          {activeCreator.styleDNA.hookPatterns.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="dna-block">
                        <div className="dna-block-title">行文节奏与结构模板</div>
                        <ol className="plain-list">
                          {activeCreator.styleDNA.structureFormula.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)' }}>
                          结尾互动：{activeCreator.styleDNA.cadenceProfile.ctaStyle}
                        </div>
                      </div>

                      <div className="dna-block">
                        <div className="dna-block-title">视觉审美与封面规范</div>
                        <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
                          {activeCreator.styleDNA.visualGuideline.coverType}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                          {activeCreator.styleDNA.visualGuideline.palette.map((hex) => (
                            <span
                              key={hex}
                              className="mono"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 11,
                                color: 'var(--muted)',
                              }}
                            >
                              <span
                                style={{
                                  width: 14,
                                  height: 14,
                                  borderRadius: 3,
                                  background: hex,
                                  border: '1px solid var(--border)',
                                  display: 'inline-block',
                                }}
                              />
                              {hex}
                            </span>
                          ))}
                        </div>
                        <ul className="plain-list">
                          {activeCreator.styleDNA.visualGuideline.compositionRules.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div
                      className="dna-block"
                      style={{
                        marginTop: 16,
                        borderColor: '#f3d1d7',
                        background: 'var(--accent-soft)',
                      }}
                    >
                      <div className="dna-block-title" style={{ color: '#9e1b30' }}>
                        超越机会点（如何做得比原博主质量更高）
                      </div>
                      <ul className="plain-list">
                        {activeCreator.styleDNA.upgradeOpportunities.map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'notes' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    marginBottom: 14,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    推荐直接点「自动抓取最新高赞笔记」，也可随时手动补充特定代表作。
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleAutoSyncCreator(activeCreator.id, false)}
                      disabled={isSyncingActive}
                    >
                      <DownloadCloud size={14} />
                      {isSyncingActive ? '自动抓取中...' : '自动抓取最新高赞笔记'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setShowAddNote(true)}
                    >
                      <Plus size={14} />
                      手动补充一篇
                    </button>
                  </div>
                </div>

                {activeCreator.notes.length === 0 ? (
                  <div className="empty-slot">
                    暂无样本笔记。点击上方「自动抓取最新高赞笔记」即可自动拉取。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {activeCreator.notes.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          padding: 16,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 12,
                            marginBottom: 8,
                          }}
                        >
                          <div style={{ fontWeight: 600, fontSize: 15 }}>{n.title}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                            <span className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>
                              赞 {n.likes.toLocaleString()} · 藏 {n.collects.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ height: 26, padding: '0 6px' }}
                              aria-label="删除此样本"
                              onClick={() => handleDeleteNote(n.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                        <div
                          style={{
                            fontSize: 13,
                            color: '#34363a',
                            whiteSpace: 'pre-wrap',
                            lineHeight: 1.6,
                            marginBottom: 10,
                          }}
                        >
                          {n.content}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 8,
                            fontSize: 12,
                            color: 'var(--muted)',
                          }}
                        >
                          <div className="chip-list">
                            {n.tags.map((t) => (
                              <span key={t} className="pill pill-neutral">
                                {t}
                              </span>
                            ))}
                          </div>
                          {n.coverStyleNote && <span>封面特征：{n.coverStyleNote}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Add Creator (Zero-Friction Single Field!) */}
      {showAddCreator && (
        <div className="modal-backdrop" onClick={() => setShowAddCreator(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">新增对标博主</h2>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label="关闭弹窗"
                onClick={() => setShowAddCreator(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateCreator}>
              <div className="field">
                <label className="field-label" htmlFor="c-query">
                  <span>粘贴小红书博主主页链接、手机分享口令，或直接输入博主昵称</span>
                </label>
                <textarea
                  id="c-query"
                  className="textarea"
                  rows={3}
                  required
                  placeholder="例如：https://www.xiaohongshu.com/user/profile/... 或直接输入博主昵称"
                  value={creatorQuery}
                  onChange={(e) => setCreatorQuery(e.target.value)}
                />
              </div>

              <div className="notice-box notice-positive" style={{ marginBottom: 0 }}>
                无需手填任何资料：提交后将自动读取博主<strong>昵称、小红书号、粉丝数、发文频率、垂类领域</strong>，抓取高赞代表作并直接完成风格 DNA 拆解。
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowAddCreator(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={creatingCreator || !creatorQuery.trim()}>
                  <DownloadCloud size={14} />
                  {creatingCreator ? '正在创建...' : '一键识别并自动拆解 DNA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Manual Import Note Sample (Optional Fallback) */}
      {showAddNote && activeCreator && (
        <div className="modal-backdrop" onClick={() => setShowAddNote(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">手动补充「{activeCreator.name}」的笔记样本</h2>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label="关闭弹窗"
                onClick={() => setShowAddNote(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddNote}>
              <div className="field">
                <label className="field-label" htmlFor="n-url">
                  <span>笔记链接提取（选填）</span>
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="n-url"
                    className="input mono"
                    placeholder="粘贴笔记 URL 尝试提取"
                    value={noteUrl}
                    onChange={(e) => setNoteUrl(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 38 }}
                    onClick={handleExtractUrl}
                    disabled={extractingUrl}
                  >
                    <Link2 size={14} />
                    {extractingUrl ? '提取中...' : '尝试抓取'}
                  </button>
                </div>
                {extractHint && (
                  <div style={{ fontSize: 12, color: 'var(--warning)', marginTop: 4 }}>
                    {extractHint}
                  </div>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="n-title">
                  <span>笔记标题 *</span>
                </label>
                <input
                  id="n-title"
                  className="input"
                  required
                  placeholder="粘贴该博主的原笔记标题"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="n-content">
                  <span>笔记正文 *</span>
                </label>
                <textarea
                  id="n-content"
                  className="textarea"
                  rows={6}
                  required
                  placeholder="粘贴笔记正文..."
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field-label" htmlFor="n-likes">
                    <span>点赞数</span>
                  </label>
                  <input
                    id="n-likes"
                    type="number"
                    className="input num"
                    placeholder="0"
                    value={noteLikes}
                    onChange={(e) => setNoteLikes(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="n-collects">
                    <span>收藏数</span>
                  </label>
                  <input
                    id="n-collects"
                    type="number"
                    className="input num"
                    placeholder="0"
                    value={noteCollects}
                    onChange={(e) => setNoteCollects(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="n-tags">
                  <span>标签（空格或逗号分隔）</span>
                </label>
                <input
                  id="n-tags"
                  className="input"
                  placeholder="#穿搭 #日常"
                  value={noteTags}
                  onChange={(e) => setNoteTags(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="n-cover">
                  <span>封面视觉特征描述（选填）</span>
                </label>
                <input
                  id="n-cover"
                  className="input"
                  placeholder="例如：自然光全身穿搭实拍"
                  value={noteCoverStyle}
                  onChange={(e) => setNoteCoverStyle(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowAddNote(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingNote}>
                  {savingNote ? '保存中...' : '保存样本'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
