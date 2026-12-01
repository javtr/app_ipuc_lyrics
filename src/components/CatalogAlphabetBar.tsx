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
        className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border transition-colors ${
          showFavoritesOnly
            ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
            : favoriteCount > 0
              ? 'bg-slate-900 hover:bg-amber-950/60 text-amber-400 border-amber-700/50'
              : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-300 border-slate-800'
        }`}
      >
        <Star
          className={`w-3.5 h-3.5 ${
            showFavoritesOnly
              ? 'fill-slate-950 text-slate-950'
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
            className={`w-6 h-6 rounded-lg text-[11px] font-bold shrink-0 flex items-center justify-center transition-colors ${
              isVisibleInCurrentPage
                ? 'bg-emerald-600 text-white border border-emerald-500 shadow-sm'
                : hasSongs
                  ? 'bg-slate-900 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-slate-800'
                  : 'text-slate-600/40 cursor-default'
            }`}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
};
