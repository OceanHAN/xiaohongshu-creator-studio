import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AppConfig, CreatorProfile, NoteDraft } from '../shared/types.js';

const ROOT_DIR = process.cwd();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const CREATORS_FILE = path.join(DATA_DIR, 'creators.json');
const DRAFTS_FILE = path.join(DATA_DIR, 'drafts.json');

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

export function getDefaultConfig(): AppConfig {
  return {
    text: {
      provider: 'agy-cli',
      apiKey: process.env.GEMINI_API_KEY || '',
      baseUrl: '',
      model: 'gemini-4-hydrogen-medium',
    },
    image: {
      provider: 'agy-cli',
      apiKey: process.env.GEMINI_API_KEY || '',
      reuseTextKey: true,
      baseUrl: '',
      model: 'nano-banana-subscription',
      aspectRatio: '3:4',
      imageSize: '1K',
    },
    publish: {
      mcpEnabled: false,
      mcpEndpoint: 'http://127.0.0.1:18060/mcp',
      requireManualReview: true,
      defaultVisibility: 'public',
    },
    updatedAt: new Date().toISOString(),
  };
}

function getSeedCreators(): CreatorProfile[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'creator-lin-workflow',
      name: '林屿效率实验室',
      handle: '@linyu_lab',
      niche: '职场效率 / AI 工作流',
      profileUrl: 'https://www.xiaohongshu.com/user/profile/sample-linyu',
      avatarInitial: '林',
      avatarHue: 204,
      followers: 86400,
      avgLikes: 2380,
      postingFrequency: '每周 3 篇 · 周二/周四/周日晚 20:30',
      isTemplate: true,
      createdAt: now,
      updatedAt: now,
      notes: [
        {
          id: 'note-lin-1',
          title: '别再手写周报了！这套 3 步 AI 复盘法让我每周早下班 4 小时',
          content:
            '很多人写周报最痛苦的不是没干活，而是周五下午面对空白文档，完全想不起来周一到周四做了啥。\n\n我自己跑了半年，把整个流程压成 3 个动作，现在 8 分钟出稿：\n\n1. 碎片投喂（每天下班前 2 分钟）\n建一个固定备忘录，只记“动作 + 结果数字”，不写完整句子。\n\n2. 周五一键结构化\n把一周流水扔给大模型，按「核心产出 / 风险卡点 / 下周推进」三段重组，重点标出可量化指标。\n\n3. 删掉自嗨话术\n把“努力推进了”改成“上线 2 个核心页面，转化率从 3.1% 提到 4.4%”。老板只看结果，不看苦劳。\n\n如果你也在被周报折磨，评论区扣「模板」，我把 Prompt 清单发出来参考。',
          tags: ['#职场效率', '#AI工作流', '#周报模板', '#打工人自救'],
          likes: 3420,
          collects: 5180,
          comments: 294,
          publishedAt: '2026-11-28',
          coverStyleNote: '白底黑粗大字 + 红色数字框 + 极简流程图截图',
        },
        {
          id: 'note-lin-2',
          title: '实测 12 款笔记软件后，我退回了最朴素的 3 文件夹法',
          content:
            '过去三年我几乎把市面上所有热门双链笔记都折腾了一遍，结果花在“美化看板”上的时间，比真正思考的时间多 3 倍。\n\n后来我彻底断舍离，只保留三个文件夹：\n- 01 正在推进：只放本月必须交付的项目，超过 5 个就说明你在贪多。\n- 02 可复用资产：模板、合同、高频 Prompt、报错解法，要求 10 秒内搜到。\n- 03 归档冷冻库：结项直接拖进去，眼不见心不烦。\n\n工具从来不是壁垒，检索速度和决策摩擦才是。你现在主力用哪款笔记软件？',
          tags: ['#知识管理', '#效率工具', '#极简工作法'],
          likes: 2190,
          collects: 3640,
          comments: 186,
          publishedAt: '2026-12-03',
          coverStyleNote: 'Mac 桌面目录实拍 + 极简手绘箭头标注',
        },
        {
          id: 'note-lin-3',
          title: '为什么你收藏了 500 篇干货，还是做不出好方案？',
          content:
            '小红书收藏夹吃灰，本质上是因为“收藏”给了大脑一种“我已经学会了”的假高潮。\n\n我给自己定了个硬规矩：任何收藏超过 7 天没拆解成行动卡片的内容，直接取消收藏。\n\n真正有用的学习闭环只有一步：看完立刻用自己的话写 3 行“明天就能改的一个小动作”。比如看完排版技巧，明天做 PPT 就只改字号层级，不要贪全。\n\n少囤焦虑，多出作品。',
          tags: ['#反内耗', '#深度思考', '#职场成长'],
          likes: 1530,
          collects: 2110,
          comments: 97,
          publishedAt: '2026-12-08',
          coverStyleNote: '米白纸质背景 + 单句反常识大字排版',
        },
      ],
      styleDNA: {
        summary: '以“反工具焦虑、重实操闭环”为核心人设，用数字反差开篇，拆成 3 步极简方法论，收藏赞比极高。',
        persona: '踩过坑、不卖焦虑的理性职场效率实战派',
        toneKeywords: ['克制直接', '去水分', '有实测感', '略带犀利'],
        signaturePhrases: ['本质上是因为……', '我自己跑了半年，把流程压成 3 个动作', '工具从来不是壁垒，……才是'],
        hookPatterns: [
          '否定常见低效动作 + 给出极简数字解法',
          '大样本实测后回归朴素方法的反差',
          '戳破“假努力/收藏吃灰”的痛点提问',
        ],
        structureFormula: [
          '1-2 句直击常见痛点/认知误区',
          '亮出个人真实周期或测试样本建立信任',
          '3 个清晰编号动作（每步带具体例子或数字）',
          '一句金句收尾 + 低门槛互动提问',
        ],
        cadenceProfile: {
          avgTitleLength: 24,
          avgParagraphs: 7,
          emojiDensity: '克制',
          ctaStyle: '用轻提问引发同行分享习惯，偶尔用关键词领清单',
        },
        visualGuideline: {
          coverType: '高对比白底杂志大字报 + 局部红/黑重点框',
          palette: ['#131416', '#FFFFFF', '#D92D47'],
          compositionRules: ['留白占比超过 40%', '封面主标题不超过 12 字并突出数字', '内页每张只讲 1 个步骤'],
          typographyFeel: '粗黑无衬线标题 + 清晰等宽数字编号',
        },
        postingHabits: '每周稳定更新 3 篇，固定在晚间通勤后 20:30 发布，干货清单与认知短评交替。',
        upgradeOpportunities: [
          '原博主案例偏概括，可补充“改前 vs 改后”的真实对比卡片提升说服力',
          '可加入具体耗时的量化拆解表，让读者一眼看到 ROI',
          '可针对新手卡点补一张“常见翻车避坑页”，进一步拉高收藏率',
        ],
        analyzedAt: now,
      },
    },
    {
      id: 'creator-su-skincare',
      name: '苏研成分手记',
      handle: '@suyan_lab',
      niche: '理性护肤 / 成分评测',
      profileUrl: 'https://www.xiaohongshu.com/user/profile/sample-suyan',
      avatarInitial: '苏',
      avatarHue: 158,
      followers: 142000,
      avgLikes: 4120,
      postingFrequency: '每周 2 篇 · 周三/周六晚 21:00',
      isTemplate: true,
      createdAt: now,
      updatedAt: now,
      notes: [
        {
          id: 'note-su-1',
          title: '换季泛红别乱敷面膜！皮肤科医生都在用的精简修护表',
          content:
            '一到换季脸颊干痒泛红，很多人第一反应就是连敷三天补水面膜——其实屏障受损期过度水合，反而会让角质层更脆弱。\n\n这 7 天建议只做三件事：\n- 洁面：早上直接温水洗，晚上换氨基酸或干脆不用强清洁。\n- 修护：优先选含神经酰胺 + 胆固醇 + 游离脂肪酸（接近生理脂质配比）的乳霜，厚涂泛红区。\n- 防晒：硬防晒（帽子口罩）优先于高倍数化学防晒。\n\n记住，皮肤修护拼的是“不折腾”，不是叠 6 层精华。你在换季最容易踩哪个坑？',
          tags: ['#精简护肤', '#敏感肌修护', '#成分党', '#换季护肤'],
          likes: 5280,
          collects: 8940,
          comments: 412,
          publishedAt: '2026-11-22',
          coverStyleNote: '极简实验室白底 + 绿色勾选/红色叉号对比卡片',
        },
        {
          id: 'note-su-2',
          title: '早 C 晚 A 劝退了多少人？其实 80% 翻车在浓度顺序',
          content:
            '后台每天都有人问：为什么别人用早 C 晚 A 皮肤透亮，我用完又黄又脱皮？\n\n排查下来最常见的 3 个原因：\n1. 新手一上来就冲 15% 原型 VC + 0.5% A 醇，耐受门槛直接拉满。\n2. 涂完高浓度原型 VC 没做好防晒，氧化暗沉比不用还明显。\n3. 叠加了水杨酸洁面或去角质爽肤水，多重刺激叠加。\n\n温和起步方案：前 4 周用衍生物 VC + 低浓度 A 酯隔天建立耐受，稳住再进阶。',
          tags: ['#早C晚A', '#护肤避坑', '#成分科普'],
          likes: 2960,
          collects: 4320,
          comments: 225,
          publishedAt: '2026-12-01',
          coverStyleNote: '实验室瓶罐俯拍 + 清晰成分标签线',
        },
      ],
      styleDNA: {
        summary: '用“先纠错、再给极简配比清单”的专业叙事建立信任感，不盲目推大牌，聚焦屏障安全与低门槛方案。',
        persona: '冷静温和、讲证据的配方研究派姐妹',
        toneKeywords: ['专业易懂', '不制造容貌焦虑', '强对比', '安全感'],
        signaturePhrases: ['其实……反而会让……', '排查下来最常见的 3 个原因', '记住，皮肤修护拼的是……'],
        hookPatterns: [
          '叫停高频错误动作 + 给出专业级精简清单',
          '把普遍翻车现象归因到 1 个核心盲区',
        ],
        structureFormula: [
          '指出大众最容易做错的第一反应并解释原理',
          '按早晚或步骤给出清晰配比清单',
          '总结一句底层原则 + 开放互动提问',
        ],
        cadenceProfile: {
          avgTitleLength: 23,
          avgParagraphs: 6,
          emojiDensity: '克制',
          ctaStyle: '询问读者肤质痛点或踩坑经历，方便沉淀下一篇选题',
        },
        visualGuideline: {
          coverType: '清透冷白底 + 实验室对比表格卡片',
          palette: ['#0F2F28', '#F6FAF8', '#1E7B4F'],
          compositionRules: ['画面干净无杂物', '成分与肤质用清晰矩阵对照', '突出“做 vs 不做”双栏'],
          typographyFeel: '细练无衬线正文 + 清爽医疗科普级表格',
        },
        postingHabits: '每周 2 篇深度科普，节奏稳健，单篇收藏量普遍超过点赞量 1.5 倍。',
        upgradeOpportunities: [
          '补充“不同预算（平价/中端）”的成分筛选要点，增强可落地性',
          '增加第 1/3/7 天皮肤状态变化时间轴，提升画面信息密度',
          '补充油敏皮 vs 干敏皮的分流建议，减少评论区重复提问',
        ],
        analyzedAt: now,
      },
    },
    {
      id: 'creator-muyu-coffee',
      name: '木屿居家咖啡角',
      handle: '@muyu_brew',
      niche: '居家咖啡 / 小户型美学',
      profileUrl: 'https://www.xiaohongshu.com/user/profile/sample-muyu',
      avatarInitial: '木',
      avatarHue: 32,
      followers: 53900,
      avgLikes: 1890,
      postingFrequency: '每周 2-3 篇 · 周末上午 10:00',
      isTemplate: true,
      createdAt: now,
      updatedAt: now,
      notes: [
        {
          id: 'note-mu-1',
          title: '租房 0.8㎡ 改造出高颜值咖啡角，总花费不到 600 元',
          content:
            '很多人以为在家做咖啡非得有一整面定制餐边柜，其实我这个角落只占了客厅边上 80cm 宽的空地。\n\n低成本出片的核心就三点：\n1. 选深胡桃木色窄边斗柜，桌面高度 85cm 最顺手，弯腰不累。\n2. 线材全部藏进背面理线盒，台面只留磨豆机、手冲壶和两只常喝的杯子。\n3. 墙面加一条 3000K 暖光感应灯带，傍晚打开氛围直接拉满。\n\n每天早上在家花 4 分钟冲一杯热美式，幸福感比点外卖高太多了。',
          tags: ['#租房改造', '#居家咖啡角', '#小户型收纳', '#咖啡日常'],
          likes: 2640,
          collects: 4790,
          comments: 168,
          publishedAt: '2026-12-05',
          coverStyleNote: '3:4 自然侧光实拍 + 极简小字尺寸标注',
        },
      ],
      styleDNA: null,
    },
  ];
}

export function loadConfig(): AppConfig {
  ensureDataDirs();
  if (!fs.existsSync(CONFIG_FILE)) {
    const def = getDefaultConfig();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(def, null, 2), 'utf-8');
    return def;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Partial<AppConfig>;
    const def = getDefaultConfig();
    return {
      text: { ...def.text, ...(parsed.text || {}) },
      image: { ...def.image, ...(parsed.image || {}) },
      publish: { ...def.publish, ...(parsed.publish || {}) },
      updatedAt: parsed.updatedAt || def.updatedAt,
    };
  } catch {
    return getDefaultConfig();
  }
}

export function saveConfig(next: AppConfig): AppConfig {
  ensureDataDirs();
  const payload: AppConfig = {
    ...next,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  return payload;
}

export function loadCreators(): CreatorProfile[] {
  ensureDataDirs();
  if (!fs.existsSync(CREATORS_FILE)) {
    const seeds = getSeedCreators();
    fs.writeFileSync(CREATORS_FILE, JSON.stringify(seeds, null, 2), 'utf-8');
    return seeds;
  }
  try {
    return JSON.parse(fs.readFileSync(CREATORS_FILE, 'utf-8')) as CreatorProfile[];
  } catch {
    return getSeedCreators();
  }
}

export function saveCreators(creators: CreatorProfile[]): void {
  ensureDataDirs();
  fs.writeFileSync(CREATORS_FILE, JSON.stringify(creators, null, 2), 'utf-8');
}

export function loadDrafts(): NoteDraft[] {
  ensureDataDirs();
  if (!fs.existsSync(DRAFTS_FILE)) {
    fs.writeFileSync(DRAFTS_FILE, JSON.stringify([], null, 2), 'utf-8');
    return [];
  }
  try {
    return JSON.parse(fs.readFileSync(DRAFTS_FILE, 'utf-8')) as NoteDraft[];
  } catch {
    return [];
  }
}

export function saveDrafts(drafts: NoteDraft[]): void {
  ensureDataDirs();
  fs.writeFileSync(DRAFTS_FILE, JSON.stringify(drafts, null, 2), 'utf-8');
}

export function saveMediaBase64(base64Data: string, mimeType = 'image/png'): string {
  ensureDataDirs();
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
  const filename = `gen-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(MEDIA_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(base64Data, 'base64'));
  return `/api/media/${filename}`;
}
