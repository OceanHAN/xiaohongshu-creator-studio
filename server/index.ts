import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppConfig,
  CreatorNoteSample,
  CreatorProfile,
  NoteDraft,
  SlideAsset,
  StyleDNA,
  TopicSuggestion,
} from '../shared/types.js';
import {
  MEDIA_DIR,
  loadConfig,
  loadCreators,
  loadDrafts,
  saveConfig,
  saveCreators,
  saveDrafts,
  saveMediaBase64,
} from './storage.js';
import {
  generateImageAsset,
  generateStructuredJson,
  testImageConnection,
  testTextConnection,
} from './ai-providers.js';
import {
  buildStyleAnalysisPrompt,
  buildTopicSuggestionsPrompt,
  buildUpgradeDraftPrompt,
} from './prompts.js';
import { checkOriginality } from './originality.js';
import {
  crawlCreatorProfile,
  getXhsSessionStatus,
  logoutXhsAccount,
  openXhsLoginWindow,
  publishToXhsCreatorCenter,
} from './xhs-crawler.js';

const app = express();
const PORT = Number(process.env.PORT || 3847);

app.use(cors());
app.use(express.json({ limit: '60mb' }));

// Serve saved media files safely
app.get('/api/media/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const target = path.join(MEDIA_DIR, safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: '媒体文件不存在' });
    return;
  }
  res.sendFile(target);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// ---------------- Xiaohongshu Browser Session ----------------

app.get('/api/xhs/session', (_req, res) => {
  res.json(getXhsSessionStatus());
});

app.post('/api/xhs/login', async (_req, res) => {
  const result = await openXhsLoginWindow();
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/xhs/logout', (_req, res) => {
  const result = logoutXhsAccount();
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

// ---------------- Config ----------------

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

app.get('/api/config', (_req, res) => {
  const cfg = loadConfig();
  const textIsLocalSub = cfg.text.provider === 'agy-cli' || cfg.text.provider === 'codex-cli';
  const imageIsLocalSub = cfg.image.provider === 'agy-cli';
  res.json({
    ...cfg,
    text: {
      ...cfg.text,
      hasKey: textIsLocalSub || Boolean(cfg.text.apiKey),
      maskedKey: textIsLocalSub ? '本地订阅免 Key' : maskKey(cfg.text.apiKey),
      apiKey: '',
    },
    image: {
      ...cfg.image,
      hasKey:
        imageIsLocalSub ||
        Boolean(cfg.image.apiKey || (cfg.image.reuseTextKey && cfg.text.apiKey)),
      maskedKey: imageIsLocalSub ? '本地订阅免 Key' : maskKey(cfg.image.apiKey),
      apiKey: '',
    },
  });
});

app.put('/api/config', (req, res) => {
  const existing = loadConfig();
  const incoming = req.body as Partial<AppConfig>;
  const next: AppConfig = {
    text: {
      provider: incoming.text?.provider ?? existing.text.provider,
      baseUrl: incoming.text?.baseUrl ?? existing.text.baseUrl,
      model: incoming.text?.model ?? existing.text.model,
      apiKey:
        incoming.text?.apiKey && incoming.text.apiKey.trim() !== ''
          ? incoming.text.apiKey.trim()
          : existing.text.apiKey,
    },
    image: {
      provider: incoming.image?.provider ?? existing.image.provider,
      reuseTextKey: incoming.image?.reuseTextKey ?? existing.image.reuseTextKey,
      baseUrl: incoming.image?.baseUrl ?? existing.image.baseUrl,
      model: incoming.image?.model ?? existing.image.model,
      aspectRatio: incoming.image?.aspectRatio ?? existing.image.aspectRatio,
      imageSize: incoming.image?.imageSize ?? existing.image.imageSize,
      apiKey:
        incoming.image?.apiKey && incoming.image.apiKey.trim() !== ''
          ? incoming.image.apiKey.trim()
          : existing.image.apiKey,
    },
    publish: {
      mcpEnabled: incoming.publish?.mcpEnabled ?? existing.publish.mcpEnabled,
      mcpEndpoint: incoming.publish?.mcpEndpoint ?? existing.publish.mcpEndpoint,
      requireManualReview:
        incoming.publish?.requireManualReview ?? existing.publish.requireManualReview,
      defaultVisibility:
        incoming.publish?.defaultVisibility ?? existing.publish.defaultVisibility,
    },
    updatedAt: new Date().toISOString(),
  };

  const saved = saveConfig(next);
  res.json({
    ok: true,
    updatedAt: saved.updatedAt,
    textHasKey: Boolean(saved.text.apiKey),
    textMaskedKey: maskKey(saved.text.apiKey),
    imageHasKey: Boolean(saved.image.apiKey || (saved.image.reuseTextKey && saved.text.apiKey)),
    imageMaskedKey: maskKey(saved.image.apiKey),
  });
});

app.post('/api/config/test-text', async (req, res) => {
  try {
    const stored = loadConfig();
    const override = req.body as Partial<AppConfig>;
    const testCfg: AppConfig = {
      ...stored,
      text: {
        ...stored.text,
        ...(override.text || {}),
        apiKey: override.text?.apiKey?.trim() || stored.text.apiKey,
      },
    };
    const result = await testTextConnection(testCfg);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : '文本模型连接失败',
    });
  }
});

app.post('/api/config/test-image', async (req, res) => {
  try {
    const stored = loadConfig();
    const override = req.body as Partial<AppConfig>;
    const testCfg: AppConfig = {
      ...stored,
      text: {
        ...stored.text,
        ...(override.text || {}),
        apiKey: override.text?.apiKey?.trim() || stored.text.apiKey,
      },
      image: {
        ...stored.image,
        ...(override.image || {}),
        apiKey: override.image?.apiKey?.trim() || stored.image.apiKey,
      },
    };
    const result = await testImageConnection(testCfg);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : '生图模型连接失败',
    });
  }
});

app.post('/api/config/test-mcp', async (req, res) => {
  const endpoint = String(req.body?.mcpEndpoint || loadConfig().publish.mcpEndpoint || '').trim();
  if (!endpoint) {
    res.status(400).json({ ok: false, error: '请填写 MCP 服务地址' });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(endpoint, { method: 'GET', signal: controller.signal });
    clearTimeout(timer);
    res.json({
      ok: true,
      status: resp.status,
      message: `已连接本地 MCP 端点（HTTP ${resp.status}）`,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: `无法连接到 ${endpoint}（请确认本地 xiaohongshu-mcp 服务已启动）：${err instanceof Error ? err.message : '连接失败'}`,
    });
  }
});

// ---------------- Creators ----------------

app.get('/api/creators', (_req, res) => {
  res.json(loadCreators());
});

app.post('/api/creators', (req, res) => {
  const creators = loadCreators();
  const body = req.body as Partial<CreatorProfile> & { query?: string };
  const rawQuery = (body.query || '').trim();
  const urlMatch = rawQuery.match(/https?:\/\/[^\s"'<>]+/i);
  const extractedUrl = (body.profileUrl || urlMatch?.[0] || '').trim();

  let name = (body.name || '').trim();
  if (!name) {
    if (rawQuery && !urlMatch) {
      name = rawQuery;
    } else if (extractedUrl) {
      // Remove URL from share text if user pasted mobile share copy like "xxx的主页 https://xhslink.com/..."
      const cleaned = rawQuery
        .replace(/https?:\/\/[^\s"'<>]+/gi, '')
        .replace(/[【】\[\]《》「」]/g, ' ')
        .replace(/复制.*?小红书/g, '')
        .trim();
      name = cleaned.slice(0, 18) || '自动识别中...';
    }
  }

  if (!name && !extractedUrl) {
    res.status(400).json({ error: '请输入博主小红书主页链接或昵称' });
    return;
  }

  const now = new Date().toISOString();
  const hues = [350, 204, 158, 32, 26, 188, 224];
  const created: CreatorProfile = {
    id: `creator-${crypto.randomBytes(4).toString('hex')}`,
    name: name || '自动识别中...',
    handle: (body.handle || '自动识别中').trim(),
    niche: (body.niche || '自动识别中').trim(),
    profileUrl: extractedUrl,
    avatarInitial: (name || '博').slice(0, 1),
    avatarHue: hues[creators.length % hues.length],
    followers: Number(body.followers || 0),
    avgLikes: Number(body.avgLikes || 0),
    postingFrequency: (body.postingFrequency || '自动分析中').trim(),
    notes: Array.isArray(body.notes) ? body.notes : [],
    styleDNA: null,
    isTemplate: false,
    createdAt: now,
    updatedAt: now,
  };
  creators.unshift(created);
  saveCreators(creators);
  res.status(201).json(created);
});

app.put('/api/creators/:id', (req, res) => {
  const creators = loadCreators();
  const idx = creators.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: '未找到该博主' });
    return;
  }
  const current = creators[idx];
  const patch = req.body as Partial<CreatorProfile>;
  const updated: CreatorProfile = {
    ...current,
    ...patch,
    id: current.id,
    avatarInitial: (patch.name || current.name).slice(0, 1),
    updatedAt: new Date().toISOString(),
  };
  creators[idx] = updated;
  saveCreators(creators);
  res.json(updated);
});

app.delete('/api/creators/:id', (req, res) => {
  const creators = loadCreators();
  const filtered = creators.filter((c) => c.id !== req.params.id);
  if (filtered.length === creators.length) {
    res.status(404).json({ error: '未找到该博主' });
    return;
  }
  saveCreators(filtered);
  res.json({ ok: true });
});

app.post('/api/creators/:id/notes', (req, res) => {
  const creators = loadCreators();
  const creator = creators.find((c) => c.id === req.params.id);
  if (!creator) {
    res.status(404).json({ error: '未找到该博主' });
    return;
  }
  const b = req.body as Partial<CreatorNoteSample>;
  if (!b.title?.trim() || !b.content?.trim()) {
    res.status(400).json({ error: '笔记标题与正文不能为空' });
    return;
  }
  const note: CreatorNoteSample = {
    id: `note-${crypto.randomBytes(4).toString('hex')}`,
    title: b.title.trim(),
    content: b.content.trim(),
    tags: Array.isArray(b.tags)
      ? b.tags.map((t) => String(t).trim()).filter(Boolean)
      : [],
    likes: Number(b.likes || 0),
    collects: Number(b.collects || 0),
    comments: Number(b.comments || 0),
    publishedAt: b.publishedAt || new Date().toISOString().slice(0, 10),
    coverStyleNote: b.coverStyleNote?.trim() || '',
    sourceUrl: b.sourceUrl?.trim() || '',
  };
  creator.notes.unshift(note);
  // Recalculate avgLikes from notes if notes exist
  const totalLikes = creator.notes.reduce((sum, n) => sum + (n.likes || 0), 0);
  if (totalLikes > 0) {
    creator.avgLikes = Math.round(totalLikes / creator.notes.length);
  }
  creator.updatedAt = new Date().toISOString();
  saveCreators(creators);
  res.status(201).json(creator);
});

app.delete('/api/creators/:id/notes/:noteId', (req, res) => {
  const creators = loadCreators();
  const creator = creators.find((c) => c.id === req.params.id);
  if (!creator) {
    res.status(404).json({ error: '未找到该博主' });
    return;
  }
  creator.notes = creator.notes.filter((n) => n.id !== req.params.noteId);
  creator.updatedAt = new Date().toISOString();
  saveCreators(creators);
  res.json(creator);
});

// Optional URL extractor (graceful fallback for Xiaohongshu anti-bot links)
app.post('/api/extract-url', async (req, res) => {
  const rawUrl = String(req.body?.url || '').trim();
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    res.status(400).json({ error: '请输入有效的 http/https 链接' });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const resp = await fetch(`https://r.jina.ai/${rawUrl}`, {
      headers: { Accept: 'text/plain' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const text = await resp.text();
    const titleMatch = text.match(/^Title:\s*(.+)$/m);
    const bodyStart = text.indexOf('Markdown Content:');
    const content =
      bodyStart !== -1 ? text.slice(bodyStart + 'Markdown Content:'.length).trim() : text.trim();

    if (
      content.includes('安全限制') ||
      content.includes('扫码登录') ||
      content.length < 40
    ) {
      res.json({
        ok: false,
        needsManualPaste: true,
        message: '小红书页面触发了登录/风控限制，请直接复制笔记标题与正文粘贴导入（或在设置页接入本地 xiaohongshu-mcp）。',
      });
      return;
    }

    res.json({
      ok: true,
      title: titleMatch?.[1]?.replace(/\s*-\s*小红书$/, '').trim() || '',
      content: content.slice(0, 3500),
    });
  } catch {
    res.json({
      ok: false,
      needsManualPaste: true,
      message: '链接抓取受限（小红书常见反爬机制），建议直接复制笔记文案粘贴到下方导入框。',
    });
  }
});

// Helper to run AI Style DNA analysis for a creator
async function runStyleDNAAnalysis(creator: CreatorProfile): Promise<StyleDNA> {
  const config = loadConfig();
  const { system, user } = buildStyleAnalysisPrompt(creator);
  const { data } = await generateStructuredJson<Omit<StyleDNA, 'analyzedAt'>>(
    config,
    system,
    user
  );
  return {
    ...data,
    cadenceProfile: {
      avgTitleLength: Number(data.cadenceProfile?.avgTitleLength || 20),
      avgParagraphs: Number(data.cadenceProfile?.avgParagraphs || 6),
      emojiDensity:
        data.cadenceProfile?.emojiDensity === '丰富' ||
        data.cadenceProfile?.emojiDensity === '适中'
          ? data.cadenceProfile.emojiDensity
          : '克制',
      ctaStyle: data.cadenceProfile?.ctaStyle || '文末轻互动提问',
    },
    visualGuideline: {
      coverType: data.visualGuideline?.coverType || '杂志大字报封面',
      palette:
        Array.isArray(data.visualGuideline?.palette) && data.visualGuideline.palette.length > 0
          ? data.visualGuideline.palette
          : ['#131416', '#FFFFFF', '#D92D47'],
      compositionRules: Array.isArray(data.visualGuideline?.compositionRules)
        ? data.visualGuideline.compositionRules
        : ['主体突出、留白充足'],
      typographyFeel: data.visualGuideline?.typographyFeel || '粗黑标题配清晰正文',
    },
    analyzedAt: new Date().toISOString(),
  };
}

// Live SSE stream for auto-crawl + Style DNA analysis with step-by-step progress
app.get('/api/creators/:id/auto-sync-stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const creators = loadCreators();
  const creator = creators.find((c) => c.id === req.params.id);
  if (!creator) {
    sendEvent('fail', { error: '未找到该博主' });
    res.end();
    return;
  }

  const maxNotes = Number(req.query.maxNotes || 6);
  const autoAnalyze = req.query.autoAnalyze !== '0' && req.query.autoAnalyze !== 'false';

  sendEvent('progress', {
    percent: 4,
    stage: '准备任务',
    detail: `开始同步对标博主「${creator.name}」的资料与高赞代表作...`,
  });

  const crawlRes = await crawlCreatorProfile({
    profileUrl: creator.profileUrl,
    creatorName: creator.name,
    maxNotes,
    onProgress: (ev) => sendEvent('progress', ev),
  });

  if (crawlRes.profilePatch) {
    if (crawlRes.profilePatch.name) {
      creator.name = crawlRes.profilePatch.name;
      creator.avatarInitial = crawlRes.profilePatch.name.slice(0, 1);
    }
    if (crawlRes.profilePatch.followers && crawlRes.profilePatch.followers > 0) {
      creator.followers = crawlRes.profilePatch.followers;
    }
    if (crawlRes.profilePatch.handle) {
      creator.handle = crawlRes.profilePatch.handle;
    }
    if (crawlRes.profilePatch.postingFrequency) {
      creator.postingFrequency = crawlRes.profilePatch.postingFrequency;
    }
    if (crawlRes.profilePatch.profileUrl && !creator.profileUrl) {
      creator.profileUrl = crawlRes.profilePatch.profileUrl;
    }
  }

  let addedCount = 0;
  if (crawlRes.notes.length > 0) {
    const existingKeys = new Set(
      creator.notes.map((n) => (n.sourceUrl || n.title).trim().toLowerCase())
    );
    for (const fetched of crawlRes.notes) {
      const key = (fetched.sourceUrl || fetched.title).trim().toLowerCase();
      if (!existingKeys.has(key)) {
        creator.notes.unshift(fetched);
        existingKeys.add(key);
        addedCount += 1;
      }
    }
    const totalLikes = creator.notes.reduce((sum, n) => sum + (n.likes || 0), 0);
    if (totalLikes > 0) {
      creator.avgLikes = Math.round(totalLikes / creator.notes.length);
    }
    creator.updatedAt = new Date().toISOString();
    saveCreators(creators);
  }

  if (!crawlRes.ok && creator.notes.length === 0) {
    sendEvent('fail', {
      error: crawlRes.message,
      needsLogin: Boolean(crawlRes.needsLogin),
      captchaBlocked: Boolean(crawlRes.captchaBlocked),
    });
    res.end();
    return;
  }

  sendEvent('progress', {
    percent: autoAnalyze ? 78 : 96,
    stage: '保存样本数据',
    detail: `抓取完成：共获取 ${crawlRes.notes.length} 篇（新增 ${addedCount} 篇，累计 ${creator.notes.length} 篇样本）。`,
  });

  let analyzed = false;
  let analyzeError: string | undefined;
  if (autoAnalyze && creator.notes.length > 0) {
    const cfg = loadConfig();
    sendEvent('progress', {
      percent: 85,
      stage: 'AI 拆解风格 DNA',
      detail: `正在调用 ${cfg.text.model} 深度分析人设语气、钩子公式、视觉规律与超越机会点（约需 10–25 秒）...`,
    });
    try {
      const dna = await runStyleDNAAnalysis(creator);
      creator.styleDNA = dna;
      if (dna.inferredNiche && (!creator.niche || creator.niche === '自动识别中')) {
        creator.niche = dna.inferredNiche;
      }
      if (
        dna.inferredPostingFrequency &&
        (!creator.postingFrequency ||
          creator.postingFrequency === '自动分析中' ||
          creator.postingFrequency === '待补充')
      ) {
        creator.postingFrequency = dna.inferredPostingFrequency;
      }
      creator.updatedAt = new Date().toISOString();
      saveCreators(creators);
      analyzed = true;
    } catch (err) {
      analyzeError = err instanceof Error ? err.message : '风格 DNA 拆解失败';
    }
  }

  sendEvent('progress', {
    percent: 100,
    stage: analyzed ? '全部完成' : '抓取完成',
    detail: analyzed
      ? `已完成「${creator.name}」的样本同步与风格 DNA 画像拆解！`
      : analyzeError
        ? `笔记已保存，但 DNA 拆解遇到报错：${analyzeError}`
        : crawlRes.message,
  });

  sendEvent('done', {
    ok: true,
    creator,
    fetchedCount: crawlRes.notes.length,
    addedCount,
    analyzed,
    analyzeError,
    needsLogin: Boolean(crawlRes.needsLogin),
    message: analyzed
      ? `${crawlRes.message} 并已自动完成风格 DNA 拆解！`
      : analyzeError
        ? `${crawlRes.message}（自动拆解 DNA 报错：${analyzeError}）`
        : crawlRes.message,
  });
  res.end();
});

// Auto-crawl creator profile notes + optionally analyze Style DNA in one click
app.post('/api/creators/:id/auto-sync', async (req, res) => {
  const creators = loadCreators();
  const creator = creators.find((c) => c.id === req.params.id);
  if (!creator) {
    res.status(404).json({ error: '未找到该博主' });
    return;
  }

  const maxNotes = Number(req.body?.maxNotes || 6);
  const autoAnalyze = req.body?.autoAnalyze !== false;

  const crawlRes = await crawlCreatorProfile({
    profileUrl: creator.profileUrl,
    creatorName: creator.name,
    maxNotes,
  });

  // Update creator metadata automatically from crawled profile
  if (crawlRes.profilePatch) {
    if (crawlRes.profilePatch.name) {
      creator.name = crawlRes.profilePatch.name;
      creator.avatarInitial = crawlRes.profilePatch.name.slice(0, 1);
    }
    if (crawlRes.profilePatch.followers && crawlRes.profilePatch.followers > 0) {
      creator.followers = crawlRes.profilePatch.followers;
    }
    if (crawlRes.profilePatch.handle) {
      creator.handle = crawlRes.profilePatch.handle;
    }
    if (crawlRes.profilePatch.postingFrequency) {
      creator.postingFrequency = crawlRes.profilePatch.postingFrequency;
    }
    if (crawlRes.profilePatch.profileUrl && !creator.profileUrl) {
      creator.profileUrl = crawlRes.profilePatch.profileUrl;
    }
  }

  let addedCount = 0;
  if (crawlRes.notes.length > 0) {
    const existingKeys = new Set(
      creator.notes.map((n) => (n.sourceUrl || n.title).trim().toLowerCase())
    );
    for (const fetched of crawlRes.notes) {
      const key = (fetched.sourceUrl || fetched.title).trim().toLowerCase();
      if (!existingKeys.has(key)) {
        creator.notes.unshift(fetched);
        existingKeys.add(key);
        addedCount += 1;
      }
    }
    const totalLikes = creator.notes.reduce((sum, n) => sum + (n.likes || 0), 0);
    if (totalLikes > 0) {
      creator.avgLikes = Math.round(totalLikes / creator.notes.length);
    }
    creator.updatedAt = new Date().toISOString();
    saveCreators(creators);
  }

  if (!crawlRes.ok && creator.notes.length === 0) {
    res.status(400).json({
      ok: false,
      needsLogin: Boolean(crawlRes.needsLogin),
      captchaBlocked: Boolean(crawlRes.captchaBlocked),
      error: crawlRes.message,
      creator,
    });
    return;
  }

  let analyzed = false;
  let analyzeError: string | undefined;
  if (autoAnalyze && creator.notes.length > 0) {
    try {
      const dna = await runStyleDNAAnalysis(creator);
      creator.styleDNA = dna;
      if (dna.inferredNiche && (!creator.niche || creator.niche === '自动识别中')) {
        creator.niche = dna.inferredNiche;
      }
      if (
        dna.inferredPostingFrequency &&
        (!creator.postingFrequency ||
          creator.postingFrequency === '自动分析中' ||
          creator.postingFrequency === '待补充')
      ) {
        creator.postingFrequency = dna.inferredPostingFrequency;
      }
      creator.updatedAt = new Date().toISOString();
      saveCreators(creators);
      analyzed = true;
    } catch (err) {
      analyzeError = err instanceof Error ? err.message : '风格 DNA 拆解失败';
    }
  }

  res.json({
    ok: true,
    creator,
    fetchedCount: crawlRes.notes.length,
    addedCount,
    analyzed,
    analyzeError,
    needsLogin: Boolean(crawlRes.needsLogin),
    message: analyzed
      ? `${crawlRes.message} 并已自动完成风格 DNA 拆解！`
      : analyzeError
        ? `${crawlRes.message}（自动拆解 DNA 报错：${analyzeError}）`
        : crawlRes.message,
  });
});

// Analyze Creator Style DNA via configured LLM
app.post('/api/creators/:id/analyze', async (req, res) => {
  try {
    const creators = loadCreators();
    const creator = creators.find((c) => c.id === req.params.id);
    if (!creator) {
      res.status(404).json({ error: '未找到该博主' });
      return;
    }
    if (creator.notes.length === 0) {
      res.status(400).json({ error: '该博主暂无笔记样本，请点击「自动抓取并拆解 DNA」自动采集。' });
      return;
    }
    creator.styleDNA = await runStyleDNAAnalysis(creator);
    creator.updatedAt = new Date().toISOString();
    saveCreators(creators);
    res.json(creator);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '风格 DNA 拆解失败',
    });
  }
});

// Streamed 5 upgraded topic ideas for a creator with live progress
app.post('/api/creators/:id/suggest-topics-stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const creator = loadCreators().find((c) => c.id === req.params.id);
    if (!creator) {
      sendEvent('fail', { error: '未找到该博主' });
      res.end();
      return;
    }

    sendEvent('progress', {
      percent: 16,
      stage: '读取博主资料与避重库',
      detail: `已加载「${creator.name}」的风格 DNA 与 ${creator.notes.length} 篇历史标题用于避重...`,
    });

    const config = loadConfig();
    const { system, user } = buildTopicSuggestionsPrompt(creator);

    sendEvent('progress', {
      percent: 40,
      stage: 'AI 策划超越选题',
      detail: `正在调用 ${config.text.model} 寻找原博主尚未覆盖的高价值缺口，生成 5 个原创选题（约 10–20 秒）...`,
    });

    const { data } = await generateStructuredJson<{ suggestions: TopicSuggestion[] }>(
      config,
      system,
      user
    );

    const list = Array.isArray(data.suggestions) ? data.suggestions : [];
    sendEvent('progress', {
      percent: 100,
      stage: '选题挖掘完成',
      detail: `已生成 ${list.length} 个不撞题的超越式原创选题，点击下方任意卡片即可选用。`,
    });
    sendEvent('done', { suggestions: list });
  } catch (err) {
    sendEvent('fail', {
      error: err instanceof Error ? err.message : '选题挖掘失败',
    });
  } finally {
    res.end();
  }
});

// Generate 5 upgraded topic ideas for a creator
app.post('/api/creators/:id/suggest-topics', async (req, res) => {
  try {
    const creator = loadCreators().find((c) => c.id === req.params.id);
    if (!creator) {
      res.status(404).json({ error: '未找到该博主' });
      return;
    }
    const config = loadConfig();
    const { system, user } = buildTopicSuggestionsPrompt(creator);
    const { data } = await generateStructuredJson<{ suggestions: TopicSuggestion[] }>(
      config,
      system,
      user
    );
    res.json({ suggestions: Array.isArray(data.suggestions) ? data.suggestions : [] });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '选题挖掘失败',
    });
  }
});

// ---------------- Drafts & Original Upgrade Generation ----------------

app.get('/api/drafts', (_req, res) => {
  res.json(loadDrafts());
});

// Shared helper for generating an upgraded original draft with optional progress callback
async function runDraftGeneration(
  params: {
    creatorId: string;
    topic: string;
    angle?: string;
    upgradeStrategies?: string[];
    slideCount?: number;
    targetWords?: number;
    extraNotes?: string;
  },
  onProgress?: (ev: { percent: number; stage: string; detail: string }) => void
): Promise<NoteDraft> {
  const emit = (percent: number, stage: string, detail: string) => {
    onProgress?.({ percent, stage, detail });
  };

  const {
    creatorId,
    topic,
    angle = '',
    upgradeStrategies = [],
    slideCount = 4,
    targetWords = 450,
    extraNotes = '',
  } = params;

  const creator = loadCreators().find((c) => c.id === creatorId);
  if (!creator) {
    throw new Error('请先选择一位对标博主');
  }
  if (!topic?.trim()) {
    throw new Error('请输入本次原创笔记的核心选题');
  }

  emit(
    12,
    '读取风格 DNA 与样本',
    `已加载「${creator.name}」的风格画像与 ${creator.notes.length} 篇历史样本用于避重...`
  );

  const config = loadConfig();
  const clampedSlides = Math.max(1, Math.min(6, Number(slideCount || 4)));
  const { system, user } = buildUpgradeDraftPrompt({
    creator,
    topic: topic.trim(),
    angle: angle.trim(),
    upgradeStrategies: Array.isArray(upgradeStrategies) ? upgradeStrategies : [],
    slideCount: clampedSlides,
    targetWords: Math.max(180, Math.min(1200, Number(targetWords || 450))),
    extraNotes: extraNotes.trim(),
  });

  emit(
    28,
    '组装超越式创作指令',
    `已注入 ${upgradeStrategies.length} 项超越策略，规划 ${clampedSlides} 页 3:4 配图分镜（目标约 ${targetWords} 字）...`
  );

  interface GeneratedDraftPayload {
    visualStyle?: 'photo-story' | 'editorial-card';
    titleCandidates: Array<{ title: string; hookType: string; rationale: string }>;
    body: string;
    tags: string[];
    upgradeHighlights: string[];
    slides: Array<{
      index: number;
      role: 'cover' | 'content' | 'summary';
      headline: string;
      subheadline: string;
      bullets: string[];
      imagePrompt: string;
      template: 'editorial-cover' | 'checklist-card' | 'comparison-card' | 'quote-card';
      accentColor: string;
    }>;
  }

  emit(
    42,
    'AI 原创撰写中',
    `正在调用 ${config.text.model} 生成 3 个候选标题、原创正文、超越亮点与逐页实拍 Prompt...`
  );

  const { data } = await generateStructuredJson<GeneratedDraftPayload>(config, system, user);

  const titleCandidates =
    Array.isArray(data.titleCandidates) && data.titleCandidates.length > 0
      ? data.titleCandidates
      : [{ title: topic.trim(), hookType: '直击痛点', rationale: '直接点明核心主题' }];

  const bodyText = data.body || '';

  emit(
    84,
    '执行防抄袭查重校验',
    `已生成正文（${bodyText.length} 字），正在与「${creator.name}」的 ${creator.notes.length} 篇原样本做 4-gram 重合度比对...`
  );

  const originality = checkOriginality(titleCandidates[0].title, bodyText, creator.notes);
  const isPhotoStory =
    data.visualStyle === 'photo-story' ||
    /摄|旅|穿|vlog|美学|咖啡|探店|胶片|时尚|生活|家居|度假/i.test(
      `${creator.niche} ${creator.styleDNA?.visualGuideline?.coverType || ''}`
    );

  const slides: SlideAsset[] = (Array.isArray(data.slides) ? data.slides : []).map((s, idx) => ({
    id: `slide-${crypto.randomBytes(3).toString('hex')}`,
    index: idx + 1,
    role: s.role || (idx === 0 ? 'cover' : idx === clampedSlides - 1 ? 'summary' : 'content'),
    headline: s.headline || titleCandidates[0].title,
    subheadline: s.subheadline || '',
    bullets: Array.isArray(s.bullets) ? s.bullets : [],
    imagePrompt:
      s.imagePrompt ||
      'Editorial lifestyle photography for Xiaohongshu 3:4 vertical cover, soft daylight, clean negative space, no text.',
    template: s.template || (idx === 0 ? 'editorial-cover' : 'checklist-card'),
    accentColor: s.accentColor || '#D92D47',
    generatedImageUrl: null,
    overlayMode: isPhotoStory
      ? idx === 0
        ? 'ai-photo-with-type'
        : 'ai-photo-clean'
      : 'card-only',
    status: 'idle',
  }));

  emit(
    95,
    '保存草稿与分镜方案',
    `原创度实测 ${originality.originalityScore.toFixed(1)}%，已匹配「${
      isPhotoStory ? '实拍摄影风' : '干货卡片风'
    }」并落盘保存...`
  );

  const now = new Date().toISOString();
  const draft: NoteDraft = {
    id: `draft-${crypto.randomBytes(4).toString('hex')}`,
    creatorId: creator.id,
    creatorName: creator.name,
    topic: topic.trim(),
    angle: angle.trim(),
    upgradeStrategies: Array.isArray(upgradeStrategies) ? upgradeStrategies : [],
    selectedTitleIndex: 0,
    titleCandidates,
    body: bodyText,
    tags: Array.isArray(data.tags)
      ? data.tags.map((t) => (t.startsWith('#') ? t : `#${t}`))
      : [],
    upgradeHighlights: Array.isArray(data.upgradeHighlights) ? data.upgradeHighlights : [],
    slides,
    originality,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  };

  const drafts = loadDrafts();
  drafts.unshift(draft);
  saveDrafts(drafts);

  emit(100, '创作完成', `已生成《${titleCandidates[0].title}》，综合原创度 ${originality.originalityScore.toFixed(1)}%。`);
  return draft;
}

app.post('/api/drafts/generate-stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const draft = await runDraftGeneration(req.body, (ev) => sendEvent('progress', ev));
    sendEvent('done', { draft });
  } catch (err) {
    sendEvent('fail', {
      error: err instanceof Error ? err.message : '原创笔记生成失败',
    });
  } finally {
    res.end();
  }
});

app.post('/api/drafts/generate', async (req, res) => {
  try {
    const draft = await runDraftGeneration(req.body);
    res.status(201).json(draft);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '原创笔记生成失败',
    });
  }
});

app.put('/api/drafts/:id', (req, res) => {
  const drafts = loadDrafts();
  const idx = drafts.findIndex((d) => d.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: '未找到该草稿' });
    return;
  }
  const current = drafts[idx];
  const patch = req.body as Partial<NoteDraft>;
  const updated: NoteDraft = {
    ...current,
    ...patch,
    id: current.id,
    updatedAt: new Date().toISOString(),
  };

  // Recompute originality automatically when body or title changes
  const creator = loadCreators().find((c) => c.id === updated.creatorId);
  if (creator) {
    const activeTitle =
      updated.titleCandidates[updated.selectedTitleIndex]?.title || updated.topic;
    updated.originality = checkOriginality(activeTitle, updated.body, creator.notes);
  }

  drafts[idx] = updated;
  saveDrafts(drafts);
  res.json(updated);
});

app.delete('/api/drafts/:id', (req, res) => {
  const drafts = loadDrafts();
  const filtered = drafts.filter((d) => d.id !== req.params.id);
  if (filtered.length === drafts.length) {
    res.status(404).json({ error: '未找到该草稿' });
    return;
  }
  saveDrafts(filtered);
  res.json({ ok: true });
});

// Generate AI image for a specific slide
app.post('/api/drafts/:id/slides/:slideId/generate-image', async (req, res) => {
  const drafts = loadDrafts();
  const draft = drafts.find((d) => d.id === req.params.id);
  if (!draft) {
    res.status(404).json({ error: '未找到该草稿' });
    return;
  }
  const slide = draft.slides.find((s) => s.id === req.params.slideId);
  if (!slide) {
    res.status(404).json({ error: '未找到该分镜页' });
    return;
  }

  try {
    const customPrompt =
      typeof req.body?.prompt === 'string' && req.body.prompt.trim()
        ? req.body.prompt.trim()
        : slide.imagePrompt;
    slide.imagePrompt = customPrompt;

    const config = loadConfig();
    const img = await generateImageAsset(config, customPrompt);
    const savedUrl = saveMediaBase64(img.base64, img.mimeType);

    slide.generatedImageUrl = savedUrl;
    slide.overlayMode = slide.role === 'cover' ? 'ai-photo-with-type' : 'ai-photo-clean';
    slide.status = 'ready';
    slide.errorMessage = undefined;

    if (draft.slides.some((s) => s.generatedImageUrl)) {
      draft.status = draft.status === 'published' ? 'published' : 'visual-ready';
    }
    draft.updatedAt = new Date().toISOString();
    saveDrafts(drafts);
    res.json(draft);
  } catch (err) {
    slide.status = 'error';
    slide.errorMessage = err instanceof Error ? err.message : '生图失败';
    saveDrafts(drafts);
    res.status(400).json({ error: slide.errorMessage });
  }
});

// Publish directly via local Chrome Creator Center (using bound Xiaohongshu account)
app.post('/api/drafts/:id/publish-browser', async (req, res) => {
  const drafts = loadDrafts();
  const draft = drafts.find((d) => d.id === req.params.id);
  if (!draft) {
    res.status(404).json({ error: '未找到该草稿' });
    return;
  }

  const renderedImagesBase64 = Array.isArray(req.body?.renderedImagesBase64)
    ? (req.body.renderedImagesBase64 as string[])
    : [];
  const autoClickPublish = Boolean(req.body?.autoClickPublish);

  // Save final rendered PNGs so Creator Center gets exact preview images (AI photo + typography or cards)
  const imagePaths: string[] = [];
  for (let i = 0; i < renderedImagesBase64.length; i += 1) {
    const raw = renderedImagesBase64[i].replace(/^data:image\/[a-z+]+;base64,/i, '');
    if (!raw) continue;
    const savedUrl = saveMediaBase64(raw, 'image/png');
    imagePaths.push(path.join(MEDIA_DIR, path.basename(savedUrl)));
  }

  // Fallback to existing generated slide images if frontend didn't pass rendered PNGs
  if (imagePaths.length === 0) {
    for (const s of draft.slides) {
      if (s.generatedImageUrl) {
        const p = path.join(MEDIA_DIR, path.basename(s.generatedImageUrl));
        if (fs.existsSync(p)) imagePaths.push(p);
      }
    }
  }

  if (imagePaths.length === 0) {
    res.status(400).json({ error: '未能准备出可上传的配图文件，请先生成或渲染配图。' });
    return;
  }

  const activeTitle =
    draft.titleCandidates[draft.selectedTitleIndex]?.title || draft.topic;

  const result = await publishToXhsCreatorCenter({
    title: activeTitle,
    body: draft.body,
    tags: draft.tags,
    imagePaths,
    autoClickPublish,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.message });
    return;
  }

  if (result.published) {
    const session = getXhsSessionStatus();
    const who = session.account?.nickname || '当前已绑定小红书号';
    draft.status = 'published';
    draft.publishedAt = new Date().toISOString();
    draft.publishLog = `已通过本机 Chrome 创作者中心发布至「${who}」。`;
    draft.updatedAt = new Date().toISOString();
    saveDrafts(drafts);
  }

  res.json({ ok: true, published: result.published, message: result.message, draft });
});

// Publish via configured MCP endpoint or mark as exported
app.post('/api/drafts/:id/publish', async (req, res) => {
  const drafts = loadDrafts();
  const draft = drafts.find((d) => d.id === req.params.id);
  if (!draft) {
    res.status(404).json({ error: '未找到该草稿' });
    return;
  }

  const mode = (req.body?.mode as 'mcp' | 'mark-published') || 'mark-published';
  const config = loadConfig();

  if (mode === 'mcp') {
    if (!config.publish.mcpEnabled || !config.publish.mcpEndpoint) {
      res.status(400).json({
        error: '尚未开启小红书 MCP 发布通道，请先在「模型与配置」页填写并启用本地 xiaohongshu-mcp 地址。',
      });
      return;
    }
    try {
      const activeTitle =
        draft.titleCandidates[draft.selectedTitleIndex]?.title || draft.topic;
      const imagePaths = draft.slides
        .map((s) => s.generatedImageUrl)
        .filter((u): u is string => Boolean(u))
        .map((u) => path.join(MEDIA_DIR, path.basename(u)));

      const mcpPayload = {
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: {
          name: 'publish_content',
          arguments: {
            title: activeTitle,
            content: `${draft.body}\n\n${draft.tags.join(' ')}`.trim(),
            images: imagePaths,
          },
        },
      };

      const resp = await fetch(config.publish.mcpEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mcpPayload),
      });
      const text = await resp.text();
      if (!resp.ok) {
        throw new Error(`MCP 返回 HTTP ${resp.status}: ${text.slice(0, 240)}`);
      }
      draft.status = 'published';
      draft.publishedAt = new Date().toISOString();
      draft.publishLog = `已通过 MCP (${config.publish.mcpEndpoint}) 推送发布。`;
      draft.updatedAt = new Date().toISOString();
      saveDrafts(drafts);
      res.json({ ok: true, draft, raw: text.slice(0, 400) });
      return;
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'MCP 推送发布失败',
      });
      return;
    }
  }

  draft.status = 'published';
  draft.publishedAt = new Date().toISOString();
  draft.publishLog = '已手动确认并导出发布包。';
  draft.updatedAt = new Date().toISOString();
  saveDrafts(drafts);
  res.json({ ok: true, draft });
});

// Serve built frontend in production
const DIST_DIR = path.join(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`RedMuse Studio API listening on http://127.0.0.1:${PORT}`);
});
