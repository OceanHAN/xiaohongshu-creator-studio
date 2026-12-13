import type { CreatorProfile, StyleDNA } from '../shared/types.js';

export function buildStyleAnalysisPrompt(creator: CreatorProfile): {
  system: string;
  user: string;
} {
  const samplesText = creator.notes
    .map(
      (n, idx) =>
        `【样本 ${idx + 1}】\n标题：${n.title}\n数据：赞 ${n.likes} / 藏 ${n.collects} / 评 ${n.comments} | 发布时间：${n.publishedAt}\n封面特征：${n.coverStyleNote || '未填写'}\n标签：${n.tags.join(' ')}\n正文：\n${n.content}`
    )
    .join('\n\n---\n\n');

  return {
    system:
      '你是资深小红书内容策略总监与爆款风格分析师。请深度拆解对标博主的表达习惯、结构节奏、视觉偏好与可超越的缺口。严格返回纯 JSON 对象，不要包含 Markdown 代码块或任何额外解释。',
    user: `请分析以下小红书对标博主「${creator.name}」（领域：${creator.niche}，粉丝约 ${creator.followers}，更新节奏：${creator.postingFrequency}）的历史笔记样本，提炼可复用但绝不抄袭的「风格 DNA 画像」：

${samplesText}

请严格按以下 JSON 结构返回（全部使用简体中文）：
{
  "inferredNiche": "根据样本精准提炼的 1-2 个垂类领域标签（如：纪实摄影 / 旅居穿搭）",
  "inferredPostingFrequency": "根据样本发布日期推算的更新频率描述（如：约每周 2 篇 / 低频精品月更）",
  "summary": "1-2句话总结这位博主为什么能火、核心内容护城河是什么",
  "persona": "人设定位与说话视角（如：理性实测派学姐、不废话的效率极客等）",
  "toneKeywords": ["语气关键词1", "关键词2", "关键词3", "关键词4"],
  "signaturePhrases": ["常用的自然过渡表达或句式特征1", "特征2", "特征3"],
  "hookPatterns": ["开篇钩子公式1（抽象成结构而非原文）", "钩子公式2", "钩子公式3"],
  "structureFormula": ["段落结构步骤1", "步骤2", "步骤3", "步骤4"],
  "cadenceProfile": {
    "avgTitleLength": 18,
    "avgParagraphs": 6,
    "emojiDensity": "克制",
    "ctaStyle": "结尾互动引导方式"
  },
  "visualGuideline": {
    "coverType": "最常见的封面构图类型（如：高反差大字清单/实拍留白+标注）",
    "palette": ["#1E293B", "#F8FAFC", "#D92D47"],
    "compositionRules": ["视觉构图规则1", "规则2", "规则3"],
    "typographyFeel": "字体与信息层级特征"
  },
  "postingHabits": "发文节奏、选题跨度与内容密度规律",
  "upgradeOpportunities": [
    "如何做得比原博主更好：切入点1（如缺少量化对比/实操步骤不够细/评论区痛点未展开）",
    "超越切入点2",
    "超越切入点3"
  ]
}
注意：cadenceProfile.emojiDensity 只能是 "克制"、"适中" 或 "丰富" 之一。`,
  };
}

export function buildTopicSuggestionsPrompt(creator: CreatorProfile): {
  system: string;
  user: string;
} {
  const existingTitles = creator.notes.map((n, i) => `${i + 1}. ${n.title}`).join('\n');
  const dnaSummary = creator.styleDNA
    ? `风格摘要：${creator.styleDNA.summary}\n可超越空间：${creator.styleDNA.upgradeOpportunities.join('；')}`
    : `领域：${creator.niche}`;

  return {
    system:
      '你是小红书爆款选题策划专家。基于对标博主的领域、风格与已有笔记，提出 5 个完全原创、不撞题且信息价值更高的超越式新选题。严格返回纯 JSON 对象。',
    user: `对标博主：${creator.name}（${creator.niche}）
${dnaSummary}

博主已发过的样本标题（严禁重复或洗稿）：
${existingTitles}

请返回 JSON：
{
  "suggestions": [
    {
      "topic": "新选题名称（简洁明确）",
      "angle": "独特切入角度（与原博主拉开差异）",
      "whyBetterThanCreator": "为什么这篇能比原博主同类内容质量更高（信息密度/实用度/视角）",
      "suggestedHook": "建议的开篇钩子方向"
    }
  ]
}`,
  };
}

export function buildUpgradeDraftPrompt(params: {
  creator: CreatorProfile;
  topic: string;
  angle: string;
  upgradeStrategies: string[];
  slideCount: number;
  targetWords: number;
  extraNotes?: string;
}): { system: string; user: string } {
  const { creator, topic, angle, upgradeStrategies, slideCount, targetWords, extraNotes } = params;
  const dna: StyleDNA | null = creator.styleDNA;

  const styleBlock = dna
    ? `【目标风格 DNA（只学节奏与方法论，严禁复用原博主句子）】
- 人设与视角：${dna.persona}
- 语气关键词：${dna.toneKeywords.join('、')}
- 标题钩子公式：${dna.hookPatterns.join(' | ')}
- 行文结构模板：${dna.structureFormula.join(' → ')}
- 排版与 Emoji 习惯：Emoji 密度「${dna.cadenceProfile.emojiDensity}」，结尾互动：${dna.cadenceProfile.ctaStyle}
- 视觉美学：${dna.visualGuideline.coverType}；构图规则：${dna.visualGuideline.compositionRules.join('；')}
- 建议超越点：${dna.upgradeOpportunities.join('；')}`
    : `【目标参考领域】${creator.niche}，风格参考「${creator.name}」的清晰干货表达。`;

  const avoidTitles = creator.notes.map((n) => `- ${n.title}`).join('\n');

  return {
    system: `你是顶级小红书原创内容主笔与视觉导演。你的任务是“学神不学形，质量超越原博主”：
1. 深度吸收目标博主的表达节奏、呼吸感、情绪钩子和排版审美；
2. 100% 原创写作：严禁照抄、拼接或换词洗稿原博主的任何句子、案例或标题；
3. 信息密度、逻辑清晰度、实操落地感要明显高于普通爆款笔记，有真实质感、拒绝空洞口号和 AI 腔；
4. 同时为每张配图设计可直接用于渲染的文案分镜与高质量英文/中英混合生图 Prompt（小红书 3:4 竖版审美）。
严格返回纯 JSON 对象，不要输出 Markdown 围栏。`,
    user: `【对标博主】${creator.name}（${creator.niche}）
${styleBlock}

【原博主已有标题（仅用于避重，绝不可雷同）】
${avoidTitles}

【本次原创任务】
- 核心选题：${topic}
- 切入角度：${angle || '更深入、更实用的原创实操视角'}
- 超越策略：${upgradeStrategies.join('、') || '更清晰的逻辑分层、可落地清单、解决评论区高频疑惑'}
- 目标正文字数：约 ${targetWords} 字
- 计划配图张数：${slideCount} 张（第 1 张为封面，中间为干货/场景内页，最后 1 张为总结/行动清单）
${extraNotes ? `- 补充要求/素材：${extraNotes}` : ''}

请严格返回以下 JSON 结构：
{
  "titleCandidates": [
    {
      "title": "不超过20字的爆款候选标题1",
      "hookType": "痛点反差 / 数字清单 / 实测结论",
      "rationale": "为什么这个标题点击率高"
    },
    { "title": "候选标题2", "hookType": "类型", "rationale": "理由" },
    { "title": "候选标题3", "hookType": "类型", "rationale": "理由" }
  ],
  "body": "完整的小红书正文，保留自然的换行与呼吸感，禁止空泛鸡汤和机械排比",
  "tags": ["#精准标签1", "#精准标签2", "#精准标签3", "#精准标签4", "#精准标签5"],
  "upgradeHighlights": [
    "超越原博主亮点1：具体说明强在哪里",
    "超越原博主亮点2",
    "超越原博主亮点3"
  ],
  "slides": [
    {
      "index": 1,
      "role": "cover",
      "headline": "封面主标题（8-14字，大字吸睛）",
      "subheadline": "封面副标题或核心数据点（10-18字）",
      "bullets": ["核心卖点标签1", "核心卖点标签2"],
      "imagePrompt": "Detailed photographic or editorial illustration prompt in English for a 3:4 vertical Xiaohongshu cover visual, natural lighting, clean composition, high aesthetic taste, NO embedded Chinese text in the generated image so typography stays crisp.",
      "template": "editorial-cover",
      "accentColor": "#D92D47"
    }
  ]
}
注意：
- slides 数组必须正好包含 ${slideCount} 项。
- role 只能是 "cover"、"content" 或 "summary"。
- template 只能是 "editorial-cover"、"checklist-card"、"comparison-card" 或 "quote-card"。
- imagePrompt 必须与本篇笔记的具体城市、人物、场景、光影和道具强绑定（例如写墨西哥城就必须是墨西哥城街道/阳台/咖啡馆/本地生活实拍细节），严禁写空泛抽象描述，且不要要求在图里留“checklist overlay 空白”或强行渲染中文。
- 同时请在顶层额外输出一个字段 "visualStyle": 如果对标博主属于摄影/穿搭/旅居/探店/Vlog/生活美学类请填 "photo-story"；如果属于纯效率教程/清单干货/大字报类请填 "editorial-card"。`,
  };
}
