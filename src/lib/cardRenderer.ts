import type { SlideAsset } from '../../shared/types';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const chars = Array.from(text || '');
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
): void {
  const imgRatio = img.width / img.height;
  const targetRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

export async function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: SlideAsset,
  totalSlides: number,
  creatorLabel: string
): Promise<void> {
  const W = 1080;
  const H = 1440;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = slide.accentColor || '#D92D47';

  // Mode 1: Pure AI Photo
  if (slide.generatedImageUrl && slide.overlayMode === 'ai-photo-clean') {
    try {
      const img = await loadImage(slide.generatedImageUrl);
      drawCoverImage(ctx, img, W, H);
      return;
    } catch {
      // fallback to card rendering
    }
  }

  // Mode 2: AI Photo + Crisp Editorial Typography Overlay
  if (slide.generatedImageUrl && slide.overlayMode === 'ai-photo-with-type') {
    try {
      const img = await loadImage(slide.generatedImageUrl);
      drawCoverImage(ctx, img, W, H);

      // Neutral scrim at bottom for high legibility
      const grad = ctx.createLinearGradient(0, H * 0.48, 0, H);
      grad.addColorStop(0, 'rgba(19, 20, 22, 0)');
      grad.addColorStop(0.55, 'rgba(19, 20, 22, 0.68)');
      grad.addColorStop(1, 'rgba(19, 20, 22, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.48, W, H * 0.52);

      // Top badge
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(72, 72, 220, 44);
      ctx.fillStyle = '#131416';
      ctx.font = '600 22px "IBM Plex Sans", "Noto Sans SC", sans-serif';
      ctx.fillText(`0${slide.index} / 0${totalSlides}`, 96, 102);

      // Headline
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 76px "Noto Sans SC", "IBM Plex Sans", sans-serif';
      const headLines = wrapLines(ctx, slide.headline, W - 144).slice(0, 3);
      let y = H - 290 - (headLines.length - 1) * 92;
      for (const line of headLines) {
        ctx.fillText(line, 72, y);
        y += 96;
      }

      if (slide.subheadline) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = '400 34px "Noto Sans SC", "IBM Plex Sans", sans-serif';
        const subLines = wrapLines(ctx, slide.subheadline, W - 144).slice(0, 2);
        y += 12;
        for (const line of subLines) {
          ctx.fillText(line, 72, y);
          y += 48;
        }
      }

      // Accent bar
      ctx.fillStyle = accent;
      ctx.fillRect(72, H - 84, 100, 8);
      return;
    } catch {
      // fallback
    }
  }

  // Mode 3: Editorial Card Renderer (4 distinct high-taste layouts)
  const isQuote = slide.template === 'quote-card';
  const isComparison = slide.template === 'comparison-card';
  const isChecklist = slide.template === 'checklist-card';

  // Background
  ctx.fillStyle = isQuote ? '#16171A' : '#FBFAFA';
  ctx.fillRect(0, 0, W, H);

  // Subtle top accent band
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 14);

  // Header metadata row
  ctx.fillStyle = isQuote ? '#A6A8AD' : '#63666B';
  ctx.font = '500 26px "IBM Plex Mono", "Noto Sans SC", sans-serif';
  ctx.fillText(`SLIDE 0${slide.index} / 0${totalSlides}`, 80, 104);

  ctx.textAlign = 'right';
  ctx.fillText(creatorLabel || 'REDMUSE STUDIO', W - 80, 104);
  ctx.textAlign = 'left';

  // Thin divider
  ctx.fillStyle = isQuote ? '#2B2D33' : '#E7E4E4';
  ctx.fillRect(80, 134, W - 160, 2);

  // Role tag
  const roleLabel =
    slide.role === 'cover' ? '封面 · 核心主题' : slide.role === 'summary' ? '行动清单 · 总结' : '深度拆解 · 要点';
  ctx.fillStyle = isQuote ? 'rgba(255,255,255,0.1)' : '#F2EFEF';
  ctx.fillRect(80, 178, 250, 48);
  ctx.fillStyle = isQuote ? '#FFFFFF' : accent;
  ctx.font = '600 24px "Noto Sans SC", sans-serif';
  ctx.fillText(roleLabel, 104, 210);

  // Main headline
  ctx.fillStyle = isQuote ? '#FFFFFF' : '#131416';
  ctx.font = slide.role === 'cover'
    ? '700 84px "Noto Sans SC", "IBM Plex Sans", sans-serif'
    : '700 66px "Noto Sans SC", "IBM Plex Sans", sans-serif';
  const headLines = wrapLines(ctx, slide.headline, W - 160).slice(0, 4);
  let y = 330;
  for (const line of headLines) {
    ctx.fillText(line, 80, y);
    y += slide.role === 'cover' ? 108 : 88;
  }

  // Subheadline
  if (slide.subheadline) {
    y += 14;
    ctx.fillStyle = isQuote ? '#C8CBD0' : '#4E5054';
    ctx.font = '400 36px "Noto Sans SC", "IBM Plex Sans", sans-serif';
    const subLines = wrapLines(ctx, slide.subheadline, W - 160).slice(0, 3);
    for (const line of subLines) {
      ctx.fillText(line, 80, y);
      y += 54;
    }
  }

  // Accent short bar
  y += 26;
  ctx.fillStyle = accent;
  ctx.fillRect(80, y, 88, 7);
  y += 64;

  // Bullets body
  const bullets = slide.bullets || [];
  if (isComparison && bullets.length >= 2) {
    const colW = (W - 192) / 2;
    bullets.slice(0, 4).forEach((item, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = 80 + col * (colW + 32);
      const by = y + row * 230;
      ctx.fillStyle = col === 0 ? '#F4F2F2' : '#FDF2F4';
      ctx.fillRect(bx, by, colW, 198);
      ctx.fillStyle = col === 0 ? '#5B5D60' : accent;
      ctx.fillRect(bx, by, 8, 198);

      ctx.fillStyle = '#131416';
      ctx.font = '600 30px "Noto Sans SC", sans-serif';
      const lines = wrapLines(ctx, item, colW - 56).slice(0, 4);
      let ty = by + 56;
      for (const ln of lines) {
        ctx.fillText(ln, bx + 32, ty);
        ty += 42;
      }
    });
  } else if (bullets.length > 0) {
    bullets.slice(0, 5).forEach((item, idx) => {
      if (isChecklist) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(80, y - 34, W - 160, 108);
        ctx.strokeStyle = '#E8E6E6';
        ctx.lineWidth = 2;
        ctx.strokeRect(80, y - 34, W - 160, 108);

        ctx.fillStyle = accent;
        ctx.font = '600 30px "IBM Plex Mono", sans-serif';
        ctx.fillText(`0${idx + 1}`, 110, y + 28);

        ctx.fillStyle = '#131416';
        ctx.font = '500 32px "Noto Sans SC", sans-serif';
        const lines = wrapLines(ctx, item, W - 300).slice(0, 2);
        let ty = lines.length === 1 ? y + 28 : y + 10;
        for (const ln of lines) {
          ctx.fillText(ln, 184, ty);
          ty += 42;
        }
        y += 132;
      } else {
        ctx.fillStyle = accent;
        ctx.fillRect(80, y - 14, 14, 14);
        ctx.fillStyle = isQuote ? '#F3F4F6' : '#1E2024';
        ctx.font = '500 34px "Noto Sans SC", sans-serif';
        const lines = wrapLines(ctx, item, W - 210).slice(0, 2);
        for (const ln of lines) {
          ctx.fillText(ln, 118, y);
          y += 48;
        }
        y += 28;
      }
    });
  }

  // Footer
  ctx.fillStyle = isQuote ? '#2B2D33' : '#E7E4E4';
  ctx.fillRect(80, H - 122, W - 160, 2);
  ctx.fillStyle = isQuote ? '#8B8F96' : '#6B6B6E';
  ctx.font = '400 24px "Noto Sans SC", sans-serif';
  ctx.fillText('原创升级笔记 · 收藏备用', 80, H - 68);
  ctx.textAlign = 'right';
  ctx.fillText(`P${slide.index}`, W - 80, H - 68);
  ctx.textAlign = 'left';
}

export async function renderSlideToDataUrl(
  slide: SlideAsset,
  totalSlides: number,
  creatorLabel: string
): Promise<string> {
  const canvas = document.createElement('canvas');
  await renderSlideToCanvas(canvas, slide, totalSlides, creatorLabel);
  return canvas.toDataURL('image/png');
}

export async function downloadSlidePng(
  slide: SlideAsset,
  totalSlides: number,
  creatorLabel: string,
  filename: string
): Promise<void> {
  const url = await renderSlideToDataUrl(slide, totalSlides, creatorLabel);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
