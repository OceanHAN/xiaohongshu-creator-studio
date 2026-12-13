import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import type { CreatorNoteSample } from '../shared/types.js';
import { DATA_DIR } from './storage.js';

const PROFILE_DIR = path.join(DATA_DIR, 'xhs-browser-profile');
const LOGIN_FLAG_FILE = path.join(DATA_DIR, 'xhs-login-state.json');

export interface XhsAccountInfo {
  nickname: string;
  redId: string;
  userId: string;
  profileUrl: string;
}

export interface XhsSessionStatus {
  hasChrome: boolean;
  loggedIn: boolean;
  lastLoginAt: string | null;
  profileExists: boolean;
  account: XhsAccountInfo | null;
}

let activeLoginPromise: Promise<{
  ok: boolean;
  loggedIn: boolean;
  account: XhsAccountInfo | null;
  message: string;
}> | null = null;
let browserBusy = false;

function findChromeExecutable(): string | undefined {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

export function extractCleanUrl(input: string): string {
  const match = (input || '').match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0].trim() : '';
}

function parseChineseCount(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  const str = String(raw || '').trim().replace(/,/g, '');
  if (!str) return 0;
  const wan = str.match(/^([\d.]+)\s*[wW万]\+?$/);
  if (wan) return Math.round(parseFloat(wan[1]) * 10000);
  const qian = str.match(/^([\d.]+)\s*[kK千]\+?$/);
  if (qian) return Math.round(parseFloat(qian[1]) * 1000);
  const num = parseFloat(str.replace(/[^\d.]/g, ''));
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export function getXhsSessionStatus(): XhsSessionStatus {
  const hasChrome = Boolean(findChromeExecutable());
  const profileExists = fs.existsSync(PROFILE_DIR);
  let loggedIn = false;
  let lastLoginAt: string | null = null;
  let account: XhsAccountInfo | null = null;

  if (fs.existsSync(LOGIN_FLAG_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(LOGIN_FLAG_FILE, 'utf-8')) as {
        loggedIn?: boolean;
        lastLoginAt?: string;
        account?: XhsAccountInfo | null;
      };
      loggedIn = Boolean(parsed.loggedIn);
      lastLoginAt = parsed.lastLoginAt || null;
      account = parsed.account || null;
    } catch {
      // ignore
    }
  }

  return { hasChrome, loggedIn, lastLoginAt, profileExists, account };
}

function writeLoginStatus(loggedIn: boolean, account: XhsAccountInfo | null = null): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const prev = getXhsSessionStatus();
  fs.writeFileSync(
    LOGIN_FLAG_FILE,
    JSON.stringify(
      {
        loggedIn,
        lastLoginAt: loggedIn ? new Date().toISOString() : null,
        account: loggedIn ? account || prev.account : null,
      },
      null,
      2
    ),
    'utf-8'
  );
}

export function logoutXhsAccount(): { ok: boolean; message: string } {
  if (browserBusy) {
    return { ok: false, message: '浏览器正在运行中，请先等待当前任务完成或关闭窗口。' };
  }
  try {
    if (fs.existsSync(PROFILE_DIR)) {
      fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    }
    if (fs.existsSync(LOGIN_FLAG_FILE)) {
      fs.unlinkSync(LOGIN_FLAG_FILE);
    }
    return { ok: true, message: '已退出并清除本地小红书登录态，你可以随时扫码绑定新账号。' };
  } catch (err) {
    return {
      ok: false,
      message: `清除登录态失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function launchPersistentContext(headless: boolean): Promise<BrowserContext> {
  if (!fs.existsSync(PROFILE_DIR)) {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
  }
  const executablePath = findChromeExecutable();
  return chromium.launchPersistentContext(PROFILE_DIR, {
    headless,
    executablePath,
    channel: executablePath ? undefined : 'chrome',
    viewport: { width: 1360, height: 860 },
    locale: 'zh-CN',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
    args: ['--disable-blink-features=AutomationControlled'],
  });
}

async function detectLoggedInAccount(page: Page): Promise<XhsAccountInfo | null> {
  try {
    const info = await page.evaluate(() => {
      const w = window as unknown as {
        __INITIAL_STATE__?: {
          user?: {
            userInfo?: {
              value?: { nickname?: string; redId?: string; userId?: string };
              nickname?: string;
              redId?: string;
              userId?: string;
            };
          };
        };
      };
      const ui = w.__INITIAL_STATE__?.user?.userInfo?.value || w.__INITIAL_STATE__?.user?.userInfo;
      const sidebar = document.querySelector('.side-bar, .left-nav, nav, aside');
      const meLink = sidebar?.querySelector('a[href*="/user/profile/"]') as HTMLAnchorElement | null;
      const href = meLink?.href || '';
      const idFromHref = href.match(/\/user\/profile\/([a-zA-Z0-9]+)/)?.[1] || '';
      const userId = ui?.userId || idFromHref;
      const nickname = ui?.nickname || '';
      const redId = ui?.redId || '';
      if (!nickname && !userId) return null;
      return {
        nickname: nickname || '已登录小红书账号',
        redId: redId || '',
        userId,
        profileUrl: userId ? `https://www.xiaohongshu.com/user/profile/${userId}` : href,
      };
    });

    // If we got userId/profileUrl but missing nickname or redId, visit own profile briefly to read exact nickname & redId
    if (info && info.profileUrl && (!info.redId || info.nickname === '已登录小红书账号')) {
      try {
        await page.goto(info.profileUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 });
        await page.waitForTimeout(1600);
        const detailed = await page.evaluate(() => {
          const nameEl = document.querySelector('.user-name, [class*="user-nickname"]');
          const idEl = document.querySelector('.user-redId, [class*="redId"]');
          const redIdText = (idEl?.textContent || '').replace(/小红书号[：:\s]*/g, '').trim();
          return {
            nickname: (nameEl?.textContent || '').trim(),
            redId: redIdText,
          };
        });
        if (detailed.nickname) info.nickname = detailed.nickname;
        if (detailed.redId) info.redId = detailed.redId;
      } catch {
        // keep basic info
      }
    }
    return info;
  } catch {
    return null;
  }
}

async function isPageLoggedIn(context: BrowserContext, page: Page): Promise<boolean> {
  const cookies = await context.cookies('https://www.xiaohongshu.com');
  const hasWebSession = cookies.some(
    (c) => c.name === 'web_session' && Boolean(c.value) && c.value.length > 10
  );
  if (!hasWebSession) return false;
  const hasLoginBtn = await page
    .evaluate(() => {
      const text = document.body?.innerText || '';
      const loginModal = document.querySelector('.login-modal, [class*="login-container"]');
      if (loginModal && (loginModal as HTMLElement).offsetHeight > 50) return true;
      return text.includes('登录后查看搜索结果') || text.includes('请先登录');
    })
    .catch(() => false);
  return !hasLoginBtn;
}

export async function openXhsLoginWindow(): Promise<{
  ok: boolean;
  loggedIn: boolean;
  account: XhsAccountInfo | null;
  message: string;
}> {
  if (activeLoginPromise) return activeLoginPromise;
  if (browserBusy) {
    return {
      ok: false,
      loggedIn: false,
      account: null,
      message: '当前正在执行抓取或发布任务，请稍等几秒后再打开登录窗口。',
    };
  }

  activeLoginPromise = (async () => {
    browserBusy = true;
    let context: BrowserContext | null = null;
    try {
      context = await launchPersistentContext(false);
      const page = context.pages()[0] || (await context.newPage());
      await page.goto('https://www.xiaohongshu.com/explore', {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      });

      const deadline = Date.now() + 180_000;
      let loggedIn = false;

      while (Date.now() < deadline) {
        if (page.isClosed()) break;
        const cookies = await context.cookies('https://www.xiaohongshu.com');
        const hasSession = cookies.some(
          (c) => c.name === 'web_session' && Boolean(c.value) && c.value.length > 10
        );
        const loginModalOpen = await page
          .evaluate(() => {
            const modal = document.querySelector('.login-modal, .login-box, [class*="login-container"]');
            return Boolean(modal && (modal as HTMLElement).offsetHeight > 100);
          })
          .catch(() => false);

        const hasAvatarOrMe = await page
          .evaluate(() => {
            const sidebar = document.querySelector('.side-bar, .left-nav, nav, aside');
            const sidebarText = sidebar?.textContent || '';
            const hasSidebarLogin =
              Boolean(document.querySelector('.login-btn, .side-bar .login-btn')) ||
              sidebarText.includes('登录');
            const hasMeTab =
              Boolean(sidebar?.querySelector('a[href*="/user/profile/"]')) ||
              sidebarText.includes('我');
            return hasMeTab && !hasSidebarLogin;
          })
          .catch(() => false);

        if (hasSession && !loginModalOpen && hasAvatarOrMe) {
          loggedIn = true;
          await page.waitForTimeout(1500);
          break;
        }
        await page.waitForTimeout(1200);
      }

      if (loggedIn) {
        const account = await detectLoggedInAccount(page);
        writeLoginStatus(true, account);
        const label = account
          ? `${account.nickname}${account.redId ? `（小红书号：${account.redId}）` : ''}`
          : '你的小红书账号';
        return {
          ok: true,
          loggedIn: true,
          account,
          message: `已成功绑定账号：${label}！后续抓博主笔记和发笔记都会使用这个账号。`,
        };
      }

      return {
        ok: false,
        loggedIn: false,
        account: null,
        message: '未检测到登录完成（窗口已关闭或超时），请重新点击扫码登录。',
      };
    } catch (err) {
      return {
        ok: false,
        loggedIn: false,
        account: null,
        message: `打开小红书登录窗口失败：${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
      browserBusy = false;
      activeLoginPromise = null;
    }
  })();

  return activeLoginPromise;
}

export async function publishToXhsCreatorCenter(params: {
  title: string;
  body: string;
  tags: string[];
  imagePaths: string[];
  autoClickPublish: boolean;
}): Promise<{
  ok: boolean;
  published: boolean;
  message: string;
}> {
  if (browserBusy) {
    return {
      ok: false,
      published: false,
      message: '浏览器正在执行其他任务，请稍等片刻后重试。',
    };
  }
  if (params.imagePaths.length === 0) {
    return {
      ok: false,
      published: false,
      message: '小红书图文笔记至少需要 1 张配图。',
    };
  }

  browserBusy = true;
  let context: BrowserContext | null = null;

  try {
    // Open visible Chrome so user sees the Creator Center, can scan QR if Creator Center needs a separate login, and can review before publishing!
    context = await launchPersistentContext(false);
    const page = context.pages()[0] || (await context.newPage());
    await page.goto('https://creator.xiaohongshu.com/publish/publish?from=menu&target=image', {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });

    // Wait up to 120s for either upload input to appear OR user to scan Creator Center QR login if redirected to /login
    const uploadSelector = 'input[type="file"]';
    const deadline = Date.now() + 120_000;
    let readyForUpload = false;

    while (Date.now() < deadline) {
      if (page.isClosed()) {
        return { ok: false, published: false, message: '发布窗口已被手动关闭。' };
      }
      // Make sure we are on image tab if Creator Center defaults to video tab
      const imageTabClicked = await page
        .evaluate(() => {
          const tabs = Array.from(document.querySelectorAll('.creator-tab, [class*="tab"], span, div'));
          for (const el of tabs) {
            const text = (el.textContent || '').trim();
            if (text === '上传图文' && (el as HTMLElement).offsetHeight > 0 && (el as HTMLElement).offsetHeight < 70) {
              (el as HTMLElement).click();
              return true;
            }
          }
          return false;
        })
        .catch(() => false);

      if (imageTabClicked) {
        await page.waitForTimeout(800);
      }

      const fileInputCount = await page.locator(uploadSelector).count().catch(() => 0);
      if (fileInputCount > 0 && !page.url().includes('/login')) {
        readyForUpload = true;
        break;
      }
      await page.waitForTimeout(1200);
    }

    if (!readyForUpload) {
      return {
        ok: false,
        published: false,
        message: '等待小红书创作者中心登录或加载超时，请在浏览器中完成登录后重试。',
      };
    }

    // Upload all 1080x1440 PNG images
    const fileInput = page.locator(uploadSelector).first();
    await fileInput.setInputFiles(params.imagePaths);
    await page.waitForTimeout(2500);

    // Fill Title (max 20 chars on Xiaohongshu)
    const cleanTitle = params.title.trim().slice(0, 20);
    const titleSelectors = [
      'input[placeholder*="填写标题"]',
      'input[placeholder*="标题"]',
      '.c-input_inner',
      'input.d-text',
    ];
    for (const sel of titleSelectors) {
      const loc = page.locator(sel).first();
      if ((await loc.count().catch(() => 0)) > 0) {
        await loc.click().catch(() => {});
        await loc.fill(cleanTitle).catch(() => {});
        break;
      }
    }

    // Fill Body + Tags
    const fullContent = `${params.body.trim()}\n\n${params.tags.join(' ')}`.trim();
    const editorSelectors = [
      '#post-textarea',
      '.ql-editor',
      '.tiptap.ProseMirror',
      '[contenteditable="true"]',
      'textarea[placeholder*="正文"]',
    ];
    for (const sel of editorSelectors) {
      const loc = page.locator(sel).first();
      if ((await loc.count().catch(() => 0)) > 0) {
        await loc.click().catch(() => {});
        await loc.fill(fullContent).catch(async () => {
          await page.keyboard.insertText(fullContent);
        });
        break;
      }
    }

    await page.waitForTimeout(1200);

    if (params.autoClickPublish) {
      const clicked = await page
        .evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const pub = btns.find((b) => (b.textContent || '').trim() === '发布');
          if (pub) {
            pub.click();
            return true;
          }
          return false;
        })
        .catch(() => false);

      if (clicked) {
        await page.waitForTimeout(3500);
        await context.close().catch(() => {});
        context = null;
        return {
          ok: true,
          published: true,
          message: '已自动上传配图、填写标题正文并在小红书创作者中心点击发布！',
        };
      }
    }

    // Keep the browser window open in preview mode so user can inspect and click the final "发布" button themselves!
    // Detach cleanup until the user closes the window
    const openContext = context;
    context = null;
    openContext.on('close', () => {
      browserBusy = false;
    });

    return {
      ok: true,
      published: false,
      message:
        '已在弹出的小红书创作者中心为你自动上传全部高清配图并填好标题、正文与标签！请在浏览器中核对后点击「发布」（关掉窗口即结束）。',
    };
  } catch (err) {
    if (context) {
      await context.close().catch(() => {});
    }
    browserBusy = false;
    return {
      ok: false,
      published: false,
      message: `打开创作者中心自动填表失败：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    if (context) {
      await context.close().catch(() => {});
      browserBusy = false;
    }
  }
}

interface RawPostedNote {
  noteId: string;
  xsecToken: string;
  title: string;
  likes: number;
  type?: string;
  coverUrl?: string;
}

export interface CrawlCreatorResult {
  ok: boolean;
  needsLogin?: boolean;
  captchaBlocked?: boolean;
  message: string;
  profilePatch?: {
    name?: string;
    handle?: string;
    followers?: number;
    bio?: string;
    postingFrequency?: string;
    profileUrl?: string;
  };
  notes: CreatorNoteSample[];
}

export interface CrawlProgressEvent {
  percent: number;
  stage: string;
  detail: string;
}

export async function crawlCreatorProfile(params: {
  profileUrl: string;
  creatorName: string;
  maxNotes?: number;
  onProgress?: (ev: CrawlProgressEvent) => void;
}): Promise<CrawlCreatorResult> {
  const emit = (percent: number, stage: string, detail: string) => {
    params.onProgress?.({ percent, stage, detail });
  };

  if (browserBusy) {
    return {
      ok: false,
      message: '浏览器正在执行其他抓取或登录任务，请稍后再试。',
      notes: [],
    };
  }

  const maxNotes = Math.max(1, Math.min(8, params.maxNotes || 6));
  const cleanUrl = extractCleanUrl(params.profileUrl);
  browserBusy = true;

  let context: BrowserContext | null = null;
  try {
    emit(8, '启动抓取引擎', '正在启动本机 Chrome 持久化登录态...');
    context = await launchPersistentContext(true);
    const page = context.pages()[0] || (await context.newPage());

    const capturedUserPosted: RawPostedNote[] = [];
    const capturedFeeds = new Map<string, Record<string, unknown>>();

    page.on('response', async (resp) => {
      const url = resp.url();
      try {
        if (url.includes('/api/sns/web/v1/user_posted') && resp.status() === 200) {
          const json = (await resp.json()) as {
            data?: {
              notes?: Array<{
                note_id?: string;
                xsec_token?: string;
                display_title?: string;
                interact_info?: { liked_count?: string | number };
                type?: string;
                cover?: { url_default?: string };
              }>;
            };
          };
          for (const item of json?.data?.notes || []) {
            if (item.note_id) {
              capturedUserPosted.push({
                noteId: item.note_id,
                xsecToken: item.xsec_token || '',
                title: item.display_title || '',
                likes: parseChineseCount(item.interact_info?.liked_count),
                type: item.type,
                coverUrl: item.cover?.url_default,
              });
            }
          }
        } else if (url.includes('/api/sns/web/v1/feed') && resp.status() === 200) {
          const json = (await resp.json()) as {
            data?: { items?: Array<{ id?: string; note_card?: Record<string, unknown> }> };
          };
          for (const item of json?.data?.items || []) {
            if (item.id && item.note_card) {
              capturedFeeds.set(item.id, item.note_card);
            }
          }
        }
      } catch {
        // ignore non-json responses
      }
    });

    let targetProfileUrl = cleanUrl;

    if (!targetProfileUrl && params.creatorName.trim()) {
      emit(15, '搜索博主主页', `未提供主页链接，正在小红书搜索「${params.creatorName.trim()}」...`);
      await page.goto(
        `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(
          params.creatorName.trim()
        )}&source=web_search_result_notes&type=51`,
        { waitUntil: 'domcontentloaded', timeout: 25_000 }
      );
      await page.waitForTimeout(2800);

      const foundUrl = await page
        .evaluate(() => {
          const a = document.querySelector('a[href*="/user/profile/"]') as HTMLAnchorElement | null;
          return a?.href || '';
        })
        .catch(() => '');

      if (foundUrl) {
        targetProfileUrl = foundUrl;
      }
    }

    if (!targetProfileUrl) {
      const loggedIn = await isPageLoggedIn(context, page);
      return {
        ok: false,
        needsLogin: !loggedIn,
        message: loggedIn
          ? `未能在搜索页自动定位到博主「${params.creatorName}」的主页，请补充填写小红书主页链接后重试。`
          : '小红书搜索博主需要先扫码登录一次。请点击上方「登录小红书」扫码后再试。',
        notes: [],
      };
    }

    emit(22, '访问博主主页', '正在打开小红书主页并读取博主资料与笔记列表...');
    await page.goto(targetProfileUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(3200);

    const pageText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const pageUrlNow = page.url();
    if (
      pageUrlNow.includes('captcha') ||
      pageText.includes('安全验证') ||
      pageText.includes('滑块验证') ||
      pageText.includes('请完成验证')
    ) {
      return {
        ok: false,
        captchaBlocked: true,
        needsLogin: true,
        message:
          '小红书触发了安全验证或登录提示。请点击「登录小红书」在真实 Chrome 窗口里完成一次登录/验证后，再点击一键自动抓取。',
        notes: [],
      };
    }

    const loggedInNow = await isPageLoggedIn(context, page);
    if (loggedInNow) writeLoginStatus(true);

    const extracted = await page
      .evaluate(() => {
        const w = window as unknown as {
          __INITIAL_STATE__?: {
            user?: {
              userPageData?: {
                value?: {
                  basicInfo?: { nickname?: string; redId?: string; desc?: string };
                  interactions?: Array<{ type?: string; name?: string; count?: string }>;
                };
                basicInfo?: { nickname?: string; redId?: string; desc?: string };
                interactions?: Array<{ type?: string; name?: string; count?: string }>;
              };
              notes?: {
                value?: unknown[][];
              } | unknown[][];
            };
          };
        };

        const state = w.__INITIAL_STATE__?.user;
        const pageData = state?.userPageData?.value || state?.userPageData;
        const basicInfo = pageData?.basicInfo || {};
        const interactions = pageData?.interactions || [];
        const fansEntry = interactions.find(
          (i) => i.type === 'fans' || (i.name && i.name.includes('粉丝'))
        );

        const rawNotesContainer = Array.isArray(state?.notes)
          ? state?.notes
          : Array.isArray(state?.notes?.value)
            ? state?.notes?.value
            : [];

        const stateNotes: Array<{
          noteId: string;
          xsecToken: string;
          title: string;
          likes: string;
          type: string;
          coverUrl: string;
        }> = [];

        for (const group of rawNotesContainer) {
          if (!Array.isArray(group)) continue;
          for (const entry of group as Array<Record<string, unknown>>) {
            const nc = (entry?.noteCard || entry) as Record<string, unknown>;
            const noteId = String(nc?.noteId || entry?.id || '');
            if (!noteId) continue;
            const interact = (nc?.interactInfo || {}) as Record<string, unknown>;
            const cover = (nc?.cover || {}) as Record<string, unknown>;
            stateNotes.push({
              noteId,
              xsecToken: String(entry?.xsecToken || nc?.xsecToken || ''),
              title: String(nc?.displayTitle || nc?.title || ''),
              likes: String(interact?.likedCount || '0'),
              type: String(nc?.type || 'normal'),
              coverUrl: String(cover?.urlDefault || cover?.url || ''),
            });
          }
        }

        const domNotes: Array<{
          noteId: string;
          xsecToken: string;
          title: string;
          likes: string;
          href: string;
        }> = [];
        const sections = document.querySelectorAll('section.note-item, [class*="note-item"]');
        sections.forEach((sec) => {
          const link = sec.querySelector('a[href*="/explore/"], a[href*="/user/profile/"]') as HTMLAnchorElement | null;
          const coverLink = sec.querySelector('a.cover, a[href*="xsec_token"]') as HTMLAnchorElement | null;
          const href = coverLink?.href || link?.href || '';
          const idMatch = href.match(/\/(?:explore|discovery\/item)\/([a-zA-Z0-9]+)/);
          const tokenMatch = href.match(/xsec_token=([^&]+)/);
          const titleEl = sec.querySelector('.title, .footer .title, span[class*="title"]');
          const countEl = sec.querySelector('.count, [class*="like"] .count');
          if (idMatch?.[1]) {
            domNotes.push({
              noteId: idMatch[1],
              xsecToken: tokenMatch ? decodeURIComponent(tokenMatch[1]) : '',
              title: (titleEl?.textContent || '').trim(),
              likes: (countEl?.textContent || '0').trim(),
              href,
            });
          }
        });

        return {
          nickname: basicInfo.nickname || '',
          redId: basicInfo.redId || '',
          bio: basicInfo.desc || '',
          fans: fansEntry?.count || '',
          stateNotes,
          domNotes,
        };
      })
      .catch(() => ({
        nickname: '',
        redId: '',
        bio: '',
        fans: '',
        stateNotes: [],
        domNotes: [],
      }));

    const mergedMap = new Map<string, RawPostedNote>();
    for (const n of capturedUserPosted) {
      mergedMap.set(n.noteId, n);
    }
    for (const n of extracted.stateNotes) {
      if (!mergedMap.has(n.noteId)) {
        mergedMap.set(n.noteId, {
          noteId: n.noteId,
          xsecToken: n.xsecToken,
          title: n.title,
          likes: parseChineseCount(n.likes),
          type: n.type,
          coverUrl: n.coverUrl,
        });
      }
    }
    for (const n of extracted.domNotes) {
      if (!mergedMap.has(n.noteId)) {
        mergedMap.set(n.noteId, {
          noteId: n.noteId,
          xsecToken: n.xsecToken,
          title: n.title,
          likes: parseChineseCount(n.likes),
        });
      }
    }

    const candidates = Array.from(mergedMap.values());
    if (candidates.length === 0) {
      return {
        ok: false,
        needsLogin: !loggedInNow,
        message: loggedInNow
          ? '已打开博主主页，但未读取到公开笔记列表（可能主页链接已过期或该账号暂无公开笔记）。建议在小红书重新复制主页链接。'
          : '小红书当前拦截了未登录访问的笔记列表。点击「登录小红书」扫码一次后，即可自动抓取该博主笔记！',
        notes: [],
      };
    }

    const selected = [...candidates]
      .sort((a, b) => b.likes - a.likes)
      .slice(0, maxNotes);

    emit(
      32,
      '已扫描主页笔记',
      `识别到博主「${extracted.nickname || params.creatorName}」共 ${candidates.length} 篇公开笔记，精选高赞前 ${selected.length} 篇开始抓取正文...`
    );

    const fetchedNotes: CreatorNoteSample[] = [];
    let detailBlockedCount = 0;

    for (let idx = 0; idx < selected.length; idx += 1) {
      const item = selected[idx];
      const stepPercent = Math.round(35 + ((idx + 1) / selected.length) * 38);
      emit(
        stepPercent,
        `抓取高赞笔记 (${idx + 1}/${selected.length})`,
        `正在读取《${(item.title || '无标题笔记').slice(0, 24)}》（赞 ${item.likes.toLocaleString()}）...`
      );
      const noteUrl = item.xsecToken
        ? `https://www.xiaohongshu.com/explore/${item.noteId}?xsec_token=${encodeURIComponent(
            item.xsecToken
          )}&xsec_source=pc_user`
        : `https://www.xiaohongshu.com/explore/${item.noteId}`;

      try {
        await page.goto(noteUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
        await page.waitForTimeout(1500);

        const detailText = await page
          .evaluate(() => document.body?.innerText || '')
          .catch(() => '');
        if (
          detailText.includes('安全验证') ||
          detailText.includes('滑块验证') ||
          detailText.includes('登录后查看')
        ) {
          detailBlockedCount += 1;
          if (item.title) {
            fetchedNotes.push({
              id: `note-${crypto.randomBytes(4).toString('hex')}`,
              title: item.title,
              content: `（需完成小红书扫码登录以抓取完整正文。当前已获取标题：${item.title}）`,
              tags: [],
              likes: item.likes,
              collects: 0,
              comments: 0,
              publishedAt: new Date().toISOString().slice(0, 10),
              coverStyleNote: item.type === 'video' ? '视频笔记封面' : '图文笔记封面',
              sourceUrl: noteUrl,
            });
          }
          continue;
        }

        const feedCard = capturedFeeds.get(item.noteId) as
          | {
              title?: string;
              desc?: string;
              type?: string;
              time?: number;
              tag_list?: Array<{ name?: string }>;
              interact_info?: {
                liked_count?: string | number;
                collected_count?: string | number;
                comment_count?: string | number;
              };
              image_list?: unknown[];
            }
          | undefined;

        if (feedCard && (feedCard.desc || feedCard.title)) {
          const tags = (feedCard.tag_list || [])
            .map((t) => (t.name ? (t.name.startsWith('#') ? t.name : `#${t.name}`) : ''))
            .filter(Boolean);
          const publishedAt = feedCard.time
            ? new Date(feedCard.time).toISOString().slice(0, 10)
            : new Date().toISOString().slice(0, 10);
          const imgCount = Array.isArray(feedCard.image_list) ? feedCard.image_list.length : 0;

          fetchedNotes.push({
            id: `note-${crypto.randomBytes(4).toString('hex')}`,
            title: (feedCard.title || item.title || '无标题笔记').trim(),
            content: (feedCard.desc || item.title || '').trim(),
            tags,
            likes: parseChineseCount(feedCard.interact_info?.liked_count ?? item.likes),
            collects: parseChineseCount(feedCard.interact_info?.collected_count),
            comments: parseChineseCount(feedCard.interact_info?.comment_count),
            publishedAt,
            coverStyleNote:
              feedCard.type === 'video'
                ? '视频笔记'
                : imgCount > 0
                  ? `图文轮播（共 ${imgCount} 张图）`
                  : '图文笔记',
            sourceUrl: noteUrl,
          });
          continue;
        }

        const domDetail = await page
          .evaluate(() => {
            const w = window as unknown as {
              __INITIAL_STATE__?: {
                note?: {
                  noteDetailMap?: Record<
                    string,
                    {
                      note?: {
                        title?: string;
                        desc?: string;
                        type?: string;
                        time?: number;
                        tagList?: Array<{ name?: string }>;
                        interactInfo?: {
                          likedCount?: string;
                          collectedCount?: string;
                          commentCount?: string;
                        };
                        imageList?: unknown[];
                      };
                    }
                  >;
                };
              };
            };
            const detailMap = w.__INITIAL_STATE__?.note?.noteDetailMap;
            if (detailMap) {
              const firstKey = Object.keys(detailMap)[0];
              const n = detailMap[firstKey]?.note;
              if (n && (n.desc || n.title)) {
                return {
                  title: n.title || '',
                  desc: n.desc || '',
                  tags: (n.tagList || []).map((t) => t.name || '').filter(Boolean),
                  likes: n.interactInfo?.likedCount || '0',
                  collects: n.interactInfo?.collectedCount || '0',
                  comments: n.interactInfo?.commentCount || '0',
                  time: n.time || 0,
                  imgCount: Array.isArray(n.imageList) ? n.imageList.length : 0,
                  type: n.type || 'normal',
                };
              }
            }

            const title = (
              document.querySelector('#detail-title, .title, [class*="note-content"] .title')
                ?.textContent || ''
            ).trim();
            const desc = (
              document.querySelector('#detail-desc, .desc, [class*="note-text"]')?.textContent || ''
            ).trim();
            const tags = Array.from(document.querySelectorAll('a.tag, a#hash-tag'))
              .map((el) => (el.textContent || '').trim())
              .filter(Boolean);
            const likes = (
              document.querySelector('.like-wrapper .count, [class*="like"] .count')
                ?.textContent || '0'
            ).trim();
            const collects = (
              document.querySelector('.collect-wrapper .count, [class*="collect"] .count')
                ?.textContent || '0'
            ).trim();
            const comments = (
              document.querySelector('.chat-wrapper .count, [class*="comment"] .count')
                ?.textContent || '0'
            ).trim();

            return {
              title,
              desc,
              tags,
              likes,
              collects,
              comments,
              time: 0,
              imgCount: document.querySelectorAll('.swiper-slide img').length,
              type: 'normal',
            };
          })
          .catch(() => null);

        if (domDetail && (domDetail.desc || domDetail.title)) {
          const tags = domDetail.tags.map((t) => (t.startsWith('#') ? t : `#${t}`));
          fetchedNotes.push({
            id: `note-${crypto.randomBytes(4).toString('hex')}`,
            title: (domDetail.title || item.title || '无标题笔记').trim(),
            content: (domDetail.desc || domDetail.title || item.title).trim(),
            tags,
            likes: parseChineseCount(domDetail.likes) || item.likes,
            collects: parseChineseCount(domDetail.collects),
            comments: parseChineseCount(domDetail.comments),
            publishedAt: domDetail.time
              ? new Date(domDetail.time).toISOString().slice(0, 10)
              : new Date().toISOString().slice(0, 10),
            coverStyleNote:
              domDetail.type === 'video'
                ? '视频笔记'
                : domDetail.imgCount > 0
                  ? `图文轮播（共 ${domDetail.imgCount} 张图）`
                  : '图文笔记',
            sourceUrl: noteUrl,
          });
        }
      } catch {
        // skip single failed note
      }
    }

    const profilePatch: CrawlCreatorResult['profilePatch'] = {};
    if (extracted.nickname) profilePatch.name = extracted.nickname;
    if (extracted.redId) profilePatch.handle = extracted.redId;
    if (extracted.bio) profilePatch.bio = extracted.bio;
    if (extracted.fans) {
      const f = parseChineseCount(extracted.fans);
      if (f > 0) profilePatch.followers = f;
    }
    if (targetProfileUrl) profilePatch.profileUrl = targetProfileUrl;

    // Infer posting frequency automatically from fetched publish dates
    const validTimestamps = fetchedNotes
      .map((n) => Date.parse(n.publishedAt))
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => b - a);
    if (validTimestamps.length >= 2) {
      const spanDays = Math.max(
        1,
        (validTimestamps[0] - validTimestamps[validTimestamps.length - 1]) / (1000 * 3600 * 24)
      );
      const perWeek = (validTimestamps.length / spanDays) * 7;
      if (perWeek >= 5) {
        profilePatch.postingFrequency = '高频更新 · 约每周 5 篇以上';
      } else if (perWeek >= 2.2) {
        profilePatch.postingFrequency = `稳定更新 · 约每周 ${Math.round(perWeek)} 篇`;
      } else if (perWeek >= 0.8) {
        profilePatch.postingFrequency = '常规节奏 · 约每周 1–2 篇';
      } else {
        const perMonth = Math.max(1, Math.round((validTimestamps.length / spanDays) * 30));
        profilePatch.postingFrequency = `低频精品 · 约每月 ${perMonth} 篇`;
      }
    }

    if (fetchedNotes.length === 0) {
      return {
        ok: false,
        needsLogin: !loggedInNow || detailBlockedCount > 0,
        profilePatch,
        message:
          '看到了博主主页，但笔记正文被小红书登录墙拦截。请点击「登录小红书」扫码一次后重试，即可抓取全部正文！',
        notes: [],
      };
    }

    return {
      ok: true,
      needsLogin: detailBlockedCount > 0 && !loggedInNow,
      profilePatch,
      message:
        detailBlockedCount > 0
          ? `已抓取 ${fetchedNotes.length} 篇笔记（其中 ${detailBlockedCount} 篇正文受未登录限制，扫码登录后可获取 100% 完整正文）。`
          : `成功自动抓取 ${fetchedNotes.length} 篇高赞笔记！`,
      notes: fetchedNotes,
    };
  } catch (err) {
    return {
      ok: false,
      message: `自动抓取遇到异常：${err instanceof Error ? err.message : String(err)}`,
      notes: [],
    };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
    browserBusy = false;
  }
}
