import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from '../shared/types.js';

function cleanBaseUrl(url: string, fallback: string): string {
  const trimmed = (url || '').trim().replace(/\/+$/, '');
  return trimmed || fallback;
}

function resolveBinary(candidates: string[]): string {
  for (const cand of candidates) {
    if (cand.includes('/') && fs.existsSync(cand)) return cand;
  }
  return candidates[candidates.length - 1];
}

export function getAgyBinary(): string {
  return resolveBinary([
    path.join(os.homedir(), '.local/bin/agy'),
    '/usr/local/bin/agy',
    'agy',
  ]);
}

export function getCodexBinary(): string {
  const nvmBin = process.execPath ? path.dirname(process.execPath) : '';
  return resolveBinary([
    nvmBin ? path.join(nvmBin, 'codex') : '',
    '/usr/local/bin/codex',
    '/opt/homebrew/bin/codex',
    'codex',
  ].filter(Boolean));
}

function runCliProcess(
  command: string,
  args: string[],
  stdinText?: string,
  timeoutMs = 180_000
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: {
        ...process.env,
        PATH: `${path.join(os.homedir(), '.local/bin')}:${path.dirname(process.execPath)}:${process.env.PATH || ''}`,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGTERM');
      reject(new Error(`本地 CLI 调用超时（>${Math.round(timeoutMs / 1000)}秒），请稍后重试。`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(new Error(`无法启动本地命令 ${command}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(
          new Error(
            `本地 CLI 退出码 ${code}：${(stderr || stdout).trim().slice(0, 320)}`
          )
        );
        return;
      }
      resolve({ stdout, stderr });
    });

    if (stdinText !== undefined) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

export function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('模型返回内容不是合法 JSON，请重试或切换模型。');
  }
}

function getEffectiveImageApiKey(config: AppConfig): string {
  if (config.image.reuseTextKey && config.image.provider === config.text.provider) {
    return config.text.apiKey;
  }
  return config.image.apiKey || (config.image.reuseTextKey ? config.text.apiKey : '');
}

export async function generateStructuredJson<T>(
  config: AppConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T; rawText: string; provider: string; model: string }> {
  const { provider, apiKey, baseUrl, model } = config.text;

  // 1. Local Antigravity Subscription CLI (No API Key required!)
  if (provider === 'agy-cli') {
    const agyBin = getAgyBinary();
    const targetModel = model || 'gemini-4-hydrogen-medium';
    const combinedPrompt = `${systemPrompt}\n\n严格要求：只输出一个合法 JSON 对象，不要调用任何工具、不要读写文件、不要输出多余说明或 Markdown 围栏。\n\n${userPrompt}`;
    const { stdout } = await runCliProcess(
      agyBin,
      [
        '--disable-slash-commands',
        '--model',
        targetModel,
        '--output-format',
        'text',
        '-p',
        combinedPrompt,
      ],
      undefined,
      180_000
    );
    if (!stdout.trim()) {
      throw new Error('Antigravity 本地订阅 CLI 未返回内容，请检查登录状态。');
    }
    return {
      data: extractJsonObject<T>(stdout),
      rawText: stdout,
      provider: 'agy-cli',
      model: targetModel,
    };
  }

  // 2. Local Codex (ChatGPT Subscription) CLI (No API Key required!)
  if (provider === 'codex-cli') {
    const codexBin = getCodexBinary();
    const tmpOut = path.join(os.tmpdir(), `redmuse-codex-${crypto.randomBytes(4).toString('hex')}.txt`);
    const combinedPrompt = `${systemPrompt}\n\n严格要求：只输出一个合法 JSON 对象，不要执行任何命令、不要修改任何文件、不要输出多余说明或 Markdown 围栏。\n\n${userPrompt}`;
    const args = [
      'exec',
      '--skip-git-repo-check',
      '--ephemeral',
      '-s',
      'read-only',
      '-c',
      'approval_policy="never"',
      '-c',
      'model_reasoning_effort="low"',
      '-o',
      tmpOut,
    ];
    if (model && model !== 'default') {
      args.push('-m', model);
    }
    args.push('-');

    try {
      const { stdout } = await runCliProcess(codexBin, args, combinedPrompt, 180_000);
      const output = fs.existsSync(tmpOut) ? fs.readFileSync(tmpOut, 'utf-8') : stdout;
      if (!output.trim()) {
        throw new Error('Codex 本地订阅未返回内容，请运行 codex login status 检查登录态。');
      }
      return {
        data: extractJsonObject<T>(output),
        rawText: output,
        provider: 'codex-cli',
        model: model || 'ChatGPT 默认订阅模型',
      };
    } finally {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    }
  }

  // 3. Google Gemini API Key mode
  if (!apiKey.trim()) {
    throw new Error('请先在左侧「模型与配置」页面填写 API Key，或直接切换为免 Key 的「本地订阅模式」。');
  }

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey: apiKey.trim(),
      ...(baseUrl.trim()
        ? { httpOptions: { baseUrl: baseUrl.trim(), timeout: 180_000 } }
        : { httpOptions: { timeout: 180_000 } }),
    });

    const interaction = await ai.interactions.create({
      model: model || 'gemini-4-hydrogen',
      system_instruction: systemPrompt,
      input: userPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
      },
    });

    const rawText = interaction.output_text || '';
    if (!rawText.trim()) {
      throw new Error('Gemini 未返回文本内容，请检查模型名称或配额。');
    }
    return {
      data: extractJsonObject<T>(rawText),
      rawText,
      provider: 'gemini',
      model: model || 'gemini-4-hydrogen',
    };
  }

  // 4. OpenAI or OpenAI-compatible API Key mode
  const endpointBase = cleanBaseUrl(baseUrl, 'https://api.openai.com/v1');
  const targetModel = model || 'gpt-4o';

  const makeRequest = async (useJsonFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: targetModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7,
    };
    if (useJsonFormat) {
      body.response_format = { type: 'json_object' };
    }
    const res = await fetch(`${endpointBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`OpenAI 兼容接口报错 (${res.status}): ${text.slice(0, 320)}`);
    }
    return JSON.parse(text) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
  };

  let jsonResp;
  try {
    jsonResp = await makeRequest(true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('response_format')) {
      jsonResp = await makeRequest(false);
    } else {
      throw err;
    }
  }

  const rawText = jsonResp.choices?.[0]?.message?.content || '';
  if (!rawText.trim()) {
    throw new Error('OpenAI 兼容接口未返回有效文本内容。');
  }
  return {
    data: extractJsonObject<T>(rawText),
    rawText,
    provider: 'openai',
    model: targetModel,
  };
}

export async function generateImageAsset(
  config: AppConfig,
  prompt: string
): Promise<{ base64: string; mimeType: string; provider: string; model: string }> {
  const { provider, baseUrl, model, aspectRatio, imageSize } = config.image;

  // 1. Local Antigravity Subscription Nano Banana image-generator (No API Key!)
  if (provider === 'agy-cli') {
    const agyBin = getAgyBinary();
    const ratioNote = aspectRatio || '3:4';
    const cliPrompt = `Invoke the image-generator subagent to generate one ${ratioNote} vertical high-aesthetic image for Xiaohongshu matching this exact brief: "${prompt.replace(/"/g, "'")}". Wait for the image-generator subagent to finish, then reply ONLY with raw JSON: {"imagePath":"<exact absolute file path returned by image-generator>"}`;

    const { stdout } = await runCliProcess(
      agyBin,
      [
        '--dangerously-skip-permissions',
        '--disable-slash-commands',
        '--model',
        'gemini-4-hydrogen-low',
        '--output-format',
        'text',
        '-p',
        cliPrompt,
      ],
      undefined,
      240_000
    );

    let imagePath = '';
    try {
      const parsed = extractJsonObject<{ imagePath?: string }>(stdout);
      imagePath = parsed.imagePath || '';
    } catch {
      const pathMatch = stdout.match(/(\/[^\s"'`]+\.(?:png|jpg|jpeg|webp))/i);
      imagePath = pathMatch?.[1] || '';
    }

    if (!imagePath || !fs.existsSync(imagePath)) {
      throw new Error(
        `Antigravity 本地订阅生图未找到生成文件（输出：${stdout.trim().slice(0, 200)}）`
      );
    }

    const buf = fs.readFileSync(imagePath);
    const ext = path.extname(imagePath).toLowerCase();
    const mimeType =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';

    return {
      base64: buf.toString('base64'),
      mimeType,
      provider: 'agy-cli',
      model: 'Nano Banana (本地订阅)',
    };
  }

  // 2. API Key modes (Gemini / OpenAI)
  const apiKey = getEffectiveImageApiKey(config).trim();
  if (!apiKey) {
    throw new Error('请先在「模型与配置」页面填写生图 API Key，或切换为免 Key 的「Antigravity 本地订阅生图」。');
  }

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
        timeout: 300_000,
      },
    });

    const targetModel = model || 'gemini-nano-banana-2.1';
    const interaction = await ai.interactions.create({
      model: targetModel,
      input: prompt,
      response_modalities: ['image'],
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio || '3:4',
        image_size: imageSize || '1K',
      },
    });

    if (interaction.output_image?.data) {
      return {
        base64: interaction.output_image.data,
        mimeType: interaction.output_image.mime_type || 'image/png',
        provider: 'gemini',
        model: targetModel,
      };
    }

    for (const step of interaction.steps ?? []) {
      if (step.type !== 'model_output') continue;
      for (const item of step.content ?? []) {
        if (item.type === 'image' && item.data) {
          return {
            base64: item.data,
            mimeType: item.mime_type || 'image/png',
            provider: 'gemini',
            model: targetModel,
          };
        }
      }
    }

    throw new Error('Gemini 生图接口未返回图像数据，请确认所选模型支持生图或账号已开通权限。');
  }

  const endpointBase = cleanBaseUrl(baseUrl, 'https://api.openai.com/v1');
  const targetModel = model || 'gpt-image-1';
  const sizeMap: Record<string, string> = {
    '3:4': '1024x1536',
    '4:5': '1024x1536',
    '9:16': '1024x1536',
    '1:1': '1024x1024',
  };
  const dalleSizeMap: Record<string, string> = {
    '3:4': '1024x1792',
    '4:5': '1024x1792',
    '9:16': '1024x1792',
    '1:1': '1024x1024',
  };
  const isDalle = targetModel.toLowerCase().includes('dall-e');
  const payload: Record<string, unknown> = {
    model: targetModel,
    prompt,
    n: 1,
    size: isDalle ? dalleSizeMap[aspectRatio] || '1024x1792' : sizeMap[aspectRatio] || '1024x1536',
  };
  if (isDalle) {
    payload.response_format = 'b64_json';
  }

  const res = await fetch(`${endpointBase}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`OpenAI 生图接口报错 (${res.status}): ${text.slice(0, 320)}`);
  }

  const parsed = JSON.parse(text) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = parsed.data?.[0];
  if (first?.b64_json) {
    return {
      base64: first.b64_json,
      mimeType: 'image/png',
      provider: 'openai',
      model: targetModel,
    };
  }
  if (first?.url) {
    const imgRes = await fetch(first.url);
    if (!imgRes.ok) {
      throw new Error('成功拿到图片链接，但下载远程图片失败。');
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    return {
      base64: buf.toString('base64'),
      mimeType: imgRes.headers.get('content-type') || 'image/png',
      provider: 'openai',
      model: targetModel,
    };
  }

  throw new Error('生图接口返回结果缺少图片数据。');
}

export async function testTextConnection(config: AppConfig): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  const result = await generateStructuredJson<{ status: string; reply: string }>(
    config,
    '你是连接测试助手，只返回 JSON：{"status":"ok","reply":"连接成功"}',
    '请回复连接测试成功。'
  );
  return {
    ok: true,
    latencyMs: Date.now() - start,
    message: `${result.provider.toUpperCase()} · ${result.model} 连接成功（${Date.now() - start} ms）`,
  };
}

export async function testImageConnection(config: AppConfig): Promise<{ ok: boolean; latencyMs: number; previewDataUrl: string; message: string }> {
  const start = Date.now();
  const result = await generateImageAsset(
    config,
    'Minimalist studio photography of a single ceramic coffee cup on a warm white linen table, soft morning sunlight, clean editorial aesthetic, no text.'
  );
  return {
    ok: true,
    latencyMs: Date.now() - start,
    previewDataUrl: `data:${result.mimeType};base64,${result.base64}`,
    message: `${result.provider.toUpperCase()} · ${result.model} 生图测试成功（${Date.now() - start} ms）`,
  };
}
