import React from 'react';
import { Flag } from 'lucide-react';

interface ReportChangesButtonProps {
  onClick?: () => void;
}

/**
 * Botón discreto ubicado al pie de cada canción para reportar erratas o cambios sugeridos.
 */
export const ReportChangesButton: React.FC<ReportChangesButtonProps> = ({ onClick }) => {
  if (!onClick) return null;

  return (
    <div className="mt-6 pt-4 border-t border-white/[0.06] flex justify-center">
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] hover:border-amber-400/40 text-xs font-medium text-[#b3b3b3] hover:text-amber-300 transition-colors"
      >
        <Flag className="w-3.5 h-3.5 text-amber-400" />
        <span>Reportar cambios</span>
      </button>
    </div>
  );
};
