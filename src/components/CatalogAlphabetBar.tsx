import React from 'react';
import { Star } from 'lucide-react';

interface CatalogAlphabetBarProps {
  showFavoritesOnly: boolean;
  onToggleFavorites: () => void;
  favoriteCount: number;
  indexLetters: string[];
  firstPageByLetter: Map<string, number>;
  pageLetters: Set<string>;
  onJumpToLetter: (letter: string) => void;
}

/**
 * Barra compacta de acceso rápido con botón de Favoritas (★ a la izquierda de la A) e índice A-Z.
 */
export const CatalogAlphabetBar: React.FC<CatalogAlphabetBarProps> = ({
  showFavoritesOnly,
  onToggleFavorites,
  favoriteCount,
  indexLetters,
  firstPageByLetter,
  pageLetters,
  onJumpToLetter
}) => {
  return (
    <div
      aria-label="Índice alfabético de canciones"
      className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        onClick={onToggleFavorites}
        aria-pressed={showFavoritesOnly}
        aria-label={showFavoritesOnly ? 'Ver todas las canciones' : 'Ver canciones favoritas'}
        title={
          showFavoritesOnly
            ? 'Mostrando favoritas (toca para ver todas)'
            : `Ver favoritas (${favoriteCount})`
        }
        className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center border transition-all duration-150 active:scale-[0.95] ${
          showFavoritesOnly
            ? 'bg-amber-400 text-[#0e1012] border-amber-300 shadow-sm'
            : favoriteCount > 0
              ? 'bg-white/[0.06] hover:bg-amber-950/60 text-amber-400 border-amber-400/40'
              : 'bg-white/[0.05] hover:bg-white/[0.12] text-[#b3b3b3] hover:text-amber-300 border-white/[0.08]'
        }`}
      >
        <Star
          className={`w-3.5 h-3.5 ${
            showFavoritesOnly
              ? 'fill-[#0e1012] text-[#0e1012]'
              : favoriteCount > 0
                ? 'fill-amber-400 text-amber-400'
                : ''
          }`}
        />
      </button>

      {indexLetters.map(letter => {
        const hasSongs = firstPageByLetter.has(letter);
        const isVisibleInCurrentPage = pageLetters.has(letter);
        return (
          <button
            key={letter}
            type="button"
            disabled={!hasSongs}
            onClick={() => onJumpToLetter(letter)}
            title={hasSongs ? `Ir a la letra ${letter}` : `Sin canciones por ${letter}`}
            className={`w-6 h-6 rounded-full text-[11px] font-bold shrink-0 flex items-center justify-center border transition-all duration-150 active:scale-[0.95] ${
              isVisibleInCurrentPage
                ? 'bg-[#1db954] text-[#0e1012] border-[#1ed760] shadow-sm font-extrabold'
                : hasSongs
                  ? 'bg-white/[0.05] hover:bg-[#1db954] text-neutral-200 hover:text-[#0e1012] border-white/[0.08]'
                  : 'text-neutral-600/45 border-transparent cursor-default'
            }`}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
};
