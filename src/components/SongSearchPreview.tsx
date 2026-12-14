import React from 'react';
import { SongSection } from '../types';
import { getSearchPreviewSnippet } from '../services/songEditorHelper';

interface SongSearchPreviewProps {
  sections: SongSection[];
  query: string;
  fallbackText: string;
  className?: string;
}

/**
 * Muestra la línea de vista previa de una canción y resalta sutilmente la frase
 * coincidente cuando la búsqueda activa aparece dentro de la letra.
 */
export const SongSearchPreview: React.FC<SongSearchPreviewProps> = ({
  sections,
  query,
  fallbackText,
  className
}) => {
  const snippet = getSearchPreviewSnippet(sections, query, fallbackText);

  return (
    <p className={className}>
      {snippet.before}
      {snippet.match && (
        <span className="text-neutral-100 font-medium bg-[#1db954]/15 rounded px-0.5">
          {snippet.match}
        </span>
      )}
      {snippet.after}
    </p>
  );
};
