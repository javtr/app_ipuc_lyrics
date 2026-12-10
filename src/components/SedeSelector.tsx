import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Church, Plus, Check, X, RefreshCw, Lock, Unlock } from 'lucide-react';
import { AdminSession, SedeProfile, SyncStatus } from '../types';
import { normalizeSedeSlug, saveCustomSede } from '../services/gitSyncService';

interface SedeSelectorProps {
  activeSedeId: string;
  onSelectSede: (sedeId: string) => void;
  isOnline: boolean;
  isOpenControlled?: boolean;
  onCloseControlled?: () => void;
  sedesList?: SedeProfile[];
  syncStatus?: SyncStatus;
  lastSyncAt?: string | null;
  onManualSync?: () => void;
  adminSession?: AdminSession | null;
  onRemoteCreateSede?: (profile: SedeProfile) => Promise<void>;
  hideTriggerButton?: boolean;
  onOpenAuthModal?: () => void;
  pendingSyncCount?: number;
}

export const SEDES_LIST: SedeProfile[] = [
  { id: 'general', name: 'Catálogo General (Nacional)', shortName: 'General', isDefault: true },
  { id: 'sede-palestina', name: 'Sede Palestina', shortName: 'Palestina' },
  { id: 'sede-central', name: 'Sede Central', shortName: 'Central' }
];

function formatLastSyncLabel(isoDate?: string | null): string {
  if (!isoDate) return 'Sin sincronización reciente';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Actualizado';
  return `Actualizado: ${parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export const SedeSelector: React.FC<SedeSelectorProps> = ({
  activeSedeId,
  onSelectSede,
  isOnline,
  isOpenControlled,
  onCloseControlled,
  sedesList,
  syncStatus = 'idle',
  lastSyncAt,
  onManualSync,
  adminSession,
  onRemoteCreateSede,
  hideTriggerButton = false,
  onOpenAuthModal,
  pendingSyncCount = 0
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [sedes, setSedes] = useState<SedeProfile[]>(sedesList && sedesList.length > 0 ? sedesList : SEDES_LIST);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newSedeName, setNewSedeName] = useState('');
  const [isCreatingRemote, setIsCreatingRemote] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!sedesList || sedesList.length === 0) return;
    setSedes(prev => {
      const merged = [...sedesList];
      for (const localSede of prev) {
        if (!merged.some(s => s.id === localSede.id)) {
          merged.push(localSede);
        }
      }
      return merged;
    });
  }, [sedesList]);

  const isOpen = isOpenControlled !== undefined ? isOpenControlled : internalIsOpen;
  const setIsOpen = (val: boolean) => {
    setInternalIsOpen(val);
    if (!val && onCloseControlled) {
      onCloseControlled();
    }
  };

  const currentSede = sedes.find(s => s.id === activeSedeId) || sedes[0];

  const isMasterAdmin = adminSession?.role === 'master';

  const handleCreateSede = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMasterAdmin) return;
    const cleanName = newSedeName.trim();
    if (!cleanName || isCreatingRemote) return;

    const slug = normalizeSedeSlug(cleanName);
    const id = slug.startsWith('sede-') ? slug : `sede-${slug}`;
    const displayName = /^sede\b/i.test(cleanName) ? cleanName : `Sede ${cleanName}`;
    const newProfile: SedeProfile = {
      id,
      name: displayName,
      shortName: cleanName
    };

    setCreateError(null);
    if (adminSession?.role === 'master' && isOnline && onRemoteCreateSede) {
      setIsCreatingRemote(true);
      try {
        await onRemoteCreateSede(newProfile);
      } catch (err) {
        setCreateError(err instanceof Error ? err.message : 'Error al registrar sede en la nube');
        setIsCreatingRemote(false);
        return;
      }
      setIsCreatingRemote(false);
    } else {
      saveCustomSede(newProfile);
    }

    setSedes(prev => (prev.some(s => s.id === id) ? prev : [...prev, newProfile]));
    onSelectSede(id);
    setNewSedeName('');
    setShowAddModal(false);
  };

  return (
    <>
      {/* Botón selector de sede compacto (oculto cuando se usa el disparador de barra inferior/lateral) */}
      {!hideTriggerButton && (
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full glass-surface hover:bg-white/[0.1] text-neutral-200 text-xs font-semibold transition-colors shrink-0"
        >
          <Church className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1ed760] shrink-0" />
          <span className="max-w-[90px] sm:max-w-[160px] truncate">
            {currentSede.shortName || currentSede.name.replace('Catálogo ', '')}
          </span>
        </button>
      )}

      {/* Modal / Bottom Sheet renderizado fuera del header con React Portal */}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div 
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl shadow-2xl overflow-hidden py-2 animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col"
          >
            {/* Cabecera del modal */}
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white uppercase tracking-wider">
                  Seleccionar Congregación
                </p>
                <p className="text-[11px] text-[#b3b3b3] mt-0.5">
                  Cambia entre el catálogo general y las versiones locales.
                </p>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Lista de sedes */}
            <div className="overflow-y-auto py-1 flex-1 divide-y divide-white/[0.04]">
              {sedes.map(sede => (
                <button
                  key={sede.id}
                  onClick={() => {
                    onSelectSede(sede.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-left text-xs sm:text-sm transition-colors ${
                    sede.id === activeSedeId
                      ? 'bg-[#1db954]/15 text-[#1ed760] font-bold'
                      : 'text-neutral-200 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-3 truncate">
                    <Church className={`w-4 h-4 shrink-0 ${sede.id === activeSedeId ? 'text-[#1ed760]' : 'text-[#7a7a7a]'}`} />
                    <div className="truncate">
                      <span className="block truncate">{sede.name}</span>
                      {sede.shortName && (
                        <span className="text-[10px] text-[#7a7a7a] block">Identificador: {sede.shortName}</span>
                      )}
                    </div>
                  </div>
                  {sede.id === activeSedeId && <Check className="w-4 h-4 text-[#1ed760] shrink-0" />}
                </button>
              ))}
            </div>

            {/* Estado de actualización y botón para añadir nueva sede */}
            <div className="p-3 border-t border-white/[0.07] bg-white/[0.02] space-y-2">
              {onManualSync && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] text-[#b3b3b3] truncate">
                    {syncStatus === 'syncing'
                      ? 'Actualizando cancionero...'
                      : syncStatus === 'error'
                        ? 'No se pudo actualizar (usando local)'
                        : !isOnline
                          ? 'Sin conexión (modo local)'
                          : formatLastSyncLabel(lastSyncAt)}
                  </span>
                  <button
                    type="button"
                    onClick={onManualSync}
                    disabled={!isOnline || syncStatus === 'syncing'}
                    className="flex items-center gap-1 px-3 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.09] text-[11px] font-semibold text-[#1ed760] disabled:opacity-40 transition-colors shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    <span>Actualizar</span>
                  </button>
                </div>
              )}

              {onOpenAuthModal && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenAuthModal();
                  }}
                  className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs font-semibold border transition-colors ${
                    adminSession
                      ? 'bg-[#1db954]/15 hover:bg-[#1db954]/25 text-[#1ed760] border-[#1db954]/35'
                      : 'glass-surface hover:bg-white/[0.1] text-neutral-200'
                  }`}
                >
                  {adminSession ? (
                    <Unlock className="w-4 h-4 text-[#1ed760] shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#b3b3b3] shrink-0" />
                  )}
                  <span className="truncate">
                    {adminSession?.role === 'master'
                      ? 'Sesión: Administrador General'
                      : adminSession?.role === 'sede'
                        ? `Sesión: Líder (${sedes.find(s => s.id === adminSession.sedeId)?.shortName || adminSession.sedeId})`
                        : 'Iniciar sesión (Líder / Admin)'}
                  </span>
                  {pendingSyncCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#0e1012] text-[10px] font-bold shrink-0">
                      {pendingSyncCount}
                    </span>
                  )}
                </button>
              )}

              {isMasterAdmin && (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    setShowAddModal(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full glass-surface hover:bg-white/[0.1] text-xs font-semibold text-white transition-colors"
                >
                  <Plus className="w-4 h-4 text-[#1ed760]" />
                  <span>Registrar nueva Sede</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal para Crear Nueva Sede renderizado con React Portal */}
      {showAddModal && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setShowAddModal(false)}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200"
        >
          <div 
            onClick={e => e.stopPropagation()}
            className="bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl w-full max-w-md p-6 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Church className="w-5 h-5 text-[#1ed760]" />
              Crear Nueva Sede
            </h3>
            <p className="text-xs text-[#b3b3b3] mt-1">
              {adminSession?.role === 'master' && isOnline
                ? 'Como Administrador General, la sede se registrará y habilitará en la nube.'
                : 'Se creará localmente en este dispositivo (inicia sesión como Administrador General para publicarla a toda la iglesia).'}
            </p>

            <form onSubmit={handleCreateSede} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Nombre de la Congregación o Municipio
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Chinchiná, Manizales Norte, Pereira"
                  value={newSedeName}
                  onChange={e => setNewSedeName(e.target.value)}
                  className="w-full px-3.5 py-2 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white focus:outline-none focus:border-[#1ed760]"
                />
              </div>

              {createError && (
                <p className="text-xs text-rose-400">{createError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setShowAddModal(false);
                  }}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#b3b3b3] hover:bg-white/[0.08] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingRemote}
                  className="px-4 py-2 rounded-full text-xs font-bold bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] disabled:opacity-50 transition-colors"
                >
                  {isCreatingRemote ? 'Registrando...' : 'Confirmar y Crear Sede'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
