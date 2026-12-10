import React, { useState } from 'react';
import {
  Maximize2,
  ArrowLeft,
  Type,
  Sparkles,
  Edit3,
  Star,
  Share2,
  Check,
  AlertCircle
} from 'lucide-react';
import { DisplaySong } from '../types';
import { getCleanLyrics } from '../services/chordParser';
import {
  AppFontSize,
  loadSavedFontSize,
  READER_FONT_SIZE_KEY,
  saveFontSize,
  stepFontSize
} from '../services/preferencesService';
import { FallbackNoticeBanner } from './FallbackNoticeBanner';
import { ReportChangesButton } from './ReportChangesButton';
import { SetlistNavControls, SetlistNavProps } from './SetlistNavControls';

interface ReaderViewProps {
  song: DisplaySong;
  setlistNav?: SetlistNavProps;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onShareSong?: () => Promise<boolean> | boolean;
  onEnterProjection: () => void;
  onBackToCatalog?: () => void;
  onEditSong?: () => void;
  onReportCorrection?: () => void;
}

const READER_FONT_CLASSES: Record<AppFontSize, string> = {
  sm: 'text-base sm:text-lg leading-relaxed',
  base: 'text-lg sm:text-xl leading-relaxed',
  lg: 'text-xl sm:text-2xl leading-relaxed font-medium',
  xl: 'text-2xl sm:text-3xl leading-relaxed font-medium',
  '2xl': 'text-3xl sm:text-4xl leading-tight font-semibold',
  '3xl': 'text-4xl sm:text-5xl leading-tight font-semibold',
  '4xl': 'text-5xl sm:text-6xl leading-tight font-bold'
};

export const ReaderView = React.memo<ReaderViewProps>(({
  song,
  setlistNav,
  isFavorite = false,
  onToggleFavorite,
  onShareSong,
  onEnterProjection,
  onBackToCatalog,
  onEditSong,
  onReportCorrection
}) => {
  const [fontSize, setFontSize] = useState<AppFontSize>(() => loadSavedFontSize(READER_FONT_SIZE_KEY));
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const handleShareClick = async () => {
    if (!onShareSong) return;
    const ok = await onShareSong();
    setShareStatus(ok ? 'copied' : 'error');
    window.setTimeout(() => setShareStatus('idle'), 2500);
  };

  const increaseFontSize = () => {
    const next = stepFontSize(fontSize, 1);
    setFontSize(next);
    saveFontSize(READER_FONT_SIZE_KEY, next);
  };

  const decreaseFontSize = () => {
    const next = stepFontSize(fontSize, -1);
    setFontSize(next);
    saveFontSize(READER_FONT_SIZE_KEY, next);
  };

  return (
    <div className="max-w-3xl mx-auto pb-8 pt-1 bg-gradient-to-b from-[#1db954]/[0.16] via-[#14b8a6]/[0.04] to-transparent rounded-3xl px-0.5 sm:px-1.5">
      {/* Botón de Retorno para Móviles */}
      {onBackToCatalog && (
        <div className="lg:hidden mb-3">
          <button
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-surface text-xs font-semibold text-[#1ed760] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al cancionero</span>
          </button>
        </div>
      )}

      {/* Barra de Herramientas del Lector (Flotante estilo Now Playing en Una Sola Fila) */}
      <div className="sticky top-2 z-30 glass-floating rounded-full p-2 sm:px-3.5 sm:py-2 mb-5 shadow-xl flex items-center justify-between gap-1.5 sm:gap-2 flex-nowrap">
        {/* Grupo Izquierdo: Tamaño de Letra + Navegación de Repertorio */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          {/* Controles de Tamaño de Letra */}
          <div className="flex items-center bg-white/[0.06] border border-white/[0.08] rounded-full overflow-hidden shrink-0">
            <button
              onClick={decreaseFontSize}
              title="Reducir tamaño de letra"
              disabled={fontSize === 'sm'}
              className="px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-neutral-200 hover:bg-white/[0.1] disabled:opacity-30 transition-colors"
            >
              A-
            </button>
            <span className="px-1 text-[10px] text-[#7a7a7a] hidden sm:inline">
              <Type className="w-3.5 h-3.5 inline" />
            </span>
            <button
              onClick={increaseFontSize}
              title="Aumentar tamaño de letra"
              disabled={fontSize === '4xl'}
              className="px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-neutral-200 hover:bg-white/[0.1] disabled:opacity-30 transition-colors"
            >
              A+
            </button>
          </div>

          {setlistNav && <SetlistNavControls {...setlistNav} />}
        </div>

        {/* Favorito, Compartir, Proyección y Edición */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              title={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
              className={`p-1.5 sm:p-2 rounded-full border transition-all duration-150 active:scale-[0.95] ${
                isFavorite
                  ? 'bg-amber-950/60 border-amber-400/50 text-amber-400'
                  : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/[0.08] text-neutral-200 hover:text-amber-300'
              }`}
            >
              <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
          )}

          {/* Compartir enlace de la canción */}
          {onShareSong && (
            <button
              type="button"
              onClick={handleShareClick}
              title="Copiar enlace para compartir"
              aria-label="Copiar enlace de la canción"
              className="p-1.5 sm:p-2 bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] rounded-full text-neutral-200 transition-all duration-150 active:scale-[0.95]"
            >
              {shareStatus === 'copied' ? (
                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1ed760]" />
              ) : shareStatus === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              ) : (
                <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-neutral-200" />
              )}
            </button>
          )}

          {/* Proyector (CTA protagonista verde Spotify) */}
          <button
            onClick={onEnterProjection}
            title="Pantalla Completa"
            className="p-1.5 sm:px-3 sm:py-1.5 bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] rounded-full text-xs font-bold shadow-[0_0_14px_rgba(29,185,84,0.28)] transition-all duration-150 active:scale-[0.95] flex items-center gap-1"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#0e1012]" strokeWidth={2.5} />
            <span className="hidden sm:inline">Proyección</span>
          </button>

          {/* Botón de Editar Letra (Solo Ícono) */}
          {onEditSong && (
            <button
              onClick={onEditSong}
              title="Editar letra de la canción"
              aria-label="Editar letra de la canción"
              className="p-1.5 sm:p-2 bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] text-neutral-200 rounded-full shadow-sm transition-all duration-150 active:scale-[0.95]"
            >
              <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1ed760]" />
            </button>
          )}
        </div>
      </div>

      {/* Cabecera de la Canción para la Congregación */}
      <div className="mb-6 px-1">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tight">
            {song.title}
          </h1>

          {song.isLocalOverride && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#1db954]/15 text-[#1ed760] border border-[#1db954]/30">
              <Sparkles className="w-3 h-3" />
              Versión Sede
            </span>
          )}
        </div>

        <FallbackNoticeBanner message={song.fallbackNotice} />
      </div>

      {/* Letra Limpia Organizada por Secciones */}
      <div className="space-y-6 sm:space-y-8">
        {song.sections.map((section) => {
          const cleanLines = getCleanLyrics(section.lines);
          const isChorus = section.type === 'chorus';
          const isBridge = section.type === 'bridge';

          return (
            <div
              key={section.id}
              className={`p-4 sm:p-6 rounded-2xl transition-all ${
                isChorus
                  ? 'bg-[#1e2421] border-l-4 border-[#1ed760] border-y border-r border-white/[0.14] shadow-lg shadow-black/40'
                  : isBridge
                  ? 'bg-[#1b2026] border-l-4 border-sky-400 border-y border-r border-white/[0.12] shadow-md shadow-black/30'
                  : 'bg-[#1a1d21]/95 border border-white/[0.12] shadow-md shadow-black/30'
              }`}
            >
              {/* Etiqueta de la Sección */}
              <div className="flex items-center justify-between mb-3 border-b border-white/[0.09] pb-1.5">
                <span className={`text-xs font-bold uppercase tracking-wider ${
                  isChorus ? 'text-[#1ed760]' : isBridge ? 'text-sky-300' : 'text-[#b3b3b3]'
                }`}>
                  {section.label}
                </span>
                {isChorus && (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#1db954]/15 text-[#1ed760] border border-[#1db954]/30">
                    CORO
                  </span>
                )}
              </div>

              {/* Líneas de Letra Limpia */}
              <div className={`space-y-2 text-neutral-100 ${READER_FONT_CLASSES[fontSize]}`}>
                {cleanLines.map((line, idx) => (
                  <p key={idx} className="whitespace-pre-wrap">
                    {line || <br />}
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <ReportChangesButton onClick={onReportCorrection} />
    </div>
  );
});
