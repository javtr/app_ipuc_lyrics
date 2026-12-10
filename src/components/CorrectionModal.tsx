import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Flag, X, Send, CheckCircle2 } from 'lucide-react';
import { BaseSong, CorrectionSuggestion } from '../types';
import { submitCorrectionSuggestion } from '../services/cloudApiService';

interface CorrectionModalProps {
  song: BaseSong;
  isOpen: boolean;
  onClose: () => void;
}

export const CorrectionModal: React.FC<CorrectionModalProps> = ({
  song,
  isOpen,
  onClose
}) => {
  const [sectionLabel, setSectionLabel] = useState<string>(
    song.sections[0]?.label || 'General'
  );
  const [suggestedFix, setSuggestedFix] = useState<string>('');
  const [reportedBy, setReportedBy] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitOutcome, setSubmitOutcome] = useState<{ synced: boolean; issueNumber?: number } | null>(null);

  useEffect(() => {
    setSectionLabel(song.sections[0]?.label || 'General');
    setSuggestedFix('');
    setSubmitOutcome(null);
  }, [song.id, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestedFix.trim() || isSubmitting) return;

    setIsSubmitting(true);
    const suggestion: CorrectionSuggestion = {
      id: `sugg_${Date.now()}`,
      songId: song.id,
      songTitle: song.title,
      sectionLabel,
      suggestedFix: suggestedFix.trim(),
      reportedBy: reportedBy.trim() || 'Anónimo',
      createdAt: new Date().toISOString()
    };

    try {
      const result = await submitCorrectionSuggestion(suggestion);
      setSubmitOutcome({ synced: result.synced, issueNumber: result.issueNumber });
      setTimeout(() => {
        setSubmitOutcome(null);
        setSuggestedFix('');
        onClose();
      }, 2500);
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalMarkup = (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl w-full max-w-lg p-6 shadow-2xl relative animate-in zoom-in-95 duration-200"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Flag className="w-5 h-5 text-amber-400" />
          Reportar Corrección en Catálogo General
        </h3>
        <p className="text-xs text-[#b3b3b3] mt-1">
          Canción: <strong className="text-white">{song.title}</strong>
        </p>

        {submitOutcome ? (
          <div className="py-8 text-center space-y-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">
              {submitOutcome.synced
                ? `¡Reporte Enviado al Equipo Central${submitOutcome.issueNumber ? ` (#${submitOutcome.issueNumber})` : ''}!`
                : '¡Sugerencia Guardada en Cola Local!'}
            </h4>
            <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
              {submitOutcome.synced
                ? 'El administrador general recibió tu sugerencia para revisarla y aplicarla en el catálogo oficial.'
                : 'Tu corrección quedó guardada en este dispositivo y se enviará automáticamente al recuperar conexión.'}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Estrofa o Sección con Error
              </label>
              <select
                value={sectionLabel}
                onChange={e => setSectionLabel(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs sm:text-sm text-white focus:outline-none focus:border-emerald-500"
              >
                {song.sections.map(sec => (
                  <option key={sec.id} value={sec.label}>
                    {sec.label}
                  </option>
                ))}
                <option value="Letra General / Título / Tono">Otra parte / Título general</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descripción de la Corrección o Errata
              </label>
              <textarea
                required
                rows={4}
                value={suggestedFix}
                onChange={e => setSuggestedFix(e.target.value)}
                placeholder="Indica qué palabra, acorde o estrofa debe corregirse..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs sm:text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Tu Nombre o Sede (Opcional)
              </label>
              <input
                type="text"
                value={reportedBy}
                onChange={e => setReportedBy(e.target.value)}
                placeholder="Ej: David - Sede Palestina"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs sm:text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#b3b3b3] hover:bg-white/[0.08] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] disabled:opacity-50 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Enviando...' : 'Guardar Sugerencia'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalMarkup, document.body);
  }

  return modalMarkup;
};
