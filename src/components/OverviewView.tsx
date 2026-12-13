import React from 'react';
import { ArrowRight, Dna, PenLine, Settings2, Image as ImageIcon } from 'lucide-react';
import type { ClientConfigResponse } from '../lib/api';
import type { CreatorProfile, NoteDraft } from '../../shared/types';

interface OverviewViewProps {
  creators: CreatorProfile[];
  drafts: NoteDraft[];
  config: ClientConfigResponse | null;
  onSelectCreatorAndInspect: (creatorId: string) => void;
  onStartWriting: (creatorId: string) => void;
  onOpenDraftVisual: (draftId: string) => void;
  onOpenSettings: () => void;
  onOpenCreators: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  creators,
  drafts,
  config,
  onSelectCreatorAndInspect,
  onStartWriting,
  onOpenDraftVisual,
  onOpenSettings,
  onOpenCreators,
}) => {
  const analyzedCount = creators.filter((c) => Boolean(c.styleDNA)).length;
  const publishedCount = drafts.filter((d) => d.status === 'published').length;
  const avgOriginality =
    drafts.length > 0
      ? Math.round(
          (drafts.reduce((sum, d) => sum + d.originality.originalityScore, 0) / drafts.length) * 10
        ) / 10
      : null;

  const textReady = Boolean(config?.text.hasKey);
  const imageReady = Boolean(config?.image.hasKey);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">创作总览</h1>
          <p className="page-subtitle">
            {textReady
              ? `当前已建档 ${creators.length} 位对标博主（${analyzedCount} 位已拆解风格 DNA），可直接挑选一位开始超越式原创。`
              : '尚未配置大模型 API Key，请先前往「模型与配置」填入 Gemini 或 OpenAI 密钥即可启用全部 AI 能力。'}
          </p>
        </div>
        <div className="page-actions">
          {!textReady ? (
            <button type="button" className="btn btn-accent btn-lg" onClick={onOpenSettings}>
              <Settings2 size={15} />
              先去配置 Gemini / OpenAI
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => onStartWriting(creators[0]?.id || '')}
              disabled={creators.length === 0}
            >
              <PenLine size={15} />
              新建超越式原创笔记
            </button>
          )}
        </div>
      </div>

      {/* Divided 4-Cell KPI Strip (Strictly computed from real local data) */}
      <div className="kpi-strip">
        <div className="kpi-cell">
          <div className="kpi-label">对标博主库</div>
          <div className="kpi-value">
            {creators.length}
            <span className="kpi-unit">位</span>
          </div>
          <div className="kpi-caption">已拆解风格 DNA：{analyzedCount} 位</div>
        </div>
        <div className="kpi-cell">
          <div className="kpi-label">累计参考样本</div>
          <div className="kpi-value">
            {creators.reduce((sum, c) => sum + c.notes.length, 0)}
            <span className="kpi-unit">篇</span>
          </div>
          <div className="kpi-caption">用于风格提取与原创查重</div>
        </div>
        <div className="kpi-cell">
          <div className="kpi-label">原创笔记草稿</div>
          <div className="kpi-value">
            {drafts.length}
            <span className="kpi-unit">篇</span>
          </div>
          <div className="kpi-caption">已完成发布：{publishedCount} 篇</div>
        </div>
        <div className="kpi-cell">
          <div className="kpi-label">平均防抄袭原创度</div>
          <div className="kpi-value">
            {avgOriginality !== null ? `${avgOriginality.toFixed(1)}%` : '—'}
          </div>
          <div className="kpi-caption">
            {avgOriginality !== null ? '基于 4-gram 片段实测' : '生成首篇草稿后自动计算'}
          </div>
        </div>
      </div>

      <div className="overview-grid">
        {/* Main Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Benchmark Creators Table */}
          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">对标博主快速选用</h2>
              <button type="button" className="btn btn-ghost" onClick={onOpenCreators}>
                管理全部博主
                <ArrowRight size={14} />
              </button>
            </div>

            {creators.length === 0 ? (
              <div className="empty-slot">尚未添加对标博主，前往博主库创建第一位学习对象。</div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>博主与赛道</th>
                      <th className="num col-desktop-only">样本数</th>
                      <th className="num col-desktop-only">均赞</th>
                      <th className="col-desktop-only">风格 DNA</th>
                      <th className="num">快捷动作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creators.slice(0, 6).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div
                              className="creator-avatar"
                              style={{
                                width: 30,
                                height: 30,
                                fontSize: 13,
                                background: `hsl(${c.avatarHue}, 52%, 93%)`,
                                color: `hsl(${c.avatarHue}, 55%, 28%)`,
                              }}
                            >
                              {c.avatarInitial}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <button
                                type="button"
                                onClick={() => onSelectCreatorAndInspect(c.id)}
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  padding: 0,
                                  fontWeight: 500,
                                  color: 'var(--text)',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {c.name}
                              </button>
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                {c.niche}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="num col-desktop-only">{c.notes.length}</td>
                        <td className="num col-desktop-only">
                          {c.avgLikes > 0 ? c.avgLikes.toLocaleString() : '—'}
                        </td>
                        <td className="col-desktop-only">
                          <span
                            className={`pill ${c.styleDNA ? 'pill-positive' : 'pill-neutral'}`}
                          >
                            {c.styleDNA ? '已拆解' : '待拆解'}
                          </span>
                        </td>
                        <td className="num">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn col-desktop-only"
                              style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                              onClick={() => onSelectCreatorAndInspect(c.id)}
                            >
                              <Dna size={12} />
                              风格
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                              onClick={() => onStartWriting(c.id)}
                            >
                              模仿创作
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Drafts Table */}
          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">近期原创笔记草稿</h2>
              <span className="panel-meta num">{drafts.length} 篇</span>
            </div>

            {drafts.length === 0 ? (
              <div className="empty-slot">
                还没有生成过草稿。挑选上方任意一位对标博主点击「模仿创作」，即可体验完整的原创仿写 + 自动出图流程。
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>笔记标题与对标博主</th>
                      <th className="num">原创度</th>
                      <th className="num col-desktop-only">配图页</th>
                      <th className="col-desktop-only">状态</th>
                      <th className="num">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drafts.slice(0, 6).map((d) => {
                      const title = d.titleCandidates[d.selectedTitleIndex]?.title || d.topic;
                      return (
                        <tr key={d.id}>
                          <td>
                            <div style={{ fontWeight: 500 }}>{title}</div>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                              学习对象：{d.creatorName}
                            </div>
                          </td>
                          <td className="num">
                            <span
                              className={`pill ${
                                d.originality.verdict === 'safe' ? 'pill-positive' : 'pill-warning'
                              }`}
                            >
                              {d.originality.originalityScore.toFixed(1)}%
                            </span>
                          </td>
                          <td className="num col-desktop-only">{d.slides.length} 张</td>
                          <td className="col-desktop-only">
                            <span
                              className={`pill ${
                                d.status === 'published'
                                  ? 'pill-positive'
                                  : d.status === 'visual-ready'
                                    ? 'pill-accent'
                                    : 'pill-neutral'
                              }`}
                            >
                              {d.status === 'published'
                                ? '已发布'
                                : d.status === 'visual-ready'
                                  ? '配图就绪'
                                  : '文案草稿'}
                            </span>
                          </td>
                          <td className="num">
                            <button
                              type="button"
                              className="btn"
                              style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                              onClick={() => onOpenDraftVisual(d.id)}
                            >
                              <ImageIcon size={12} />
                              配图/发布
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Rail (360px) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel" style={{ padding: 18 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <h2 className="panel-title" style={{ fontSize: 15 }}>
                模型与通道状态
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 26, padding: '0 6px', fontSize: 12 }}
                onClick={onOpenSettings}
              >
                去配置
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>文本推理引擎</span>
                <span className={`pill ${textReady ? 'pill-positive' : 'pill-warning'}`}>
                  {textReady
                    ? config?.text.provider === 'agy-cli'
                      ? 'Antigravity 订阅 · 免 Key'
                      : config?.text.provider === 'codex-cli'
                        ? 'Codex 订阅 · 免 Key'
                        : `${config?.text.provider.toUpperCase()} · 已就绪`
                    : '待填入 API Key'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>当前文本模型</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  {config?.text.model || '—'}
                </span>
              </div>
              <div
                style={{
                  borderTop: '1px solid var(--rule)',
                  paddingTop: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ color: 'var(--muted)' }}>AI 生图引擎</span>
                <span className={`pill ${imageReady ? 'pill-positive' : 'pill-warning'}`}>
                  {imageReady
                    ? config?.image.provider === 'agy-cli'
                      ? 'Nano Banana 订阅 · 免 Key'
                      : `${config?.image.provider.toUpperCase()} · 已就绪`
                    : '待填入 API Key'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--muted)' }}>当前生图模型</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  {config?.image.model || '—'}
                </span>
              </div>
              <div
                style={{
                  borderTop: '1px solid var(--rule)',
                  paddingTop: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ color: 'var(--muted)' }}>小红书 MCP 通道</span>
                <span className="pill pill-neutral">
                  {config?.publish.mcpEnabled ? '已开启直推' : '本地导出模式'}
                </span>
              </div>
            </div>
          </div>

          <div className="panel" style={{ padding: 18 }}>
            <h2 className="panel-title" style={{ fontSize: 15, marginBottom: 12 }}>
              标准超越工作流
            </h2>
            <ol className="plain-list" style={{ gap: 10 }}>
              <li>
                <strong>配置模型密钥：</strong>在设置页填入 Gemini 或 OpenAI Key，文本与生图可混搭。
              </li>
              <li>
                <strong>拆解对标博主：</strong>导入喜欢博主的 2-5 篇高赞笔记，提取风格 DNA 与超越切入点。
              </li>
              <li>
                <strong>超越式原创仿写：</strong>AI 挖掘不撞题的新角度，生成高密度内容并自动检测防抄袭原创度。
              </li>
              <li>
                <strong>自动生图与发布：</strong>用 Gemini Nano Banana / OpenAI 生成 3:4 配图或高清干货卡片，预览无误后导出或直发。
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
