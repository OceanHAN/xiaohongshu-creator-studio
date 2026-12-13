import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, LogIn, LogOut, PlugZap, Save, Sparkles, Image as ImageIcon, Send, UserCheck } from 'lucide-react';
import { api, type ClientConfigResponse, type XhsSessionStatus } from '../lib/api';
import type { ImageProviderType, TextProviderType } from '../../shared/types';

interface SettingsViewProps {
  config: ClientConfigResponse | null;
  onConfigSaved: () => Promise<void>;
}

const TEXT_MODEL_PRESETS: Record<TextProviderType, Array<{ value: string; label: string }>> = {
  'agy-cli': [
    { value: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium · 均衡推荐)' },
    { value: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High · 高质量创作)' },
    { value: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium · 深度拆解)' },
    { value: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium · 细腻文风)' },
    { value: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium · 顶级创意)' },
  ],
  'codex-cli': [
    { value: 'gpt-5.4', label: 'gpt-5.4（ChatGPT 订阅推荐）' },
    { value: 'gpt-5.3-codex', label: 'gpt-5.3-codex（Codex 均衡模型）' },
    { value: 'gpt-5.2-codex', label: 'gpt-5.2-codex（稳定兼容）' },
    { value: 'default', label: '跟随 ~/.codex/config.toml 默认配置' },
  ],
  gemini: [
    { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen（速度快且均衡）' },
    { value: 'gemini-4-neon', label: 'gemini-4-neon（旗舰高智商）' },
    { value: 'gemini-4-carbon', label: 'gemini-4-carbon（深度分析）' },
    { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（轻量极速）' },
  ],
  openai: [
    { value: 'gpt-4.1', label: 'gpt-4.1（通用高稳定）' },
    { value: 'gpt-4o', label: 'gpt-4o（均衡多模态）' },
    { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini（高性价比）' },
    { value: 'deepseek-chat', label: 'deepseek-chat（兼容接口示例）' },
  ],
};

const IMAGE_MODEL_PRESETS: Record<ImageProviderType, Array<{ value: string; label: string }>> = {
  'agy-cli': [
    { value: 'nano-banana-subscription', label: 'Nano Banana（本地 Antigravity 订阅 · 免 API Key）' },
  ],
  gemini: [
    { value: 'gemini-nano-banana-2.1', label: 'gemini-nano-banana-2.1（Nano Banana 2.1）' },
    { value: 'gemini-nano-banana-3', label: 'gemini-nano-banana-3（Nano Banana 3）' },
    { value: 'gemini-3-pro-image', label: 'gemini-3-pro-image（Nano Banana Pro）' },
    { value: 'gemini-3.1-flash-lite-image', label: 'gemini-3.1-flash-lite-image（极速草图）' },
  ],
  openai: [
    { value: 'gpt-image-1', label: 'gpt-image-1（OpenAI 最新图像模型）' },
    { value: 'dall-e-3', label: 'dall-e-3（经典高质感）' },
  ],
};

function providerLabel(p: TextProviderType | ImageProviderType): string {
  switch (p) {
    case 'agy-cli':
      return 'Antigravity 本地订阅（免 Key）';
    case 'codex-cli':
      return 'Codex / ChatGPT 订阅（免 Key）';
    case 'gemini':
      return 'Google Gemini API';
    case 'openai':
      return 'OpenAI / 兼容 API';
  }
}

export const SettingsView: React.FC<SettingsViewProps> = ({ config, onConfigSaved }) => {
  const [textProvider, setTextProvider] = useState<TextProviderType>('agy-cli');
  const [textApiKey, setTextApiKey] = useState('');
  const [textBaseUrl, setTextBaseUrl] = useState('');
  const [textModel, setTextModel] = useState('gemini-4-hydrogen-medium');
  const [showTextKey, setShowTextKey] = useState(false);

  const [imageProvider, setImageProvider] = useState<ImageProviderType>('agy-cli');
  const [imageApiKey, setImageApiKey] = useState('');
  const [reuseTextKey, setReuseTextKey] = useState(true);
  const [imageBaseUrl, setImageBaseUrl] = useState('');
  const [imageModel, setImageModel] = useState('nano-banana-subscription');
  const [aspectRatio, setAspectRatio] = useState<'3:4' | '1:1' | '4:5' | '9:16'>('3:4');
  const [imageSize, setImageSize] = useState<'1K' | '2K'>('1K');
  const [showImageKey, setShowImageKey] = useState(false);

  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [mcpEndpoint, setMcpEndpoint] = useState('http://127.0.0.1:18060/mcp');
  const [requireManualReview, setRequireManualReview] = useState(true);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [testingText, setTestingText] = useState(false);
  const [textTestResult, setTextTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const [testingImage, setTestingImage] = useState(false);
  const [imageTestResult, setImageTestResult] = useState<{
    ok: boolean;
    msg: string;
    preview?: string;
  } | null>(null);

  const [testingMcp, setTestingMcp] = useState(false);
  const [mcpTestResult, setMcpTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Bound Xiaohongshu Account state
  const [xhsSession, setXhsSession] = useState<XhsSessionStatus | null>(null);
  const [bindingXhs, setBindingXhs] = useState(false);
  const [xhsMsg, setXhsMsg] = useState<{ ok: boolean; text: string } | null>(null);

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

  const handleBindXhsAccount = async () => {
    setBindingXhs(true);
    setXhsMsg({ ok: true, text: '正在打开 Chrome 小红书窗口，请在弹出页面中用你要发布笔记的小红书账号扫码登录...' });
    try {
      const res = await api.openXhsLogin();
      await loadXhsSession();
      setXhsMsg({ ok: true, text: res.message });
    } catch (err) {
      setXhsMsg({ ok: false, text: err instanceof Error ? err.message : '绑定小红书账号失败' });
    } finally {
      setBindingXhs(false);
    }
  };

  const handleLogoutXhsAccount = async () => {
    if (!window.confirm('确定退出当前绑定的小红书账号吗？退出后可重新扫码绑定其他账号。')) return;
    try {
      const res = await api.logoutXhs();
      await loadXhsSession();
      setXhsMsg({ ok: true, text: res.message });
    } catch (err) {
      setXhsMsg({ ok: false, text: err instanceof Error ? err.message : '解绑失败' });
    }
  };

  useEffect(() => {
    if (!config) return;
    setTextProvider(config.text.provider);
    setTextBaseUrl(config.text.baseUrl || '');
    setTextModel(config.text.model || 'gemini-4-hydrogen-medium');

    setImageProvider(config.image.provider);
    setReuseTextKey(config.image.reuseTextKey);
    setImageBaseUrl(config.image.baseUrl || '');
    setImageModel(config.image.model || 'nano-banana-subscription');
    setAspectRatio(config.image.aspectRatio || '3:4');
    setImageSize(config.image.imageSize || '1K');

    setMcpEnabled(config.publish.mcpEnabled);
    setMcpEndpoint(config.publish.mcpEndpoint || 'http://127.0.0.1:18060/mcp');
    setRequireManualReview(config.publish.requireManualReview);
  }, [config]);

  const textIsLocal = textProvider === 'agy-cli' || textProvider === 'codex-cli';
  const imageIsLocal = imageProvider === 'agy-cli';

  const handleTextProviderChange = (next: TextProviderType) => {
    setTextProvider(next);
    setTextModel(TEXT_MODEL_PRESETS[next][0].value);
    if (next !== 'openai') setTextBaseUrl('');
  };

  const handleImageProviderChange = (next: ImageProviderType) => {
    setImageProvider(next);
    setImageModel(IMAGE_MODEL_PRESETS[next][0].value);
    if (next !== textProvider) {
      setReuseTextKey(false);
    }
  };

  const buildPayload = () => ({
    text: {
      provider: textProvider,
      apiKey: textApiKey,
      baseUrl: textBaseUrl.trim(),
      model: textModel.trim(),
    },
    image: {
      provider: imageProvider,
      apiKey: imageApiKey,
      reuseTextKey,
      baseUrl: imageBaseUrl.trim(),
      model: imageModel.trim(),
      aspectRatio,
      imageSize,
    },
    publish: {
      mcpEnabled,
      mcpEndpoint: mcpEndpoint.trim(),
      requireManualReview,
      defaultVisibility: 'public' as const,
    },
  });

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await api.saveConfig(buildPayload());
      setTextApiKey('');
      setImageApiKey('');
      await onConfigSaved();
      setSaveMessage('配置已保存至本机 data/config.json。');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleTestText = async () => {
    setTestingText(true);
    setTextTestResult(null);
    try {
      const res = await api.testText(buildPayload());
      setTextTestResult({ ok: true, msg: res.message });
    } catch (err) {
      setTextTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '文本模型连通性测试失败',
      });
    } finally {
      setTestingText(false);
    }
  };

  const handleTestImage = async () => {
    setTestingImage(true);
    setImageTestResult(null);
    try {
      const res = await api.testImage(buildPayload());
      setImageTestResult({ ok: true, msg: res.message, preview: res.previewDataUrl });
    } catch (err) {
      setImageTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '生图模型连通性测试失败',
      });
    } finally {
      setTestingImage(false);
    }
  };

  const handleTestMcp = async () => {
    setTestingMcp(true);
    setMcpTestResult(null);
    try {
      const res = await api.testMcp(mcpEndpoint);
      setMcpTestResult({ ok: true, msg: res.message });
    } catch (err) {
      setMcpTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'MCP 连接失败',
      });
    } finally {
      setTestingMcp(false);
    }
  };

  return (
    <div className="settings-wrap">
      <div className="page-header">
        <div>
          <h1 className="page-title">模型与发布配置</h1>
          <p className="page-subtitle">
            支持免 API Key 直接调用本机已登录的 Antigravity / Codex 订阅套餐，也支持切换 Gemini / OpenAI API Key。
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={handleSave} disabled={saving}>
            <Save size={15} />
            {saving ? '保存中...' : '保存全部配置'}
          </button>
        </div>
      </div>

      {saveMessage && <div className="notice-box notice-positive">{saveMessage}</div>}
      {saveError && <div className="notice-box notice-negative">{saveError}</div>}

      {/* Section 1: Text LLM */}
      <section className="settings-section">
        <div className="settings-desc-col">
          <h2>文本与风格拆解模型</h2>
          <p>
            负责对标博主的风格 DNA 拆解、超越式选题挖掘、原创正文写作及每页配图分镜脚本生成。没有 API Key 时直接选「本地订阅」即可。
          </p>
          <div className="settings-current-box">
            <div className="settings-current-row">
              <span>当前引擎</span>
              <strong>{providerLabel(textProvider)}</strong>
            </div>
            <div className="settings-current-row">
              <span>鉴权方式</span>
              <span className="mono">
                {textIsLocal
                  ? '本机订阅态（免 Key）'
                  : config?.text.hasKey
                    ? config.text.maskedKey
                    : '未填写 Key'}
              </span>
            </div>
            <div className="settings-current-row">
              <span>激活模型</span>
              <span className="mono">{textModel || '—'}</span>
            </div>
          </div>
        </div>

        <div className="settings-panel">
          <div className="field">
            <label className="field-label" htmlFor="text-provider">
              <span>调用方式 / 服务商</span>
            </label>
            <select
              id="text-provider"
              className="select"
              value={textProvider}
              onChange={(e) => handleTextProviderChange(e.target.value as TextProviderType)}
            >
              <option value="agy-cli">Antigravity 本地订阅（免 API Key · Gemini 4 / Claude 5.5）</option>
              <option value="codex-cli">Codex 本地订阅（免 API Key · 本机已登录 ChatGPT 套餐）</option>
              <option value="gemini">Google Gemini 官方 API（需填 API Key）</option>
              <option value="openai">OpenAI / 兼容 API（需填 API Key）</option>
            </select>
          </div>

          {textIsLocal ? (
            <div className="notice-box notice-positive" style={{ marginBottom: 14 }}>
              {textProvider === 'agy-cli'
                ? '已接入本机 Antigravity CLI 订阅通道，无需填写 API Key，可直接使用 Gemini 4 与 Claude 5.5 系列模型。'
                : '已接入本机 Codex CLI 订阅通道（已检测 Logged in using ChatGPT），无需填写 OpenAI API Key。'}
            </div>
          ) : (
            <div className="field">
              <label className="field-label" htmlFor="text-api-key">
                <span>API Key</span>
                <span className="field-hint">
                  {config?.text.hasKey && !textIsLocal
                    ? `已保存 ${config.text.maskedKey}，留空则保持不变`
                    : '必填'}
                </span>
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="text-api-key"
                  type={showTextKey ? 'text' : 'password'}
                  className="input mono"
                  placeholder={
                    textProvider === 'gemini'
                      ? '输入 AIza... 开头的 Gemini API Key'
                      : '输入 sk-... 开头的 OpenAI API Key'
                  }
                  value={textApiKey}
                  onChange={(e) => setTextApiKey(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ height: 38 }}
                  aria-label={showTextKey ? '隐藏密钥' : '显示密钥'}
                  onClick={() => setShowTextKey((v) => !v)}
                >
                  {showTextKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label className="field-label" htmlFor="text-model-preset">
                <span>快捷模型预设</span>
              </label>
              <select
                id="text-model-preset"
                className="select"
                value={
                  TEXT_MODEL_PRESETS[textProvider].some((p) => p.value === textModel)
                    ? textModel
                    : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setTextModel(e.target.value);
                }}
              >
                {TEXT_MODEL_PRESETS[textProvider].map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
                <option value="__custom__">自定义模型名称（在右侧填写）</option>
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="text-model-custom">
                <span>实际调用模型 ID</span>
              </label>
              <input
                id="text-model-custom"
                type="text"
                className="input mono"
                value={textModel}
                onChange={(e) => setTextModel(e.target.value)}
                placeholder="例如 gemini-4-hydrogen-medium"
              />
            </div>
          </div>

          {!textIsLocal && (
            <div className="field">
              <label className="field-label" htmlFor="text-base-url">
                <span>自定义 Base URL（选填）</span>
                <span className="field-hint">使用官方接口请留空；使用中转/代理时填写</span>
              </label>
              <input
                id="text-base-url"
                type="text"
                className="input mono"
                value={textBaseUrl}
                onChange={(e) => setTextBaseUrl(e.target.value)}
                placeholder={
                  textProvider === 'gemini'
                    ? '留空默认使用 Google 官方端点'
                    : 'https://api.openai.com/v1'
                }
              />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={handleTestText}
              disabled={testingText}
            >
              <Sparkles size={14} />
              {testingText ? '正在测试连通性...' : '测试文本模型连接'}
            </button>
            {textTestResult && (
              <span
                className={`pill ${textTestResult.ok ? 'pill-positive' : 'pill-negative'}`}
              >
                {textTestResult.ok && <Check size={12} />}
                {textTestResult.msg}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Image Generation Model */}
      <section className="settings-section">
        <div className="settings-desc-col">
          <h2>自动生图大模型</h2>
          <p>
            支持直接调用本机 Antigravity 订阅自带的 Nano Banana 生图引擎（无需 API Key），也支持切换 Gemini / OpenAI API Key 生图或使用本地零成本干货排版卡片。
          </p>
          <div className="settings-current-box">
            <div className="settings-current-row">
              <span>生图引擎</span>
              <strong>{providerLabel(imageProvider)}</strong>
            </div>
            <div className="settings-current-row">
              <span>鉴权方式</span>
              <span className="mono">
                {imageIsLocal
                  ? '本机订阅态（免 Key）'
                  : reuseTextKey && imageProvider === textProvider
                    ? '复用文本 Key'
                    : config?.image.hasKey
                      ? config.image.maskedKey
                      : '未填写 Key'}
              </span>
            </div>
            <div className="settings-current-row">
              <span>输出规格</span>
              <span className="mono">
                {aspectRatio} · {imageSize}
              </span>
            </div>
          </div>
        </div>

        <div className="settings-panel">
          <div className="field">
            <label className="field-label" htmlFor="image-provider">
              <span>生图方式 / 服务商</span>
            </label>
            <select
              id="image-provider"
              className="select"
              value={imageProvider}
              onChange={(e) => handleImageProviderChange(e.target.value as ImageProviderType)}
            >
              <option value="agy-cli">Antigravity 本地订阅（免 API Key · 内置 Nano Banana 生图）</option>
              <option value="gemini">Google Gemini 官方 API（Nano Banana 2.1 / 3，需 Key）</option>
              <option value="openai">OpenAI / 兼容 API（gpt-image-1 / dall-e-3，需 Key）</option>
            </select>
          </div>

          {imageIsLocal ? (
            <div className="notice-box notice-positive" style={{ marginBottom: 14 }}>
              免 API Key 模式已启用：自动通过本机 Antigravity 订阅调用 Nano Banana 生成小红书 3:4 竖版实拍图与氛围插画，生成耗时约 20–35 秒/张。
            </div>
          ) : (
            <>
              {imageProvider === textProvider && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    background: '#ffffff',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>复用上方文本模型的 API Key</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      同一家服务商无需重复填写密钥
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reuseTextKey}
                    aria-label="复用文本模型 API Key"
                    className={`toggle-btn ${reuseTextKey ? 'on' : ''}`}
                    onClick={() => setReuseTextKey((v) => !v)}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>
              )}

              {(!reuseTextKey || imageProvider !== textProvider) && (
                <div className="field">
                  <label className="field-label" htmlFor="image-api-key">
                    <span>独立生图 API Key</span>
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="image-api-key"
                      type={showImageKey ? 'text' : 'password'}
                      className="input mono"
                      placeholder={
                        imageProvider === 'gemini' ? '输入 Gemini API Key' : '输入 OpenAI API Key'
                      }
                      value={imageApiKey}
                      onChange={(e) => setImageApiKey(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn"
                      style={{ height: 38 }}
                      aria-label={showImageKey ? '隐藏生图密钥' : '显示生图密钥'}
                      onClick={() => setShowImageKey((v) => !v)}
                    >
                      {showImageKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="field-row">
            <div className="field">
              <label className="field-label" htmlFor="image-model-preset">
                <span>生图模型预设</span>
              </label>
              <select
                id="image-model-preset"
                className="select"
                value={
                  IMAGE_MODEL_PRESETS[imageProvider].some((p) => p.value === imageModel)
                    ? imageModel
                    : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setImageModel(e.target.value);
                }}
              >
                {IMAGE_MODEL_PRESETS[imageProvider].map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
                {!imageIsLocal && <option value="__custom__">自定义模型名称</option>}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="image-ratio">
                <span>默认画幅比例</span>
              </label>
              <select
                id="image-ratio"
                className="select"
                value={aspectRatio}
                onChange={(e) =>
                  setAspectRatio(e.target.value as '3:4' | '1:1' | '4:5' | '9:16')
                }
              >
                <option value="3:4">3:4 竖版（小红书最推荐）</option>
                <option value="4:5">4:5 竖版</option>
                <option value="1:1">1:1 方图</option>
                <option value="9:16">9:16 全屏竖版</option>
              </select>
            </div>
          </div>

          {!imageIsLocal && (
            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="image-model-custom">
                  <span>实际生图模型 ID</span>
                </label>
                <input
                  id="image-model-custom"
                  type="text"
                  className="input mono"
                  value={imageModel}
                  onChange={(e) => setImageModel(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="image-size">
                  <span>清晰度档位</span>
                </label>
                <select
                  id="image-size"
                  className="select"
                  value={imageSize}
                  onChange={(e) => setImageSize(e.target.value as '1K' | '2K')}
                >
                  <option value="1K">1K（速度更快）</option>
                  <option value="2K">2K（高清细节）</option>
                </select>
              </div>
            </div>
          )}

          {!imageIsLocal && (
            <div className="field">
              <label className="field-label" htmlFor="image-base-url">
                <span>生图自定义 Base URL（选填）</span>
              </label>
              <input
                id="image-base-url"
                type="text"
                className="input mono"
                value={imageBaseUrl}
                onChange={(e) => setImageBaseUrl(e.target.value)}
                placeholder="留空默认官方端点"
              />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={handleTestImage}
              disabled={testingImage}
            >
              <ImageIcon size={14} />
              {testingImage ? '正在生成测试样图（约 25 秒）...' : '测试生图连接'}
            </button>
            {imageTestResult && (
              <span
                className={`pill ${imageTestResult.ok ? 'pill-positive' : 'pill-negative'}`}
              >
                {imageTestResult.msg}
              </span>
            )}
          </div>

          {imageTestResult?.preview && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
              <img
                src={imageTestResult.preview}
                alt="生图测试预览"
                style={{
                  width: 96,
                  height: 128,
                  objectFit: 'cover',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                }}
              />
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                免 Key 本地订阅生图测试通过，可直接前往「配图与发布」使用。
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Bound Xiaohongshu Account & Publishing */}
      <section className="settings-section">
        <div className="settings-desc-col">
          <h2>我的小红书账号绑定与发布</h2>
          <p>
            在这里绑定你用来<strong>抓博主笔记</strong>和<strong>发布新笔记</strong>的小红书账号。通过本机 Chrome 扫码一次即可长期生效，直发时会明确发到这个账号。
          </p>
          <div className="settings-current-box">
            <div className="settings-current-row">
              <span>当前绑定账号</span>
              <strong>
                {xhsSession?.loggedIn
                  ? xhsSession.account?.nickname || '已登录小红书账号'
                  : '未绑定（请扫码登录）'}
              </strong>
            </div>
            <div className="settings-current-row">
              <span>小红书号</span>
              <span className="mono">{xhsSession?.account?.redId || '—'}</span>
            </div>
            <div className="settings-current-row">
              <span>默认直发方式</span>
              <strong>本机 Chrome 创作者中心</strong>
            </div>
            <div className="settings-current-row">
              <span>MCP 备用通道</span>
              <strong>{mcpEnabled ? '已启用' : '未启用'}</strong>
            </div>
          </div>
        </div>

        <div className="settings-panel">
          {/* Account Binding Card */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 16,
              marginBottom: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <UserCheck
                  size={18}
                  color={xhsSession?.loggedIn ? 'var(--positive)' : 'var(--muted)'}
                />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {xhsSession?.loggedIn
                      ? xhsSession.account?.nickname || '已绑定小红书账号'
                      : '尚未绑定你的小红书发布账号'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {xhsSession?.loggedIn
                      ? `小红书号：${xhsSession.account?.redId || '已记录登录态'} · 可自动抓博主并直发至本号`
                      : '点击右侧按钮在 Chrome 中扫码登录你自己的小红书号，后续抓笔记与发笔记全自动复用此号'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleBindXhsAccount}
                  disabled={bindingXhs}
                >
                  <LogIn size={14} />
                  {bindingXhs
                    ? '等待扫码登录中...'
                    : xhsSession?.loggedIn
                      ? '重新扫码 / 刷新账号'
                      : '扫码绑定小红书账号'}
                </button>
                {xhsSession?.loggedIn && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={handleLogoutXhsAccount}
                    disabled={bindingXhs}
                  >
                    <LogOut size={14} />
                    换号 / 退出
                  </button>
                )}
              </div>
            </div>
            {xhsMsg && (
              <div
                className={`notice-box ${xhsMsg.ok ? 'notice-positive' : 'notice-negative'}`}
                style={{ marginTop: 12, marginBottom: 0 }}
              >
                {xhsMsg.text}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 6,
              marginBottom: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>额外启用 xiaohongshu-mcp 推送通道（进阶可选）</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                默认已支持本机 Chrome 创作者中心直发，无需额外装 MCP；如有本地 MCP 服务也可在此接入
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mcpEnabled}
              aria-label="启用本地 MCP 发布通道"
              className={`toggle-btn ${mcpEnabled ? 'on' : ''}`}
              onClick={() => setMcpEnabled((v) => !v)}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="mcp-endpoint">
              <span>MCP 服务地址</span>
              <span className="field-hint">默认 http://127.0.0.1:18060/mcp</span>
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="mcp-endpoint"
                type="text"
                className="input mono"
                value={mcpEndpoint}
                onChange={(e) => setMcpEndpoint(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                style={{ height: 38 }}
                onClick={handleTestMcp}
                disabled={testingMcp}
              >
                <PlugZap size={14} />
                {testingMcp ? '检测中...' : '检测连接'}
              </button>
            </div>
            {mcpTestResult && (
              <div style={{ marginTop: 8 }}>
                <span
                  className={`pill ${mcpTestResult.ok ? 'pill-positive' : 'pill-warning'}`}
                >
                  {mcpTestResult.msg}
                </span>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 6,
              marginTop: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>发布前弹出人工复核清单</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                强制检查原创度评分与配图完整性，降低账号限流与抄袭风险
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={requireManualReview}
              aria-label="发布前人工复核"
              className={`toggle-btn ${requireManualReview ? 'on' : ''}`}
              onClick={() => setRequireManualReview((v) => !v)}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
              <Send size={14} />
              {saving ? '保存中...' : '保存配置'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
