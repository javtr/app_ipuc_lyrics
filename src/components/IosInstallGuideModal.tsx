import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, Share, X } from 'lucide-react';
import { IosBrowserKind } from '../services/preferencesService';

interface IosInstallGuideModalProps {
  isOpen: boolean;
  browser: IosBrowserKind;
  onClose: () => void;
}

/**
 * Modal guía para instalar la PWA en iOS (Safari y Chrome), donde Apple no soporta beforeinstallprompt.
 */
export const IosInstallGuideModal: React.FC<IosInstallGuideModalProps> = ({
  isOpen,
  browser,
  onClose
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const shareStepText =
    browser === 'chrome'
      ? 'Toca el botón Compartir arriba a la derecha (junto a la barra de direcciones de Chrome).'
      : browser === 'safari'
        ? 'Toca el botón Compartir en la barra inferior de Safari.'
        : 'Toca el botón Compartir de tu navegador (o abre esta página en Safari).';

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-guide-title"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 safe-bottom"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-sm bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Logo IPUC Lyrics"
              className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <div>
              <h3 id="ios-install-guide-title" className="text-base font-bold text-white leading-snug">
                Instalar en iPhone / iPad
              </h3>
              <p className="text-[11px] text-[#b3b3b3]">
                {browser === 'chrome'
                  ? 'Pasos rápidos desde Chrome iOS'
                  : browser === 'safari'
                    ? 'Pasos rápidos desde Safari'
                    : 'Pasos rápidos en iOS'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de instalación"
            className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-3 text-xs sm:text-sm text-neutral-200">
          <li className="flex items-start gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
            <span className="w-6 h-6 rounded-full bg-[#1db954]/20 text-[#1ed760] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <div className="flex-1 leading-relaxed">
              <span>{shareStepText}</span>
              <span className="inline-flex items-center justify-center ml-1.5 px-1.5 py-0.5 rounded bg-white/[0.08] text-sky-400 align-middle">
                <Share className="w-3.5 h-3.5" />
              </span>
            </div>
          </li>

          <li className="flex items-start gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
            <span className="w-6 h-6 rounded-full bg-[#1db954]/20 text-[#1ed760] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div className="flex-1 leading-relaxed">
              <span>Desliza hacia abajo y selecciona </span>
              <strong className="text-white">“Agregar a inicio”</strong>
              <span className="inline-flex items-center justify-center ml-1.5 p-0.5 rounded border border-white/25 text-neutral-200 align-middle">
                <Plus className="w-3 h-3" />
              </span>
              <span>.</span>
            </div>
          </li>

          <li className="flex items-start gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
            <span className="w-6 h-6 rounded-full bg-[#1db954]/20 text-[#1ed760] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div className="flex-1 leading-relaxed">
              <span>Pulsa </span>
              <strong className="text-[#1ed760]">“Agregar”</strong>
              <span> arriba a la derecha. ¡Listo! Quedará instalada con su ícono en tu pantalla.</span>
            </div>
          </li>
        </ol>

        <div className="flex justify-end pt-2 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Entendido</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
