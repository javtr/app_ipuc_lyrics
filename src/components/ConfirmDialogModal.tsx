import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, LogOut, RotateCcw, Star, Trash2, X } from 'lucide-react';

interface ConfirmDialogModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'favorite' | 'exit';
  isProcessing?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

/**
 * Diálogo de confirmación React Portal compatible con iOS Safari, PWA standalone y navegadores integrados
 * (reemplaza window.confirm/alert nativos que iOS puede suprimir).
 */
export const ConfirmDialogModal: React.FC<ConfirmDialogModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  isProcessing = false,
  onCancel,
  onConfirm
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isProcessing, onCancel]);

  if (!isOpen) return null;

  const isDanger = variant === 'danger';
  const isFavorite = variant === 'favorite';
  const isExit = variant === 'exit';

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => {
        if (!isProcessing) onCancel();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 safe-bottom"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-sm bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-2xl border ${
                isDanger
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-400'
                  : isExit
                    ? 'bg-[#1db954]/15 border-[#1db954]/35 text-[#1ed760]'
                    : 'bg-amber-950/60 border-amber-400/40 text-amber-400'
              }`}
            >
              {isDanger ? (
                <Trash2 className="w-5 h-5" />
              ) : isFavorite ? (
                <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
              ) : isExit ? (
                <LogOut className="w-5 h-5" />
              ) : (
                <RotateCcw className="w-5 h-5" />
              )}
            </div>
            <h3 id="confirm-dialog-title" className="text-base font-bold text-white leading-snug">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancel}
            aria-label="Cerrar confirmación"
            className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed flex items-start gap-2">
          {!isFavorite && !isExit && (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isDanger ? 'text-rose-400' : 'text-amber-400'
              }`}
            />
          )}
          <span>{message}</span>
        </p>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancel}
            className="px-4 py-2 rounded-full text-xs font-semibold text-neutral-200 bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-40 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-full text-xs font-bold disabled:opacity-50 transition-colors ${
              isDanger
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : isFavorite
                  ? 'bg-amber-400 hover:bg-amber-300 text-[#0e1012]'
                  : isExit
                    ? 'bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012]'
                    : 'bg-amber-600 hover:bg-amber-500 text-white'
            }`}
          >
            {isProcessing ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
