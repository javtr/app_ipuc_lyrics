import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { DisplaySong, SongSection } from '../types';
import { getCleanLyrics } from '../services/chordParser';
import {
  exitAppFullscreen,
  getActiveFullscreenElement,
  resolveProjectionSwipeDirection
} from '../services/preferencesService';
import { SetlistNavControls, SetlistNavProps } from './SetlistNavControls';

interface ProjectionViewProps {
  song: DisplaySong;
  onClose: () => void;
  setlistNav?: SetlistNavProps;
}

export const ProjectionView: React.FC<ProjectionViewProps> = ({ song, onClose, setlistNav }) => {
  const [currentSectionIndex, setCurrentSectionIndex] = useState<number>(0);
  const [showControls, setShowControls] = useState<boolean>(true);
  const touchStartXRef = useRef<number>(0);
  const touchStartYRef = useRef<number>(0);
  const touchBlockedRef = useRef<boolean>(false);
  const hadNativeFullscreenRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleClose = useCallback(() => {
    hadNativeFullscreenRef.current = false;
    exitAppFullscreen();
    onCloseRef.current();
  }, []);

  const handleReturnToSetlist = useCallback(() => {
    if (!setlistNav) return;
    hadNativeFullscreenRef.current = false;
    exitAppFullscreen();
    setlistNav.onReturnToSetlist();
  }, [setlistNav]);

  const sections: SongSection[] = song.sections || [];
  const safeSectionIndex = sections.length === 0 ? 0 : Math.min(currentSectionIndex, sections.length - 1);
  const currentSection = sections[safeSectionIndex];
  const cleanLines = currentSection ? getCleanLyrics(currentSection.lines) : [];

  useEffect(() => {
    setCurrentSectionIndex(0);
  }, [song.id]);

  useEffect(() => {
    setCurrentSectionIndex(prev => (sections.length === 0 ? 0 : Math.min(prev, sections.length - 1)));
  }, [sections.length]);

  const handleNext = useCallback(() => {
    if (safeSectionIndex < sections.length - 1) {
      setCurrentSectionIndex(safeSectionIndex + 1);
    }
  }, [safeSectionIndex, sections.length]);

  const handlePrev = useCallback(() => {
    if (safeSectionIndex > 0) {
      setCurrentSectionIndex(safeSectionIndex - 1);
    }
  }, [safeSectionIndex]);

  const jumpToChorus = useCallback(() => {
    const chorusIndex = sections.findIndex(s => s.type === 'chorus');
    if (chorusIndex !== -1) {
      setCurrentSectionIndex(chorusIndex);
    }
  }, [sections]);

  const jumpToVerse1 = useCallback(() => {
    const verseIndex = sections.findIndex(s => s.type === 'verse');
    if (verseIndex !== -1) {
      setCurrentSectionIndex(verseIndex);
    }
  }, [sections]);

  // Sincronización con pantalla completa nativa del dispositivo (Android/Desktop)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (getActiveFullscreenElement()) {
      hadNativeFullscreenRef.current = true;
    }

    const handleFullscreenChange = () => {
      if (getActiveFullscreenElement()) {
        hadNativeFullscreenRef.current = true;
      } else if (hadNativeFullscreenRef.current) {
        hadNativeFullscreenRef.current = false;
        onCloseRef.current();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      exitAppFullscreen();
    };
  }, []);

  // Manejo de teclado para proyeccionista con teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) return;

      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case ' ':
        case 'Enter':
          if (targetTag && ['BUTTON', 'A'].includes(targetTag) && (e.key === ' ' || e.key === 'Enter')) {
            return;
          }
          e.preventDefault();
          handleNext();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          handlePrev();
          break;
        case 'c':
        case 'C':
          jumpToChorus();
          break;
        case 'v':
        case 'V':
          jumpToVerse1();
          break;
        case 'Escape':
          handleClose();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, jumpToChorus, jumpToVerse1, handleClose]);

  // Manejo de gestos táctiles verticales (Arriba/Abajo) para móviles Android e iOS
  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    touchBlockedRef.current = Boolean(target?.closest?.('[data-section-pills]'));
    touchStartXRef.current = e.changedTouches[0].screenX;
    touchStartYRef.current = e.changedTouches[0].screenY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchBlockedRef.current) {
      touchBlockedRef.current = false;
      return;
    }
    const endX = e.changedTouches[0].screenX;
    const endY = e.changedTouches[0].screenY;
    const deltaX = touchStartXRef.current - endX;
    const deltaY = touchStartYRef.current - endY;

    const direction = resolveProjectionSwipeDirection(deltaX, deltaY);
    if (direction === 'next') {
      handleNext();
    } else if (direction === 'prev') {
      handlePrev();
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseMove={() => setShowControls(true)}
      className="fixed inset-0 w-screen h-[100dvh] bg-black z-50 flex flex-col justify-between select-none overflow-hidden touch-none overscroll-none"
    >
      {/* Barra superior de controles flotantes */}
      <div
        className={`p-3 sm:p-4 safe-top bg-gradient-to-b from-black/90 to-transparent flex items-center justify-between gap-2 transition-opacity duration-300 z-20 ${
          showControls ? 'opacity-100' : 'opacity-0 hover:opacity-100'
        }`}
      >
        <span className="text-xs sm:text-sm font-bold text-white tracking-wide truncate min-w-0 flex-1">
          {song.title}
        </span>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {setlistNav && (
            <SetlistNavControls
              canPrev={setlistNav.canPrev}
              canNext={setlistNav.canNext}
              onPrev={setlistNav.onPrev}
              onNext={setlistNav.onNext}
              onReturnToSetlist={handleReturnToSetlist}
            />
          )}
          <button
            onClick={handleClose}
            title="Cerrar Proyector (Esc)"
            aria-label="Cerrar Pantalla Completa"
            className="p-1.5 sm:p-2 rounded-lg bg-rose-950/70 border border-rose-800 hover:bg-rose-900 text-rose-200 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      {/* Área Principal de Proyección con zonas táctiles superior e inferior */}
      <div className="relative flex-1 flex items-center justify-center p-4 sm:p-10 md:p-16 text-center">
        {/* Zona táctil superior para retroceder de estrofa */}
        <div
          onClick={handlePrev}
          className="absolute top-0 left-0 right-0 h-1/4 z-10 cursor-pointer"
          title="Tocar arriba para retroceder"
        />

        {/* Zona táctil inferior para avanzar de estrofa */}
        <div
          onClick={handleNext}
          className="absolute bottom-0 left-0 right-0 h-1/4 z-10 cursor-pointer"
          title="Tocar abajo para avanzar"
        />

        {sections.length === 0 ? (
          <div className="text-slate-400 text-base sm:text-xl font-medium">
            Esta canción aún no tiene estrofas disponibles para proyectar.
          </div>
        ) : (
          <div className="max-w-5xl space-y-3 sm:space-y-6 z-0 pointer-events-none">
            {cleanLines.map((line, idx) => (
              <p
                key={idx}
                className="text-2xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-white tracking-wide leading-tight sm:leading-tight drop-shadow-md"
              >
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Barra Inferior de Navegación y Secciones */}
      <div
        className={`p-3 sm:p-4 safe-bottom bg-gradient-to-t from-black/90 to-transparent flex items-center justify-between transition-opacity duration-300 z-20 ${
          showControls ? 'opacity-100' : 'opacity-0 hover:opacity-100'
        }`}
      >
        {/* Selector directo de secciones deslizable */}
        <div
          data-section-pills="true"
          className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto max-w-[70%] sm:max-w-xl py-1 no-scrollbar touch-pan-x"
        >
          {sections.map((sec, idx) => (
            <button
              key={sec.id}
              onClick={e => {
                e.currentTarget.blur();
                setCurrentSectionIndex(idx);
              }}
              className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
                idx === safeSectionIndex
                  ? 'bg-white text-black shadow-lg scale-105'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {sec.label}
            </button>
          ))}
        </div>

        {/* Flechas de navegación vertical (Arriba / Abajo) */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={e => {
              e.currentTarget.blur();
              handlePrev();
            }}
            disabled={sections.length <= 1 || safeSectionIndex === 0}
            className="p-2 sm:p-3 rounded-full bg-slate-900/80 border border-slate-700 text-white hover:bg-slate-800 disabled:opacity-20 transition-all"
            title="Estrofa anterior (Arriba)"
            aria-label="Estrofa anterior"
          >
            <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            onClick={e => {
              e.currentTarget.blur();
              handleNext();
            }}
            disabled={sections.length <= 1 || safeSectionIndex >= sections.length - 1}
            className="p-2 sm:p-3 rounded-full bg-white text-black hover:bg-slate-200 disabled:opacity-20 transition-all shadow-lg"
            title="Siguiente estrofa (Abajo)"
            aria-label="Siguiente estrofa"
          >
            <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
