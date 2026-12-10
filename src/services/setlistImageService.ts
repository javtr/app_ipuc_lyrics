import { BaseSong, SedeSongOverride, Setlist } from '../types';
import { resolveSongForDisplay } from './songResolver';
import { isSetlistNoteItem, normalizeSearchText } from './songEditorHelper';

export interface SetlistImageRow {
  kind: 'song' | 'note';
  songNumber?: number;
  text: string;
  keyLabel?: string;
}

export interface GenerateSetlistImageOptions {
  setlist: Setlist;
  songs: BaseSong[];
  overrides?: SedeSongOverride[];
  targetSedeId?: string;
  sedeLabel: string;
  isMusicianMode?: boolean;
}

export type SetlistImageShareResult = 'copied' | 'shared' | 'downloaded' | 'error';

/**
 * Construye las filas ordenadas: únicamente las canciones llevan numeración y siempre incluyen su tono.
 */
export function buildSetlistImageRows({
  setlist,
  songs,
  overrides = [],
  targetSedeId
}: Pick<GenerateSetlistImageOptions, 'setlist' | 'songs' | 'overrides' | 'targetSedeId' | 'isMusicianMode'>): SetlistImageRow[] {
  let songCounter = 0;
  const resolvedSedeId = targetSedeId || setlist.sedeId || 'general';
  const songsById = new Map(songs.map(song => [song.id, song]));

  return setlist.items.map(item => {
    if (isSetlistNoteItem(item)) {
      return {
        kind: 'note',
        text: (item.notes || '').trim() || '(Sin texto)'
      };
    }

    songCounter += 1;
    const baseSong = songsById.get(item.songId);
    const resolved = baseSong
      ? resolveSongForDisplay(baseSong, resolvedSedeId, overrides)
      : null;
    const songKey = (resolved?.key || item.key || baseSong?.originalKey || '').trim();

    return {
      kind: 'song',
      songNumber: songCounter,
      text: resolved?.title || baseSong?.title || item.songId,
      keyLabel: songKey || undefined
    };
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [''];
}

/**
 * Renderiza el repertorio completo en un HTMLCanvasElement de alta resolución (2x Retina).
 */
export function renderSetlistCanvas(options: GenerateSetlistImageOptions): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    throw new Error('La generación de imágenes requiere un entorno de navegador.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto gráfico 2D.');
  }

  // Lienzo angosto (formato vertical tipo móvil) para que la letra se lea grande al compartirla
  const width = 560;
  const paddingX = 32;
  const paddingTop = 36;
  const paddingBottom = 40;
  const cardWidth = width - paddingX * 2;
  const dpr = 3;

  const fontStack =
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const rows = buildSetlistImageRows(options);

  // Medición previa de alturas con fuente de contenido
  ctx.font = `700 34px ${fontStack}`;
  const titleLines = wrapTextLines(ctx, options.setlist.name || 'Repertorio', cardWidth);
  const titleHeight = titleLines.length * 42;

  const rowLayouts = rows.map(row => {
    const isNote = row.kind === 'note';
    const badgeSpace = !isNote && row.keyLabel ? 128 : 0;
    const horizontalReserved = isNote ? 52 : 84;
    const textMaxWidth = cardWidth - horizontalReserved - badgeSpace;
    ctx.font = isNote ? `500 22px ${fontStack}` : `700 26px ${fontStack}`;
    const lines = wrapTextLines(ctx, row.text, Math.max(150, textMaxWidth));
    const lineHeight = isNote ? 30 : 34;
    const cardHeight = Math.max(isNote ? 64 : 76, 34 + lines.length * lineHeight);
    return { row, lines, lineHeight, cardHeight };
  });

  const rowsBlockHeight =
    rowLayouts.length > 0
      ? rowLayouts.reduce((sum, item) => sum + item.cardHeight + 14, 0) - 14
      : 84;

  const headerHeight = 54 + titleHeight + 40 + 28;
  const footerHeight = 56;
  const totalHeight = paddingTop + headerHeight + rowsBlockHeight + footerHeight + paddingBottom;

  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  ctx.scale(dpr, dpr);

  // Fondo principal (obsidiana neutro + atmósfera verde Spotify)
  const bgGradient = ctx.createLinearGradient(0, 0, 0, totalHeight);
  bgGradient.addColorStop(0, '#141917');
  bgGradient.addColorStop(0.28, '#0e1012');
  bgGradient.addColorStop(1, '#090a0c');
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, totalHeight);

  // Borde exterior especular sutil
  drawRoundedRect(ctx, 16, 16, width - 32, totalHeight - 32, 22);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();

  let cursorY = paddingTop;

  // Etiqueta superior
  drawRoundedRect(ctx, paddingX, cursorY, 236, 34, 17);
  ctx.fillStyle = 'rgba(29, 185, 84, 0.16)';
  ctx.fill();
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillStyle = '#1ed760';
  ctx.fillText('REPERTORIO DE CULTO', paddingX + 16, cursorY + 22);
  cursorY += 54;

  // Título del repertorio
  ctx.font = `700 34px ${fontStack}`;
  ctx.fillStyle = '#ffffff';
  for (const line of titleLines) {
    ctx.fillText(line, paddingX, cursorY + 6);
    cursorY += 42;
  }

  // Metadatos (Fecha y Sede)
  ctx.font = `500 19px ${fontStack}`;
  ctx.fillStyle = '#b3b3b3';
  const metaParts = [options.setlist.date, options.sedeLabel].filter(Boolean);
  ctx.fillText(metaParts.join('  •  '), paddingX, cursorY + 14);
  cursorY += 40;

  // Divisor hairline
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(paddingX, cursorY);
  ctx.lineTo(width - paddingX, cursorY);
  ctx.stroke();
  cursorY += 28;

  // Lista de elementos (canciones y notas)
  if (rowLayouts.length === 0) {
    drawRoundedRect(ctx, paddingX, cursorY, cardWidth, 72, 16);
    ctx.fillStyle = '#181818';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();
    ctx.font = `500 20px ${fontStack}`;
    ctx.fillStyle = '#7a7a7a';
    ctx.fillText('Repertorio sin elementos todavía.', paddingX + 20, cursorY + 44);
    cursorY += 84;
  } else {
    for (const layout of rowLayouts) {
      const { row, lines, lineHeight, cardHeight } = layout;
      const isNote = row.kind === 'note';

      drawRoundedRect(ctx, paddingX, cursorY, cardWidth, cardHeight, 16);
      ctx.fillStyle = isNote ? 'rgba(120, 53, 15, 0.22)' : '#181818';
      ctx.fill();
      ctx.strokeStyle = isNote ? 'rgba(245, 158, 11, 0.4)' : 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      let textX = paddingX + 28;
      // Texto centrado verticalmente dentro de la tarjeta
      let textY = cursorY + (cardHeight - lines.length * lineHeight) / 2 + lineHeight * 0.74;

      if (isNote) {
        // Barra lateral sutil en notas sin círculo numérico ni etiqueta "NOTA"
        drawRoundedRect(ctx, paddingX + 12, cursorY + 12, 4, cardHeight - 24, 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();

        ctx.font = `500 22px ${fontStack}`;
        ctx.fillStyle = '#fef3c7';
      } else {
        // Círculo numerado exclusivo para canciones
        const badgeCenterX = paddingX + 36;
        const badgeCenterY = cursorY + cardHeight / 2;
        ctx.beginPath();
        ctx.arc(badgeCenterX, badgeCenterY, 18, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(29, 185, 84, 0.18)';
        ctx.fill();

        ctx.font = `700 18px ${fontStack}`;
        ctx.fillStyle = '#1ed760';
        const orderText = String(row.songNumber ?? '');
        const orderWidth = ctx.measureText(orderText).width;
        ctx.fillText(orderText, badgeCenterX - orderWidth / 2, badgeCenterY + 6.5);

        textX = paddingX + 66;
        ctx.font = `700 26px ${fontStack}`;
        ctx.fillStyle = '#ffffff';
      }

      for (const line of lines) {
        ctx.fillText(line, textX, textY);
        textY += lineHeight;
      }

      if (!isNote && row.keyLabel) {
        const keyText = `Tono: ${row.keyLabel}`;
        ctx.font = `700 19px ${fontStack}`;
        const pillWidth = Math.max(88, ctx.measureText(keyText).width + 26);
        const pillHeight = 38;
        const pillX = paddingX + cardWidth - pillWidth - 16;
        const pillY = cursorY + Math.round((cardHeight - pillHeight) / 2);

        drawRoundedRect(ctx, pillX, pillY, pillWidth, pillHeight, 19);
        ctx.fillStyle = 'rgba(29, 185, 84, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(30, 215, 96, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#1ed760';
        ctx.fillText(keyText, pillX + 13, pillY + 26);
      }

      cursorY += cardHeight + 14;
    }
  }

  // Pie de página discreto
  ctx.font = `500 15px ${fontStack}`;
  ctx.fillStyle = '#7a7a7a';
  ctx.fillText('Generado desde Repertorios • Letras y Acordes', paddingX, totalHeight - 34);

  return canvas;
}

function createSetlistPngBlob(options: GenerateSetlistImageOptions): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      const canvas = renderSetlistCanvas(options);
      canvas.toBlob(blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('No se pudo codificar la imagen PNG.'));
        }
      }, 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

function buildImageFileName(setlist: Setlist): string {
  const slug =
    normalizeSearchText(setlist.name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'repertorio';
  const datePart = setlist.date ? `-${setlist.date}` : '';
  return `${slug}${datePart}.png`;
}

/**
 * Genera la imagen PNG del repertorio y la copia al portapapeles (con respaldo a Share API o descarga directa).
 */
export async function shareOrCopySetlistImage(
  options: GenerateSetlistImageOptions
): Promise<SetlistImageShareResult> {
  if (typeof document === 'undefined') {
    return 'error';
  }

  try {
    // Iniciar la promesa sincrónicamente para preservar la activación por gesto en iOS Safari
    const blobPromise = createSetlistPngBlob(options);

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blobPromise })
        ]);
        return 'copied';
      } catch {
        // Fallback a Web Share API o descarga si el navegador bloquea imagen en clipboard
      }
    }

    const blob = await blobPromise;
    const fileName = buildImageFileName(options.setlist);

    if (typeof navigator !== 'undefined' && typeof File !== 'undefined') {
      const imageFile = new File([blob], fileName, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [imageFile] });
      if (canShareFiles && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            files: [imageFile],
            title: options.setlist.name
          });
          return 'shared';
        } catch {
          // Si el usuario cancela o el navegador falla, ofrecer descarga directa
        }
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return 'downloaded';
  } catch (error) {
    console.error('Error al generar o compartir imagen del repertorio:', error);
    return 'error';
  }
}
