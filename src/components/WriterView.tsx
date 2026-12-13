import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { CreatorProfile, NoteDraft, TopicSuggestion } from '../../shared/types';

interface WriterViewProps {
  creators: CreatorProfile[];
  drafts: NoteDraft[];
  initialCreatorId: string | null;
  resetNonce: number;
  activeDraftId: string | null;
  onSelectDraft: (id: string | null) => void;
  onRefresh: () => Promise<void>;
  onGoVisual: (draftId: string) => void;
  onOpenSettings: () => void;
}

const UPGRADE_STRATEGIES = [
  '补充改前 vs 改后实测对比',
  '拆解评论区高频未解痛点',
  '增加可抄作业的量化步骤表',
  '加入反常识认知纠偏开篇',
  '强化首图大字情绪钩子',
  '补全不同人群/预算分流建议',
];

export const WriterView: React.FC<WriterViewProps> = ({
  creators,
  drafts,
  initialCreatorId,
  resetNonce,
  activeDraftId,
  onSelectDraft,
  onRefresh,
  onGoVisual,
  onOpenSettings,
}) => {
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>(
    initialCreatorId || creators[0]?.id || ''
  );
  const [topic, setTopic] = useState('');
  const [angle, setAngle] = useState('');
  const [selectedStrategies, setSelectedStrategies] = useState<string[]>([
    UPGRADE_STRATEGIES[0],
    UPGRADE_STRATEGIES[2],
  ]);
  const [slideCount, setSlideCount] = useState(4);
  const [targetWords, setTargetWords] = useState(450);
  const [extraNotes, setExtraNotes] = useState('');

  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<TopicSuggestion[]>([]);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState<number | null>(null);
  const [suggestProgress, setSuggestProgress] = useState<{
    percent: number;
    stage: string;
    detail: string;
    status: 'running' | 'done' | 'error';
    logs: Array<{ time: string; stage: string; detail: string }>;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [busySeconds, setBusySeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [genProgress, setGenProgress] = useState<{
    percent: number;
    stage: string;
    detail: string;
    status: 'running' | 'done' | 'error';
    startedAt: number;
    logs: Array<{ time: string; stage: string; detail: string }>;
  } | null>(null);

  useEffect(() => {
    if (!suggesting && !generating) {
      setBusySeconds(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setBusySeconds(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [suggesting, generating]);

  // Filter drafts belonging to the currently selected creator so switching creators never shows another creator's old draft
  const creatorDrafts = useMemo(
    () => drafts.filter((d) => d.creatorId === selectedCreatorId),
    [drafts, selectedCreatorId]
  );

  // Active draft editor state: ONLY display a draft if explicitly selected (and matching current creator, or chosen from dropdown)
  const activeDraft = useMemo(() => {
    if (activeDraftId) {
      return drafts.find((d) => d.id === activeDraftId) || null;
    }
    return null;
  }, [drafts, activeDraftId]);

  const [editBody, setEditBody] = useState('');
  const [editTagsText, setEditTagsText] = useState('');
  const [editTitleIndex, setEditTitleIndex] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Reset form & right panel whenever user clicks "模仿此风格去原创" from Creator Library
  useEffect(() => {
    if (initialCreatorId && creators.some((c) => c.id === initialCreatorId)) {
      setSelectedCreatorId(initialCreatorId);
    } else if (!selectedCreatorId && creators[0]) {
      setSelectedCreatorId(creators[0].id);
    }
    setTopic('');
    setAngle('');
    setExtraNotes('');
    setSuggestions([]);
    setSelectedSuggestionIdx(null);
    setSuggestProgress(null);
    setError(null);
    setSaveToast(null);
    setGenProgress(null);
  }, [initialCreatorId, resetNonce]);

  useEffect(() => {
    if (!activeDraft) return;
    setEditBody(activeDraft.body);
    setEditTagsText(activeDraft.tags.join(' '));
    setEditTitleIndex(activeDraft.selectedTitleIndex || 0);
  }, [activeDraft?.id, activeDraft?.updatedAt]);

  const selectedCreator = useMemo(
    () => creators.find((c) => c.id === selectedCreatorId) || null,
    [creators, selectedCreatorId]
  );

  const toggleStrategy = (item: string) => {
    setSelectedStrategies((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSuggestTopics = async () => {
    if (!selectedCreatorId) return;
    setSuggesting(true);
    setError(null);
    setSelectedSuggestionIdx(null);
    const nowTime = () => new Date().toLocaleTimeString('zh-CN', { hour12: false });

    setSuggestProgress({
      percent: 8,
      stage: '启动选题挖掘',
      detail: `正在分析「${selectedCreator?.name || '目标博主'}」的内容边界与超越切入点...`,
      status: 'running',
      logs: [{ time: nowTime(), stage: '启动任务', detail: '建立实时进度连接' }],
    });

    try {
      const resp = await fetch(
        `/api/creators/${encodeURIComponent(selectedCreatorId)}/suggest-topics-stream`,
        { method: 'POST' }
      );
      if (!resp.ok || !resp.body) {
        throw new Error(`选题挖掘请求失败 (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const evName = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]) as {
            percent?: number;
            stage?: string;
            detail?: string;
            suggestions?: TopicSuggestion[];
            error?: string;
          };

          if (evName === 'progress') {
            setSuggestProgress((prev) => ({
              percent: payload.percent ?? prev?.percent ?? 15,
              stage: payload.stage || prev?.stage || '处理中',
              detail: payload.detail || '',
              status: 'running',
              logs: [
                ...(prev?.logs || []),
                { time: nowTime(), stage: payload.stage || '进度', detail: payload.detail || '' },
              ].slice(-8),
            }));
          } else if (evName === 'done') {
            const list = payload.suggestions || [];
            setSuggestions(list);
            setSuggestProgress((prev) =>
              prev
                ? {
                    ...prev,
                    percent: 100,
                    status: 'done',
                    stage: '挖掘完成',
                    detail: `已产出 ${list.length} 个超越式新选题，点选下方任意卡片即可填入。`,
                  }
                : null
            );
          } else if (evName === 'fail') {
            throw new Error(payload.error || '选题挖掘失败');
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '选题挖掘失败';
      setError(msg);
      setSuggestProgress((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              stage: '挖掘失败',
              detail: msg,
              logs: [...prev.logs, { time: nowTime(), stage: '失败', detail: msg }].slice(-8),
            }
          : null
      );
    } finally {
      setSuggesting(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCreatorId || !topic.trim()) return;
    setGenerating(true);
    setError(null);
    setSaveToast(null);
    onSelectDraft(null);

    const nowTime = () => new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const startedAt = Date.now();
    setGenProgress({
      percent: 5,
      stage: '启动创作任务',
      detail: `正在为「${selectedCreator?.name || '目标博主'}」启动超越式原创撰写...`,
      status: 'running',
      startedAt,
      logs: [
        {
          time: nowTime(),
          stage: '启动任务',
          detail: `选题：《${topic.trim().slice(0, 28)}》`,
        },
      ],
    });

    try {
      const resp = await fetch('/api/drafts/generate-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorId: selectedCreatorId,
          topic: topic.trim(),
          angle: angle.trim(),
          upgradeStrategies: selectedStrategies,
          slideCount,
          targetWords,
          extraNotes: extraNotes.trim(),
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`创作请求失败 (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const evName = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]) as {
            percent?: number;
            stage?: string;
            detail?: string;
            draft?: NoteDraft;
            error?: string;
          };

          if (evName === 'progress') {
            setGenProgress((prev) => ({
              percent: payload.percent ?? prev?.percent ?? 10,
              stage: payload.stage || prev?.stage || '处理中',
              detail: payload.detail || '',
              status: 'running',
              startedAt: prev?.startedAt || startedAt,
              logs: [
                ...(prev?.logs || []),
                {
                  time: nowTime(),
                  stage: payload.stage || '进度',
                  detail: payload.detail || '',
                },
              ].slice(-10),
            }));
          } else if (evName === 'done' && payload.draft) {
            await onRefresh();
            onSelectDraft(payload.draft.id);
            setGenProgress((prev) =>
              prev
                ? {
                    ...prev,
                    percent: 100,
                    status: 'done',
                    stage: '原创笔记生成完成',
                    detail: `已生成《${
                      payload.draft?.titleCandidates[0]?.title || payload.draft?.topic
                    }》，防抄袭原创度 ${payload.draft?.originality.originalityScore.toFixed(1)}%。`,
                  }
                : null
            );
          } else if (evName === 'fail') {
            throw new Error(payload.error || '生成原创笔记失败');
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成原创笔记失败';
      setError(msg);
      setGenProgress((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              stage: '生成中断',
              detail: msg,
              logs: [...prev.logs, { time: nowTime(), stage: '失败', detail: msg }].slice(-10),
            }
          : null
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraftEdits = async () => {
    if (!activeDraft) return;
    setSavingEdit(true);
    setSaveToast(null);
    try {
      const tags = editTagsText
        .split(/[\s,，]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      await api.updateDraft(activeDraft.id, {
        selectedTitleIndex: editTitleIndex,
        body: editBody,
        tags,
      });
      await onRefresh();
      setSaveToast('已保存修改，并已自动重新计算防抄袭原创度。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存草稿失败');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDraft = async (id: string) => {
    if (!window.confirm('确定删除这篇原创草稿吗？')) return;
    await api.deleteDraft(id);
    await onRefresh();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">超越式原创仿写</h1>
          <p className="page-subtitle">
            选定对标博主，继承其表达节奏与网感，注入更高密度原创干货，并实时执行防抄袭查重校验。
          </p>
        </div>
        {activeDraft && (
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => onGoVisual(activeDraft.id)}
            >
              进入自动配图与发布
              <ArrowRight size={15} />
            </button>
          </div>
        )}
      </div>

      {error && (
        <div
          className="notice-box notice-negative"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{error}</span>
          {error.includes('API Key') && (
            <button type="button" className="btn" onClick={onOpenSettings}>
              前往配置模型 Key
            </button>
          )}
        </div>
      )}

      <div className="writer-grid">
        {/* Left: Creation Brief */}
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">创作任务设定</h2>
            <span className="panel-meta">学神不学形</span>
          </div>

          <form onSubmit={handleGenerate}>
            <div className="field">
              <label className="field-label" htmlFor="w-creator">
                <span>1. 选择要模仿风格的对标博主</span>
              </label>
              <select
                id="w-creator"
                className="select"
                value={selectedCreatorId}
                onChange={(e) => {
                  setSelectedCreatorId(e.target.value);
                  setSuggestions([]);
                  setSelectedSuggestionIdx(null);
                  setTopic('');
                  setAngle('');
                  onSelectDraft(null);
                }}
              >
                {creators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}（{c.niche} · {c.styleDNA ? '已拆解DNA' : '未拆解'}）
                  </option>
                ))}
              </select>
            </div>

            {selectedCreator && (
              <div
                style={{
                  background: 'var(--raised)',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 12,
                  color: 'var(--muted)',
                  marginBottom: 14,
                  lineHeight: 1.55,
                }}
              >
                <div style={{ color: 'var(--text)', fontWeight: 500, marginBottom: 4 }}>
                  {selectedCreator.styleDNA
                    ? `风格基因：${selectedCreator.styleDNA.persona}`
                    : '尚未拆解 DNA，将直接参考该博主垂类风格'}
                </div>
                {selectedCreator.styleDNA?.summary || '建议先在博主库运行一次 DNA 拆解效果更佳。'}
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <button
                type="button"
                className="btn"
                style={{ width: '100%' }}
                onClick={handleSuggestTopics}
                disabled={suggesting || !selectedCreatorId}
              >
                <Lightbulb size={14} />
                {suggesting
                  ? `AI 正在挖掘超越原博主的新选题（${busySeconds}s）...`
                  : 'AI 挖掘 5 个超越式原创选题'}
              </button>

              {suggestProgress && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: '#fafafa',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        className={`pill ${
                          suggestProgress.status === 'done'
                            ? 'pill-positive'
                            : suggestProgress.status === 'error'
                              ? 'pill-negative'
                              : 'pill-accent'
                        }`}
                      >
                        {suggestProgress.status === 'running'
                          ? '挖掘中'
                          : suggestProgress.status === 'done'
                            ? '已完成'
                            : '失败'}
                      </span>
                      <strong style={{ fontSize: 12 }}>{suggestProgress.stage}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {suggestProgress.percent}%
                        {suggestProgress.status === 'running' ? ` · ${busySeconds}s` : ''}
                      </span>
                      {suggestProgress.status !== 'running' && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ height: 22, padding: '0 4px' }}
                          aria-label="收起选题进度"
                          onClick={() => setSuggestProgress(null)}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="originality-bar-track" style={{ margin: '4px 0 6px' }}>
                    <div
                      className="originality-bar-fill"
                      style={{
                        width: `${suggestProgress.percent}%`,
                        background:
                          suggestProgress.status === 'done'
                            ? 'var(--positive)'
                            : suggestProgress.status === 'error'
                              ? 'var(--negative)'
                              : 'var(--accent)',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                    {suggestProgress.detail}
                  </div>
                </div>
              )}

              {suggestions.length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12,
                      color: 'var(--muted)',
                    }}
                  >
                    <span>点击任意卡片即可选中并填入下方任务</span>
                    {selectedSuggestionIdx !== null && (
                      <span className="pill pill-accent">
                        已选第 {selectedSuggestionIdx + 1} 个选题
                      </span>
                    )}
                  </div>
                  {suggestions.map((s, idx) => {
                    const isPicked = selectedSuggestionIdx === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`topic-card ${isPicked ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedSuggestionIdx(idx);
                          setTopic(s.topic);
                          setAngle(s.angle);
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                            {s.topic}
                          </div>
                          {isPicked && (
                            <span className="pill pill-accent" style={{ flexShrink: 0 }}>
                              <CheckCircle2 size={12} />
                              已选中
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                          超越点：{s.whyBetterThanCreator}
                        </div>
                      </button>
                    );
                  })}
                  {selectedSuggestionIdx !== null && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--positive)',
                        padding: '6px 10px',
                        background: 'var(--pill-positive-bg)',
                        borderRadius: 6,
                      }}
                    >
                      已自动填入下方「核心选题」与「切入角度」，向下滚动点「生成超越式原创笔记」即可开始写稿。
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="w-topic">
                <span>2. 本次原创核心选题 *</span>
              </label>
              <input
                id="w-topic"
                className="input"
                required
                placeholder="例如：用 3 个免费 AI 动作把每天 1 小时整理资料压缩到 5 分钟"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="w-angle">
                <span>3. 独特切入角度（选填）</span>
              </label>
              <input
                id="w-angle"
                className="input"
                placeholder="例如：对比普通写法与高阶结构化提示词的真实效果"
                value={angle}
                onChange={(e) => setAngle(e.target.value)}
              />
            </div>

            <div className="field">
              <span className="field-label">4. 如何做得比原博主更好（可多选）</span>
              <div className="strategy-grid">
                {UPGRADE_STRATEGIES.map((st) => {
                  const isSel = selectedStrategies.includes(st);
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`strategy-chip ${isSel ? 'selected' : ''}`}
                      onClick={() => toggleStrategy(st)}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="w-slides">
                  <span>配图张数</span>
                </label>
                <select
                  id="w-slides"
                  className="select"
                  value={slideCount}
                  onChange={(e) => setSlideCount(Number(e.target.value))}
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} 张（封面 + 内页）
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="w-words">
                  <span>目标正文字数</span>
                </label>
                <select
                  id="w-words"
                  className="select"
                  value={targetWords}
                  onChange={(e) => setTargetWords(Number(e.target.value))}
                >
                  <option value={300}>约 300 字（轻快短读）</option>
                  <option value={450}>约 450 字（标准干货）</option>
                  <option value={700}>约 700 字（深度收藏向）</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="w-extra">
                <span>个人真实经历 / 补充干货素材（选填）</span>
              </label>
              <textarea
                id="w-extra"
                className="textarea"
                rows={3}
                placeholder="填一点你自己的真实数据、亲测产品或独特观点，AI 写出来会更有活人感且原创度极高..."
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: 6 }}
              disabled={generating || !topic.trim() || !selectedCreatorId}
            >
              <Sparkles size={15} />
              {generating
                ? `AI 正在原创撰写并规划配图分镜（${busySeconds}s）...`
                : '生成超越式原创笔记'}
            </button>
          </form>
        </div>

        {/* Right: Live Progress + Draft Editor + Anti-Plagiarism Meter */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Live Draft Generation Progress Panel */}
          {genProgress && (
            <div
              className="panel"
              style={{
                padding: 16,
                background: '#fafafa',
                borderColor:
                  genProgress.status === 'running' ? '#f3d1d7' : 'var(--border)',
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
                      genProgress.status === 'done'
                        ? 'pill-positive'
                        : genProgress.status === 'error'
                          ? 'pill-negative'
                          : 'pill-accent'
                    }`}
                  >
                    {genProgress.status === 'running'
                      ? '创作中'
                      : genProgress.status === 'done'
                        ? '已完成'
                        : '已中断'}
                  </span>
                  <strong style={{ fontSize: 14 }}>{genProgress.stage}</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {genProgress.percent}%
                    {genProgress.status === 'running' ? ` · 已用时 ${busySeconds}s` : ''}
                  </span>
                  {genProgress.status !== 'running' && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ height: 24, padding: '0 6px' }}
                      aria-label="收起进度"
                      onClick={() => setGenProgress(null)}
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
                    width: `${genProgress.percent}%`,
                    background:
                      genProgress.status === 'done'
                        ? 'var(--positive)'
                        : genProgress.status === 'error'
                          ? 'var(--negative)'
                          : 'var(--accent)',
                  }}
                />
              </div>

              <div style={{ fontSize: 13, color: 'var(--text)', marginBottom: 10 }}>
                {genProgress.detail}
              </div>

              <div
                style={{
                  maxHeight: 120,
                  overflowY: 'auto',
                  borderTop: '1px solid var(--rule)',
                  paddingTop: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {genProgress.logs.map((log, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      gap: 8,
                      fontSize: 12,
                      color: i === genProgress.logs.length - 1 ? 'var(--text)' : 'var(--muted)',
                    }}
                  >
                    <span className="mono" style={{ flexShrink: 0, color: 'var(--faint)' }}>
                      {log.time}
                    </span>
                    <span style={{ fontWeight: 500, flexShrink: 0 }}>[{log.stage}]</span>
                    <span>{log.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Draft switcher bar (scoped to current creator, plus optional history access) */}
          {drafts.length > 0 && (
            <div className="panel" style={{ padding: '12px 16px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 220 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {selectedCreator ? `「${selectedCreator.name}」的历史草稿 (${creatorDrafts.length})` : `历史草稿 (${drafts.length})`}
                  </span>
                  <select
                    className="select"
                    style={{ height: 32, fontSize: 13 }}
                    value={activeDraft?.id || ''}
                    onChange={(e) => onSelectDraft(e.target.value || null)}
                  >
                    <option value="">
                      —— 新建空白创作（不加载旧草稿） ——
                    </option>
                    {creatorDrafts.length > 0 && (
                      <optgroup label={`当前博主：${selectedCreator?.name || ''}`}>
                        {creatorDrafts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.titleCandidates[d.selectedTitleIndex]?.title || d.topic}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {drafts.some((d) => d.creatorId !== selectedCreatorId) && (
                      <optgroup label="其他博主的历史草稿">
                        {drafts
                          .filter((d) => d.creatorId !== selectedCreatorId)
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              [{d.creatorName}] {d.titleCandidates[d.selectedTitleIndex]?.title || d.topic}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                {activeDraft && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => handleDeleteDraft(activeDraft.id)}
                  >
                    <Trash2 size={14} />
                    删除草稿
                  </button>
                )}
              </div>
            </div>
          )}

          {!activeDraft ? (
            <div className="panel">
              <div className="empty-slot" style={{ padding: 48 }}>
                <div style={{ fontWeight: 500, color: 'var(--text)', marginBottom: 6 }}>
                  {generating
                    ? `正在模仿「${selectedCreator?.name || ''}」的风格原创撰写中...`
                    : `已就绪：准备按「${selectedCreator?.name || '所选博主'}」的风格开始新创作`}
                </div>
                {generating
                  ? '可在上方实时进度面板查看当前阶段（AI 撰写 → 防抄袭查重 → 分镜规划）。'
                  : '在左侧点击「AI 挖掘 5 个超越式原创选题」或直接输入新选题，点击「生成超越式原创笔记」即可开始；如需查看旧稿，可在上方下拉框随时切回。'}
              </div>
            </div>
          ) : (
            <>
              {/* Anti-Plagiarism Originality Panel */}
              <div className="panel">
                <div className="panel-header" style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {activeDraft.originality.verdict === 'safe' ? (
                      <ShieldCheck size={18} color="var(--positive)" />
                    ) : (
                      <ShieldAlert size={18} color="var(--warning)" />
                    )}
                    <h2 className="panel-title">防抄袭原创度检测</h2>
                  </div>
                  <span
                    className={`pill ${
                      activeDraft.originality.verdict === 'safe'
                        ? 'pill-positive'
                        : activeDraft.originality.verdict === 'review'
                          ? 'pill-warning'
                          : 'pill-negative'
                    }`}
                  >
                    {activeDraft.originality.verdict === 'safe'
                      ? '原创安全 · 可直接配图发布'
                      : activeDraft.originality.verdict === 'review'
                        ? '建议微调个别重合句'
                        : '重合度偏高 · 建议重写'}
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 12,
                    marginTop: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>综合原创度</div>
                    <div className="num" style={{ fontSize: 24, fontWeight: 600 }}>
                      {activeDraft.originality.originalityScore.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>与原样本最高重合</div>
                    <div className="num" style={{ fontSize: 24, fontWeight: 400 }}>
                      {activeDraft.originality.maxSimilarity.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>已比对样本数</div>
                    <div className="num" style={{ fontSize: 24, fontWeight: 400 }}>
                      {activeDraft.originality.matches.length} 篇
                    </div>
                  </div>
                </div>

                <div className="originality-bar-track">
                  <div
                    className="originality-bar-fill"
                    style={{
                      width: `${activeDraft.originality.originalityScore}%`,
                      background:
                        activeDraft.originality.verdict === 'safe'
                          ? 'var(--positive)'
                          : activeDraft.originality.verdict === 'review'
                            ? '#d97706'
                            : 'var(--negative)',
                    }}
                  />
                </div>

                {activeDraft.originality.flaggedPhrases.length > 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--warning)', marginTop: 8 }}>
                    发现较长相似片段，建议换一种说法：
                    {activeDraft.originality.flaggedPhrases.map((p) => `「${p}」`).join(' ')}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                    未检出连续 8 字以上的雷同句子，已确保与「{activeDraft.creatorName}」的历史样本拉开内容边界。
                  </div>
                )}
              </div>

              {/* Upgrade Highlights */}
              {activeDraft.upgradeHighlights.length > 0 && (
                <div
                  className="panel"
                  style={{ borderColor: '#f3d1d7', background: 'var(--accent-soft)', padding: 16 }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#9e1b30', marginBottom: 8 }}>
                    相对原博主的「超越升级点」
                  </div>
                  <ul className="plain-list">
                    {activeDraft.upgradeHighlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Title & Body Editor */}
              <div className="panel">
                <div className="panel-header">
                  <h2 className="panel-title">标题候选与正文精修</h2>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveDraftEdits}
                    disabled={savingEdit}
                  >
                    <Save size={14} />
                    {savingEdit ? '保存并查重...' : '保存并重新查重'}
                  </button>
                </div>

                {saveToast && <div className="notice-box notice-positive">{saveToast}</div>}

                <div className="field">
                  <span className="field-label">点击选用最满意的爆款标题</span>
                  <div>
                    {activeDraft.titleCandidates.map((cand, idx) => (
                      <div
                        key={idx}
                        className={`title-option ${editTitleIndex === idx ? 'selected' : ''}`}
                        onClick={() => setEditTitleIndex(idx)}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            marginBottom: 4,
                          }}
                        >
                          <span style={{ fontWeight: 600, fontSize: 14 }}>{cand.title}</span>
                          <span className="pill pill-neutral">{cand.hookType}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{cand.rationale}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="edit-body">
                    <span>正文内容</span>
                    <span className="field-hint num">{editBody.length} 字</span>
                  </label>
                  <textarea
                    id="edit-body"
                    className="textarea"
                    rows={12}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="edit-tags">
                    <span>推荐话题标签</span>
                  </label>
                  <input
                    id="edit-tags"
                    className="input"
                    value={editTagsText}
                    onChange={(e) => setEditTagsText(e.target.value)}
                  />
                </div>

                <div
                  style={{
                    marginTop: 16,
                    paddingTop: 14,
                    borderTop: '1px solid var(--rule)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} color="var(--positive)" />
                    已同步规划好 {activeDraft.slides.length} 页 3:4 配图分镜与 AI 生图 Prompt
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    onClick={() => onGoVisual(activeDraft.id)}
                  >
                    下一步：生成配图与预览发布
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
