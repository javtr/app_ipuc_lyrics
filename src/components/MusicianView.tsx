import React, { useState } from 'react';
import {
  Edit3,
  Sparkles,
  Info,
  Maximize2,
  ArrowLeft,
  Type,
  Star,
  Share2,
  Check,
  AlertCircle
} from 'lucide-react';
import { DisplaySong } from '../types';
import {
  getSemitoneDifference,
  transposeLine
} from '../services/chordParser';
import {
  AppFontSize,
  loadSavedFontSize,
  MUSICIAN_FONT_SIZE_KEY,
  saveFontSize,
  stepFontSize
} from '../services/preferencesService';
import { FallbackNoticeBanner } from './FallbackNoticeBanner';
import { ChordProLineView } from './ChordProLineView';
import { ReportChangesButton } from './ReportChangesButton';
import { SetlistNavControls, SetlistNavProps } from './SetlistNavControls';

interface MusicianViewProps {
  song: DisplaySong;
  expectedKey?: string;
  setlistNav?: SetlistNavProps;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onShareSong?: () => Promise<boolean> | boolean;
  onEnterProjection: () => void;
  onBackToCatalog?: () => void;
  onEditFullSong?: () => void;
  onReportCorrection?: () => void;
}

const FONT_CLASSES: Record<AppFontSize, { lyric: string; chord: string }> = {
  sm: { lyric: 'text-xs sm:text-sm', chord: 'text-[11px] sm:text-xs' },
  base: { lyric: 'text-sm sm:text-base', chord: 'text-xs sm:text-sm' },
  lg: { lyric: 'text-base sm:text-lg', chord: 'text-sm sm:text-base' },
  xl: { lyric: 'text-lg sm:text-xl', chord: 'text-base sm:text-lg' },
  '2xl': { lyric: 'text-xl sm:text-2xl', chord: 'text-lg sm:text-xl' },
  '3xl': { lyric: 'text-2xl sm:text-3xl', chord: 'text-xl sm:text-2xl' },
  '4xl': { lyric: 'text-3xl sm:text-4xl', chord: 'text-2xl sm:text-3xl' }
};

export const MusicianView = React.memo<MusicianViewProps>(({
  song,
  expectedKey,
  setlistNav,
  isFavorite = false,
  onToggleFavorite,
  onShareSong,
  onEnterProjection,
  onBackToCatalog,
  onEditFullSong,
  onReportCorrection
}) => {
  const [fontSize, setFontSize] = useState<AppFontSize>(() => loadSavedFontSize(MUSICIAN_FONT_SIZE_KEY));

  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const handleShareClick = async () => {
    if (!onShareSong) return;
    const ok = await onShareSong();
    setShareStatus(ok ? 'copied' : 'error');
    window.setTimeout(() => setShareStatus('idle'), 2500);
  };

  // Transposición automática de lectura cuando el repertorio fija un tono específico
  const transposeOffset = expectedKey ? getSemitoneDifference(song.key, expectedKey) : 0;

  const increaseFontSize = () => {
    const next = stepFontSize(fontSize, 1);
    setFontSize(next);
    saveFontSize(MUSICIAN_FONT_SIZE_KEY, next);
  };

  const decreaseFontSize = () => {
    const next = stepFontSize(fontSize, -1);
    setFontSize(next);
    saveFontSize(MUSICIAN_FONT_SIZE_KEY, next);
  };

  return (
    <div className="max-w-4xl mx-auto pb-8 pt-1 bg-gradient-to-b from-[#1db954]/[0.16] via-[#14b8a6]/[0.04] to-transparent rounded-3xl px-0.5 sm:px-1.5">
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

      {/* Barra de Herramientas del Músico en Una Sola Fila */}
      <div className="sticky top-2 z-30 glass-floating rounded-full p-2 sm:px-3.5 sm:py-2 mb-4 sm:mb-6 shadow-xl flex items-center justify-between gap-1.5 sm:gap-2 flex-nowrap">
        {/* Grupo Izquierdo: Tamaño de Letra + Navegación de Repertorio */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          {/* Ajuste de Tamaño de Letra */}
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
              <Type className="w-3 h-3 inline" />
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

        {/* Grupo Derecho: Favorito, Compartir, Proyección y Edición */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">

          {/* Botón de favoritos */}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              title={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
              className={`p-1.5 sm:p-2 rounded-full border transition-all duration-150 active:scale-[0.95] ${
                isFavorite
                  ? 'bg-amber-950/60 border-amber-400/50 text-amber-400'
                  : 'bg-white/[0.06] hover:bg-white/[0.14] text-neutral-200 border-white/[0.08] hover:text-amber-300'
              }`}
            >
              <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
          )}

          {/* Botón compartir enlace de la canción */}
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

          {/* Botón modo proyección */}
          <button
            onClick={onEnterProjection}
            title="Abrir modo pantalla completa para proyector"
            aria-label="Abrir modo proyección"
            className="flex items-center gap-1 p-1.5 sm:px-3 sm:py-1.5 bg-[#1db954] hover:bg-[#1ed760] rounded-full text-[11px] sm:text-xs font-bold text-[#0e1012] shadow-[0_0_14px_rgba(29,185,84,0.28)] transition-all duration-150 active:scale-[0.95]"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#0e1012]" strokeWidth={2.5} />
            <span className="hidden sm:inline">Proyección</span>
          </button>

          {/* Botón único de Edición (Solo Ícono, guarda en la sede activa) */}
          {onEditFullSong && (
            <button
              onClick={onEditFullSong}
              title="Editar canción para esta sede"
              aria-label="Editar canción"
              className="p-1.5 sm:p-2 bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] rounded-full text-neutral-200 transition-all duration-150 active:scale-[0.95]"
            >
              <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1ed760]" />
            </button>
          )}
        </div>
      </div>

      {/* Cabecera de la Canción */}
      <div className="mb-4 sm:mb-6 px-1">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight">
            {song.title}
          </h1>

          {song.isLocalOverride && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-[#1db954]/15 text-[#1ed760] border border-[#1db954]/30">
              <Sparkles className="w-3 h-3" />
              Versión Sede
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs text-[#b3b3b3]">
          {song.bpm && (
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.07]">
              BPM: <strong className="text-white">{song.bpm}</strong>
            </span>
          )}
          {song.timeSignature && (
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.07]">
              Compás: <strong className="text-white">{song.timeSignature}</strong>
            </span>
          )}
          {expectedKey && expectedKey !== song.key ? (
            <span className="px-2.5 py-0.5 rounded-full bg-[#1db954]/10 border border-[#1db954]/30">
              Tono en repertorio: <strong className="text-[#1ed760]">{expectedKey}</strong>{' '}
              <span className="text-[#7a7a7a]">({song.isLocalOverride ? 'Sede' : 'Guardado'}: {song.key})</span>
            </span>
          ) : song.isLocalOverride && song.originalSong && song.originalSong.originalKey !== song.key ? (
            <span className="px-2.5 py-0.5 rounded-full bg-[#1db954]/10 border border-[#1db954]/30">
              Tono en sede: <strong className="text-[#1ed760]">{song.key}</strong>{' '}
              <span className="text-[#7a7a7a]">(General: {song.originalSong.originalKey})</span>
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.07]">
              Tono guardado: <strong className="text-white">{song.key}</strong>
            </span>
          )}
        </div>

        {/* Notas locales de la sede si existen */}
        {song.notes && (
          <div className="mt-3 p-2.5 sm:p-3 rounded-2xl bg-[#1db954]/[0.08] border border-[#1db954]/25 text-[11px] sm:text-xs text-neutral-200 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-[#1ed760] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-[#1ed760] block mb-0.5">Notas de la Sede:</span>
              <p>{song.notes}</p>
            </div>
          </div>
        )}

        <FallbackNoticeBanner message={song.fallbackNotice} />
      </div>

      {/* Letra y Acordes formateados en secciones */}
      <div className="space-y-4 sm:space-y-6">
        {song.sections.map((section) => {
          const isChorus = section.type === 'chorus';
          const isBridge = section.type === 'bridge';
          return (
            <div
              key={section.id}
              className={`p-3.5 sm:p-5 rounded-2xl transition-all ${
                isChorus
                  ? 'bg-[#1e2421] border-l-4 border-[#1ed760] border-y border-r border-white/[0.14] shadow-lg shadow-black/40'
                  : isBridge
                    ? 'bg-[#1b2026] border-l-4 border-sky-400 border-y border-r border-white/[0.12] shadow-md shadow-black/30'
                    : 'bg-[#1a1d21]/95 border border-white/[0.12] shadow-md shadow-black/30'
              }`}
            >
              <div className="flex items-center justify-between mb-2.5 border-b border-white/[0.09] pb-1.5">
                <span
                  className={`text-[11px] sm:text-xs font-bold tracking-wider uppercase ${
                    isChorus ? 'text-[#1ed760]' : isBridge ? 'text-sky-300' : 'text-neutral-200'
                  }`}
                >
                  {section.label}
                </span>
                <span className="text-[9px] sm:text-[10px] text-[#7a7a7a] uppercase">{section.type}</span>
              </div>

              <div className="space-y-3 sm:space-y-4 font-mono leading-relaxed">
                {section.lines.map((rawLine, idx) => {
                  const transposedLine = transposeLine(rawLine, transposeOffset);
                  return (
                    <ChordProLineView
                      key={idx}
                      line={transposedLine}
                      chordClassName={FONT_CLASSES[fontSize].chord}
                      lyricClassName={FONT_CLASSES[fontSize].lyric}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <ReportChangesButton onClick={onReportCorrection} />
    </div>
  );
});
