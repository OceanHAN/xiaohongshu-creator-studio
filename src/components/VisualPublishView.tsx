import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LogIn,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { api, type ClientConfigResponse, type XhsSessionStatus } from '../lib/api';
import { downloadSlidePng, renderSlideToCanvas, renderSlideToDataUrl } from '../lib/cardRenderer';
import type { NoteDraft, SlideAsset } from '../../shared/types';

interface VisualPublishViewProps {
  drafts: NoteDraft[];
  activeDraftId: string | null;
  config: ClientConfigResponse | null;
  onSelectDraft: (id: string) => void;
  onRefresh: () => Promise<void>;
  onOpenSettings: () => void;
}

const TEMPLATES: Array<{ id: SlideAsset['template']; label: string }> = [
  { id: 'editorial-cover', label: '杂志封面' },
  { id: 'checklist-card', label: '干货清单' },
  { id: 'comparison-card', label: '双栏对比' },
  { id: 'quote-card', label: '深色金句' },
];

const ACCENT_PRESETS = ['#D92D47', '#131416', '#1E7B4F', '#1B6C80', '#9A3412'];

export const VisualPublishView: React.FC<VisualPublishViewProps> = ({
  drafts,
  activeDraftId,
  config,
  onSelectDraft,
  onRefresh,
  onOpenSettings,
}) => {
  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) || drafts[0] || null,
    [drafts, activeDraftId]
  );

  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [localSlides, setLocalSlides] = useState<SlideAsset[]>([]);
  const [generatingSlideId, setGeneratingSlideId] = useState<string | null>(null);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<{
    current: number;
    total: number;
    label: string;
    startedAt: number;
  } | null>(null);
  const [genElapsed, setGenElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [xhsSession, setXhsSession] = useState<XhsSessionStatus | null>(null);
  const [bindingXhs, setBindingXhs] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!genProgress) {
      setGenElapsed(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGenElapsed(Math.floor((Date.now() - genProgress.startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [genProgress]);

  useEffect(() => {
    api.getXhsSession().then(setXhsSession).catch(() => {});
  }, [showPublishConfirm]);

  useEffect(() => {
    if (!activeDraft) {
      setLocalSlides([]);
      return;
    }
    setLocalSlides(activeDraft.slides);
    setSelectedSlideIdx((prev) =>
      prev < activeDraft.slides.length ? prev : 0
    );
  }, [activeDraft?.id, activeDraft?.updatedAt]);

  const currentSlide = localSlides[selectedSlideIdx] || null;
  const activeTitle = activeDraft
    ? activeDraft.titleCandidates[activeDraft.selectedTitleIndex]?.title || activeDraft.topic
    : '';

  // Render live 3:4 preview canvas whenever slide edits change
  useEffect(() => {
    if (!previewCanvasRef.current || !currentSlide || !activeDraft) return;
    renderSlideToCanvas(
      previewCanvasRef.current,
      currentSlide,
      localSlides.length,
      `对标学习 · ${activeDraft.creatorName}`
    );
  }, [currentSlide, localSlides.length, activeDraft]);

  const updateCurrentSlide = (patch: Partial<SlideAsset>) => {
    setLocalSlides((prev) =>
      prev.map((s, idx) => (idx === selectedSlideIdx ? { ...s, ...patch } : s))
    );
  };

  const persistSlides = async (nextSlides?: SlideAsset[]) => {
    if (!activeDraft) return;
    await api.updateDraft(activeDraft.id, { slides: nextSlides || localSlides });
    await onRefresh();
  };

  const handleGenerateOneImage = async (slide: SlideAsset) => {
    if (!activeDraft) return;
    setGeneratingSlideId(slide.id);
    setGenProgress({
      current: 1,
      total: 1,
      label: `正在生成 P${slide.index} 实拍配图：《${slide.headline.slice(0, 16)}》`,
      startedAt: Date.now(),
    });
    setError(null);
    try {
      await persistSlides();
      await api.generateSlideImage(activeDraft.id, slide.id, slide.imagePrompt);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 生图失败');
    } finally {
      setGeneratingSlideId(null);
      setGenProgress(null);
    }
  };

  const handleGenerateAllImages = async () => {
    if (!activeDraft) return;
    setBatchGenerating(true);
    setError(null);
    const startedAt = Date.now();
    try {
      await persistSlides();
      for (let i = 0; i < localSlides.length; i += 1) {
        const slide = localSlides[i];
        setSelectedSlideIdx(i);
        setGeneratingSlideId(slide.id);
        setGenProgress({
          current: i + 1,
          total: localSlides.length,
          label: `正在用 Nano Banana 生成第 ${i + 1}/${localSlides.length} 张：《${slide.headline.slice(0, 16)}》`,
          startedAt,
        });
        await api.generateSlideImage(activeDraft.id, slide.id, slide.imagePrompt);
        await onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量生图过程中出错');
    } finally {
      setGeneratingSlideId(null);
      setBatchGenerating(false);
      setGenProgress(null);
    }
  };

  const applyAllSlidesMode = async (mode: 'photo-series' | 'card-series') => {
    const next = localSlides.map((s, idx) => ({
      ...s,
      overlayMode:
        mode === 'photo-series'
          ? ((idx === 0 ? 'ai-photo-with-type' : 'ai-photo-clean') as SlideAsset['overlayMode'])
          : ('card-only' as SlideAsset['overlayMode']),
    }));
    setLocalSlides(next);
    await persistSlides(next);
  };

  const handleDownloadCurrent = async () => {
    if (!currentSlide || !activeDraft) return;
    await downloadSlidePng(
      currentSlide,
      localSlides.length,
      `对标学习 · ${activeDraft.creatorName}`,
      `xhs-p${currentSlide.index}-${activeDraft.id.slice(-4)}.png`
    );
  };

  const handleDownloadAll = async () => {
    if (!activeDraft) return;
    for (const s of localSlides) {
      await downloadSlidePng(
        s,
        localSlides.length,
        `对标学习 · ${activeDraft.creatorName}`,
        `xhs-p${s.index}-${activeDraft.id.slice(-4)}.png`
      );
    }
  };

  const handleCopyFullNote = async () => {
    if (!activeDraft) return;
    const text = `${activeTitle}\n\n${activeDraft.body}\n\n${activeDraft.tags.join(' ')}`.trim();
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleBrowserPublish = async (autoClickPublish: boolean) => {
    if (!activeDraft) return;
    setPublishing(true);
    setError(null);
    setPublishNotice(null);
    try {
      // Render every slide to exact 1080x1440 PNG matching the preview
      const renderedImagesBase64: string[] = [];
      for (const s of localSlides) {
        const dataUrl = await renderSlideToDataUrl(
          s,
          localSlides.length,
          `对标学习 · ${activeDraft.creatorName}`
        );
        renderedImagesBase64.push(dataUrl);
      }
      const res = await api.publishDraftBrowser(activeDraft.id, {
        renderedImagesBase64,
        autoClickPublish,
      });
      await onRefresh();
      setShowPublishConfirm(false);
      setPublishNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : '自动填表发布失败');
    } finally {
      setPublishing(false);
    }
  };

  const handleBindXhsInline = async () => {
    setBindingXhs(true);
    setError(null);
    try {
      await api.openXhsLogin();
      const s = await api.getXhsSession();
      setXhsSession(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定小红书账号失败');
    } finally {
      setBindingXhs(false);
    }
  };

  const handleConfirmPublish = async (mode: 'mcp' | 'mark-published') => {
    if (!activeDraft) return;
    setPublishing(true);
    setError(null);
    setPublishNotice(null);
    try {
      const res = await api.publishDraft(activeDraft.id, mode);
      await onRefresh();
      setShowPublishConfirm(false);
      setPublishNotice(res.draft.publishLog || '发布状态已更新。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '发布失败');
    } finally {
      setPublishing(false);
    }
  };

  if (!activeDraft) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">配图工坊与发布中心</h1>
            <p className="page-subtitle">
              生成 3:4 高清 AI 配图或干货排版卡片，在手机视图核验效果后一键导出或推送发布。
            </p>
          </div>
        </div>
        <div className="panel">
          <div className="empty-slot" style={{ padding: 48 }}>
            暂无可配图的草稿。请先前往左侧「原创仿写」生成一篇笔记。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">配图工坊与发布中心</h1>
          <p className="page-subtitle">
            支持 Gemini / OpenAI 自动生成 3:4 实拍视觉图，也可即时渲染 1080×1440 干货轮播卡片并预览发布。
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={handleGenerateAllImages}
            disabled={batchGenerating || Boolean(generatingSlideId)}
          >
            <Sparkles size={14} />
            {batchGenerating ? '批量生图中...' : '一键 AI 生成全部配图'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={handleDownloadAll}
          >
            <Download size={14} />
            导出全部 PNG ({localSlides.length})
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowPublishConfirm(true)}
          >
            <Send size={14} />
            确认并发布
          </button>
        </div>
      </div>

      {/* Draft selector strip */}
      <div
        className="panel"
        style={{
          padding: '12px 16px',
          marginBottom: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>当前草稿</span>
          <select
            className="select"
            style={{ height: 32, fontSize: 13 }}
            value={activeDraft.id}
            onChange={(e) => onSelectDraft(e.target.value)}
          >
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                [{d.creatorName}] {d.titleCandidates[d.selectedTitleIndex]?.title || d.topic}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className={`pill ${
              activeDraft.originality.verdict === 'safe' ? 'pill-positive' : 'pill-warning'
            }`}
          >
            原创度 {activeDraft.originality.originalityScore.toFixed(1)}%
          </span>
          <span className="pill pill-neutral">
            生图引擎：
            {config?.image.provider === 'agy-cli'
              ? 'Nano Banana 本地订阅（免 Key）'
              : `${config?.image.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${config?.image.model}`}
          </span>
        </div>
      </div>

      {error && (
        <div
          className="notice-box notice-negative"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{error}</span>
          {error.includes('API Key') && (
            <button type="button" className="btn" onClick={onOpenSettings}>
              去配置生图 Key
            </button>
          )}
        </div>
      )}

      {publishNotice && <div className="notice-box notice-positive">{publishNotice}</div>}

      {/* Live AI Image Generation Progress Banner */}
      {genProgress && (
        <div
          className="panel"
          style={{
            padding: 16,
            marginBottom: 18,
            background: '#fafafa',
            borderColor: '#f3d1d7',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="pill pill-accent">AI 生图中</span>
              <strong style={{ fontSize: 13 }}>{genProgress.label}</strong>
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {genProgress.current} / {genProgress.total} 张 · 已用时 {genElapsed}s
            </span>
          </div>
          <div className="originality-bar-track" style={{ margin: '6px 0 4px' }}>
            <div
              className="originality-bar-fill"
              style={{
                width: `${Math.round(((genProgress.current - 0.35) / genProgress.total) * 100)}%`,
                background: 'var(--accent)',
              }}
            />
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            每张高清实拍图约需 20–35 秒，生成完一张会自动刷新到右侧小红书预览框中。
          </div>
        </div>
      )}

      {/* Clear reminder when no AI images have been generated yet */}
      {!genProgress && localSlides.every((s) => !s.generatedImageUrl) && (
        <div
          className="notice-box notice-warning"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            当前这组笔记的 <strong>{localSlides.length} 张 AI 实拍配图尚未生成</strong>（右侧现在仅预览文字模板）。点击右侧按钮即可按提示词一键生成与文案场景完全匹配的实拍组图。
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-accent"
              onClick={handleGenerateAllImages}
              disabled={batchGenerating || Boolean(generatingSlideId)}
            >
              <Sparkles size={14} />
              立即生成全部 {localSlides.length} 张实拍配图
            </button>
          </div>
        </div>
      )}

      <div className="visual-grid">
        {/* Left: Slide Editor & AI Image Controls */}
        <div className="panel">
          {/* Slide selector tabs */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {localSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`btn ${idx === selectedSlideIdx ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedSlideIdx(idx)}
                >
                  P{s.index} {s.role === 'cover' ? '封面' : s.role === 'summary' ? '总结' : '内页'}
                  {s.generatedImageUrl && (
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: idx === selectedSlideIdx ? '#6ee7b7' : 'var(--positive)',
                        display: 'inline-block',
                      }}
                    />
                  )}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn"
                style={{ fontSize: 12 }}
                onClick={() => applyAllSlidesMode('photo-series')}
              >
                全组切为实拍摄影风
              </button>
              <button
                type="button"
                className="btn"
                style={{ fontSize: 12 }}
                onClick={() => applyAllSlidesMode('card-series')}
              >
                全组切为干货卡片风
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => persistSlides()}
              >
                保存分镜改动
              </button>
            </div>
          </div>

          {currentSlide && (
            <div>
              {/* Visual mode switcher */}
              <div className="field">
                <span className="field-label">当前页出图方式</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`strategy-chip ${
                      currentSlide.overlayMode === 'card-only' ? 'selected' : ''
                    }`}
                    onClick={() => updateCurrentSlide({ overlayMode: 'card-only' })}
                  >
                    干货排版卡片（零中文乱码）
                  </button>
                  <button
                    type="button"
                    className={`strategy-chip ${
                      currentSlide.overlayMode === 'ai-photo-with-type' ? 'selected' : ''
                    }`}
                    onClick={() => updateCurrentSlide({ overlayMode: 'ai-photo-with-type' })}
                  >
                    AI 配图 + 杂志封面大字
                  </button>
                  <button
                    type="button"
                    className={`strategy-chip ${
                      currentSlide.overlayMode === 'ai-photo-clean' ? 'selected' : ''
                    }`}
                    onClick={() => updateCurrentSlide({ overlayMode: 'ai-photo-clean' })}
                  >
                    纯 AI 视觉图
                  </button>
                </div>
              </div>

              {/* AI Image Generation Block */}
              <div
                style={{
                  background: 'var(--raised)',
                  borderRadius: 8,
                  padding: 14,
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    AI 生图提示词（Prompt）
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleGenerateOneImage(currentSlide)}
                    disabled={generatingSlideId === currentSlide.id || batchGenerating}
                  >
                    <ImageIcon size={14} />
                    {generatingSlideId === currentSlide.id
                      ? 'AI 生图中...'
                      : currentSlide.generatedImageUrl
                        ? '重新 AI 生成此图'
                        : 'AI 生成此页配图'}
                  </button>
                </div>
                <textarea
                  className="textarea mono"
                  rows={3}
                  style={{ fontSize: 12 }}
                  value={currentSlide.imagePrompt}
                  onChange={(e) => updateCurrentSlide({ imagePrompt: e.target.value })}
                />
                {currentSlide.errorMessage && (
                  <div style={{ fontSize: 12, color: 'var(--negative)', marginTop: 6 }}>
                    上次生图报错：{currentSlide.errorMessage}
                  </div>
                )}
              </div>

              {/* Card Typography Controls */}
              <div className="field-row">
                <div className="field">
                  <label className="field-label" htmlFor="s-template">
                    <span>卡片版式风格</span>
                  </label>
                  <select
                    id="s-template"
                    className="select"
                    value={currentSlide.template}
                    onChange={(e) =>
                      updateCurrentSlide({
                        template: e.target.value as SlideAsset['template'],
                      })
                    }
                  >
                    {TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <span className="field-label">点缀主色</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 38 }}>
                    {ACCENT_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`选择颜色 ${hex}`}
                        onClick={() => updateCurrentSlide({ accentColor: hex })}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: hex,
                          border:
                            currentSlide.accentColor === hex
                              ? '2px solid var(--text)'
                              : '1px solid var(--border)',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="s-head">
                  <span>画面主标题</span>
                </label>
                <input
                  id="s-head"
                  className="input"
                  value={currentSlide.headline}
                  onChange={(e) => updateCurrentSlide({ headline: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="s-sub">
                  <span>副标题 / 补充金句</span>
                </label>
                <input
                  id="s-sub"
                  className="input"
                  value={currentSlide.subheadline}
                  onChange={(e) => updateCurrentSlide({ subheadline: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="s-bullets">
                  <span>卡片要点清单（每行一条，最多 5 条）</span>
                </label>
                <textarea
                  id="s-bullets"
                  className="textarea"
                  rows={4}
                  value={(currentSlide.bullets || []).join('\n')}
                  onChange={(e) =>
                    updateCurrentSlide({
                      bullets: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                    })
                  }
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  <Layers size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  导出分辨率固定为 1080 × 1440 px（3:4 小红书高清标准）
                </span>
                <button type="button" className="btn" onClick={handleDownloadCurrent}>
                  <Download size={14} />
                  下载本页 PNG
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Xiaohongshu Mobile Preview + Export/Publish */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="xhs-phone-frame" data-ui="true">
            <div className="xhs-phone-topbar">
              <span style={{ fontWeight: 600 }}>小红书笔记预览</span>
              <span className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>
                {selectedSlideIdx + 1} / {localSlides.length}
              </span>
            </div>

            <div className="xhs-slide-stage">
              {currentSlide &&
              !currentSlide.generatedImageUrl &&
              currentSlide.overlayMode !== 'card-only' ? (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    background: '#191a1d',
                    color: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 24,
                    textAlign: 'center',
                    gap: 12,
                  }}
                >
                  <ImageIcon size={32} color="#d92d47" />
                  <div style={{ fontSize: 15, fontWeight: 600 }}>
                    P{currentSlide.index} 实拍图待生成
                  </div>
                  <div style={{ fontSize: 12, color: '#b5b8be', lineHeight: 1.55 }}>
                    {currentSlide.headline}
                    <br />
                    {currentSlide.subheadline}
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    onClick={() => handleGenerateOneImage(currentSlide)}
                    disabled={generatingSlideId === currentSlide.id || batchGenerating}
                  >
                    <Sparkles size={14} />
                    {generatingSlideId === currentSlide.id ? '正在生成中...' : '生成此页 AI 实拍图'}
                  </button>
                </div>
              ) : (
                <canvas ref={previewCanvasRef} />
              )}
              {localSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="上一张"
                    onClick={() =>
                      setSelectedSlideIdx((i) => (i > 0 ? i - 1 : localSlides.length - 1))
                    }
                    style={{
                      position: 'absolute',
                      left: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'rgba(19,20,22,0.55)',
                      color: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="下一张"
                    onClick={() =>
                      setSelectedSlideIdx((i) => (i < localSlides.length - 1 ? i + 1 : 0))
                    }
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'rgba(19,20,22,0.55)',
                      color: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>

            <div className="xhs-slide-dots">
              {localSlides.map((s, idx) => (
                <span
                  key={s.id}
                  className={`xhs-dot ${idx === selectedSlideIdx ? 'active' : ''}`}
                />
              ))}
            </div>

            <div className="xhs-note-body">
              <h3 className="xhs-note-title">{activeTitle}</h3>
              <div className="xhs-note-text">{activeDraft.body}</div>
              <div className="xhs-note-tags">
                {activeDraft.tags.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Publish Action Card */}
          <div className="panel" style={{ padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>快捷发布操作</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn" style={{ width: '100%' }} onClick={handleCopyFullNote}>
                {copied ? <Check size={14} color="var(--positive)" /> : <Copy size={14} />}
                {copied ? '已复制完整标题、正文与标签' : '一键复制完整发布文案'}
              </button>
              <button
                type="button"
                className="btn"
                style={{ width: '100%' }}
                onClick={handleDownloadAll}
              >
                <Download size={14} />
                批量下载 {localSlides.length} 张高清 PNG 图片
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => setShowPublishConfirm(true)}
              >
                <Send size={14} />
                发送到我的小红书账号
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Publish Confirmation Modal (Safety Check) */}
      {showPublishConfirm && (
        <div className="modal-backdrop" onClick={() => setShowPublishConfirm(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">发布前安全复核清单</h2>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label="关闭复核弹窗"
                onClick={() => setShowPublishConfirm(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 14,
                marginBottom: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>发布标题</span>
                <strong style={{ maxWidth: 320, textAlign: 'right' }}>{activeTitle}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>防抄袭原创度</span>
                <span
                  className={`pill ${
                    activeDraft.originality.verdict === 'safe' ? 'pill-positive' : 'pill-warning'
                  }`}
                >
                  <ShieldCheck size={12} />
                  {activeDraft.originality.originalityScore.toFixed(1)}%
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>轮播配图张数</span>
                <span className="num">
                  {localSlides.length} 张（AI 图已生成{' '}
                  {localSlides.filter((s) => Boolean(s.generatedImageUrl)).length} 张）
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>目标发布账号</span>
                {xhsSession?.loggedIn ? (
                  <span className="pill pill-positive">
                    {xhsSession.account?.nickname || '已登录小红书账号'}
                    {xhsSession.account?.redId ? ` (${xhsSession.account.redId})` : ''}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 26, fontSize: 12 }}
                    onClick={handleBindXhsInline}
                    disabled={bindingXhs}
                  >
                    <LogIn size={12} />
                    {bindingXhs ? '等待扫码中...' : '未绑定 · 点此扫码绑定我的号'}
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>发布方式</span>
                <span>本机 Chrome 创作者中心自动上传图文</span>
              </div>
            </div>

            <div className="notice-box notice-warning">
              防风控提示：推荐点击「自动填表并打开创作者中心预览」，系统会自动传好全部 1080×1440 图片并填好标题正文，你在浏览器里确认账号和内容无误后再亲手点「发布」。
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={() => setShowPublishConfirm(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn"
                disabled={publishing}
                onClick={() => handleConfirmPublish('mark-published')}
              >
                仅标记已发布
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={publishing}
                onClick={() => handleBrowserPublish(false)}
              >
                <ExternalLink size={14} />
                {publishing ? '正在上传图文到创作者中心...' : '自动填表并打开预览（推荐）'}
              </button>
              <button
                type="button"
                className="btn btn-accent"
                disabled={publishing}
                onClick={() => handleBrowserPublish(true)}
              >
                <Send size={14} />
                {publishing ? '正在发布...' : '全自动一键直发'}
              </button>
              {config?.publish.mcpEnabled && (
                <button
                  type="button"
                  className="btn"
                  disabled={publishing}
                  onClick={() => handleConfirmPublish('mcp')}
                >
                  通过 MCP 推送
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
