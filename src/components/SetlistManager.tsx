import React, { useState, useEffect, useMemo, useDeferredValue, useRef } from 'react';
import {
  ListMusic,
  Plus,
  Trash2,
  Share2,
  Copy,
  Check,
  ArrowUp,
  ArrowDown,
  Calendar,
  HardDrive,
  Edit3,
  AlertCircle,
  Search,
  X,
  Image as ImageIcon,
  StickyNote,
  Star,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { BaseSong, SedeProfile, SedeSongOverride, Setlist, SetlistItem } from '../types';
import {
  copyTextToClipboard,
  generateShareableUrl,
  generateWhatsAppLink
} from '../services/urlSharing';
import { resolveSongForDisplay } from '../services/songResolver';
import {
  buildIndexedCatalog,
  CATALOG_PAGE_SIZE,
  computeCatalogAlphabetMeta,
  filterIndexedCatalog,
  IndexedCatalogItem,
  isSetlistNoteItem,
  NOTE_SETLIST_SONG_ID,
  paginateCatalogItems
} from '../services/songEditorHelper';
import { shareOrCopySetlistImage } from '../services/setlistImageService';
import { db } from '../db';
import { ConfirmDialogModal } from './ConfirmDialogModal';
import { CatalogAlphabetBar } from './CatalogAlphabetBar';
import { SongSearchPreview } from './SongSearchPreview';

export interface SetlistSelectionContext {
  setlistId: string;
  itemIndex: number;
}

interface SetlistManagerProps {
  songs: BaseSong[];
  overrides?: SedeSongOverride[];
  activeSedeId: string;
  sedesList?: SedeProfile[];
  savedSetlists: Setlist[];
  isSetlistsLoaded?: boolean;
  isMusicianMode?: boolean;
  favoriteIds?: Set<string>;
  precomputedCatalog?: IndexedCatalogItem[];
  selectedSetlistId?: string | null;
  onSelectSetlistId?: (setlistId: string | null) => void;
  onSelectSong: (
    songId: string,
    sourceSedeId?: string,
    itemKey?: string,
    setlistContext?: SetlistSelectionContext
  ) => void;
  onSetlistsUpdated: () => void;
  onOpenBackup?: () => void;
}

export const SetlistManager = React.memo<SetlistManagerProps>(({
  songs,
  overrides = [],
  activeSedeId,
  sedesList = [],
  savedSetlists,
  isSetlistsLoaded = true,
  isMusicianMode = false,
  favoriteIds = new Set<string>(),
  precomputedCatalog,
  selectedSetlistId,
  onSelectSetlistId,
  onSelectSong,
  onSetlistsUpdated,
  onOpenBackup
}) => {
  const [internalSetlistId, setInternalSetlistId] = useState<string | null>(
    savedSetlists[0]?.id || null
  );
  const isControlledSetlist = selectedSetlistId !== undefined;
  const activeSetlistId = isControlledSetlist ? selectedSetlistId : internalSetlistId;
  const setActiveSetlistId = (nextId: string | null) => {
    onSelectSetlistId?.(nextId);
    if (!isControlledSetlist) {
      setInternalSetlistId(nextId);
    }
  };

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newSetName, setNewSetName] = useState('');
  const [isRenamingSetlist, setIsRenamingSetlist] = useState(false);
  const [renameSetName, setRenameSetName] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [imageShareStatus, setImageShareStatus] = useState<
    'idle' | 'generating' | 'copied' | 'shared' | 'downloaded' | 'error'
  >('idle');
  const [songSearchQuery, setSongSearchQuery] = useState('');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [catalogPage, setCatalogPage] = useState(1);
  const [pendingJumpLetter, setPendingJumpLetter] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeletingSetlist, setIsDeletingSetlist] = useState(false);

  const pickerListRef = useRef<HTMLDivElement | null>(null);
  const letterSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const getSedeDisplayName = (sedeId: string) => {
    if (!sedeId || sedeId === 'general') return 'Catálogo General';
    return sedesList.find(s => s.id === sedeId)?.name || sedeId;
  };

  const getResolvedSongKey = (song: BaseSong, targetSedeId: string) => {
    return resolveSongForDisplay(song, targetSedeId, overrides).key;
  };

  // Sincronizar selección cuando IndexedDB resuelve asíncronamente o se elimina una lista
  useEffect(() => {
    if (!isSetlistsLoaded) return;

    if (savedSetlists.length === 0) {
      if (activeSetlistId !== null) setActiveSetlistId(null);
      return;
    }

    if (!activeSetlistId || !savedSetlists.some(s => s.id === activeSetlistId)) {
      setActiveSetlistId(savedSetlists[0].id);
    }
  }, [savedSetlists, activeSetlistId, isSetlistsLoaded]);

  const currentSetlist = savedSetlists.find(s => s.id === activeSetlistId);
  const effectiveListSedeId = activeSedeId;
  const effectiveListSedeLabel = getSedeDisplayName(effectiveListSedeId);
  const deferredSongSearchQuery = useDeferredValue(songSearchQuery);

  const songsById = useMemo(
    () => new Map(songs.map(song => [song.id, song])),
    [songs]
  );

  const sedeOverridesBySongId = useMemo(() => {
    const map = new Map<string, SedeSongOverride>();
    if (effectiveListSedeId && effectiveListSedeId !== 'general') {
      for (const ov of overrides) {
        if (ov.sedeId === effectiveListSedeId) {
          map.set(ov.baseSongId, ov);
        }
      }
    }
    return map;
  }, [overrides, effectiveListSedeId]);

  const indexedCatalog = useMemo(
    () =>
      precomputedCatalog ??
      buildIndexedCatalog(songs, effectiveListSedeId, overrides, effectiveListSedeLabel),
    [precomputedCatalog, songs, effectiveListSedeId, overrides, effectiveListSedeLabel]
  );

  const baseCatalogPool = useMemo(
    () =>
      showFavoritesOnly
        ? indexedCatalog.filter(item => favoriteIds.has(item.song.id))
        : indexedCatalog,
    [indexedCatalog, showFavoritesOnly, favoriteIds]
  );

  const filteredCatalog = useMemo(
    () => filterIndexedCatalog(baseCatalogPool, deferredSongSearchQuery),
    [baseCatalogPool, deferredSongSearchQuery]
  );

  useEffect(() => {
    setCatalogPage(1);
    setPendingJumpLetter(null);
  }, [deferredSongSearchQuery, effectiveListSedeId, showFavoritesOnly]);

  const {
    pageItems,
    currentPage: safePage,
    totalPages,
    startIndex,
    endIndex
  } = useMemo(
    () => paginateCatalogItems(filteredCatalog, catalogPage, CATALOG_PAGE_SIZE),
    [filteredCatalog, catalogPage]
  );

  const {
    firstPageByLetter,
    groupedPageCatalog,
    pageLetters,
    indexLetters
  } = useMemo(
    () =>
      computeCatalogAlphabetMeta(
        filteredCatalog,
        pageItems,
        item => item.letter,
        item => item.resolvedItem.title,
        CATALOG_PAGE_SIZE
      ),
    [filteredCatalog, pageItems]
  );

  const handleJumpToLetter = (letter: string) => {
    const targetPage = firstPageByLetter.get(letter);
    if (!targetPage) return;
    setCatalogPage(targetPage);
    setPendingJumpLetter(letter);
  };

  useEffect(() => {
    if (!pendingJumpLetter) return;
    const target = letterSectionRefs.current[pendingJumpLetter];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setPendingJumpLetter(null);
    }
  }, [pendingJumpLetter, safePage, groupedPageCatalog]);

  const goToPickerPage = (nextPage: number) => {
    setPendingJumpLetter(null);
    setCatalogPage(nextPage);
    if (pickerListRef.current) {
      pickerListRef.current.scrollTop = 0;
    }
  };

  useEffect(() => {
    setIsRenamingSetlist(false);
    setCopyStatus('idle');
    setImageShareStatus('idle');
    setSongSearchQuery('');
    setNewNoteText('');
    setEditingNoteIndex(null);
    setEditingNoteText('');
    setCatalogPage(1);
  }, [activeSetlistId]);

  const handleCreateSetlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetName.trim()) return;

    const newSet: Setlist = {
      id: `setlist_${Date.now()}`,
      name: newSetName.trim(),
      date: new Date().toISOString().split('T')[0],
      sedeId: activeSedeId,
      items: [],
      createdAt: new Date().toISOString()
    };

    await db.setlists.add(newSet);
    setActiveSetlistId(newSet.id);
    setIsCreatingNew(false);
    setNewSetName('');
    onSetlistsUpdated();
  };

  const handleRenameSetlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSetlist || !renameSetName.trim()) return;

    await db.setlists.update(currentSetlist.id, { name: renameSetName.trim() });
    setIsRenamingSetlist(false);
    onSetlistsUpdated();
  };

  const handleDeleteSetlist = () => {
    if (!currentSetlist) return;
    setConfirmDeleteOpen(true);
  };

  const confirmDeleteSetlist = async () => {
    if (!currentSetlist || isDeletingSetlist) return;
    setIsDeletingSetlist(true);
    try {
      await db.setlists.delete(currentSetlist.id);
      setActiveSetlistId(null);
      setConfirmDeleteOpen(false);
      onSetlistsUpdated();
    } finally {
      setIsDeletingSetlist(false);
    }
  };

  const handleAddSongToSetlist = async (songId: string) => {
    if (!currentSetlist || !songId) return;
    const song = songsById.get(songId);
    if (!song) return;

    const newItem: SetlistItem = {
      type: 'song',
      songId: song.id,
      key: getResolvedSongKey(song, effectiveListSedeId),
      order: currentSetlist.items.length + 1
    };

    const updatedItems = [...currentSetlist.items, newItem];
    await db.setlists.update(currentSetlist.id, { items: updatedItems });
    setSongSearchQuery('');
    onSetlistsUpdated();
  };

  const handleAddNoteToSetlist = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNoteText.trim();
    if (!currentSetlist || !trimmed) return;

    const newNote: SetlistItem = {
      type: 'note',
      songId: NOTE_SETLIST_SONG_ID,
      key: '',
      order: currentSetlist.items.length + 1,
      notes: trimmed
    };

    const updatedItems = [...currentSetlist.items, newNote];
    await db.setlists.update(currentSetlist.id, { items: updatedItems });
    setNewNoteText('');
    onSetlistsUpdated();
  };

  const handleStartEditNote = (index: number, currentText: string) => {
    setEditingNoteIndex(index);
    setEditingNoteText(currentText);
  };

  const handleCancelEditNote = () => {
    setEditingNoteIndex(null);
    setEditingNoteText('');
  };

  const handleSaveEditedNote = async (e: React.FormEvent, index: number) => {
    e.preventDefault();
    const trimmed = editingNoteText.trim();
    if (!currentSetlist || !trimmed || !currentSetlist.items[index]) return;

    const updatedItems = currentSetlist.items.map((item, idx) =>
      idx === index ? { ...item, notes: trimmed } : item
    );

    await db.setlists.update(currentSetlist.id, { items: updatedItems });
    setEditingNoteIndex(null);
    setEditingNoteText('');
    onSetlistsUpdated();
  };

  const handleRemoveItem = async (index: number) => {
    if (!currentSetlist) return;
    const updatedItems = currentSetlist.items
      .filter((_, idx) => idx !== index)
      .map((item, idx) => ({ ...item, order: idx + 1 }));

    await db.setlists.update(currentSetlist.id, { items: updatedItems });
    setEditingNoteIndex(null);
    setEditingNoteText('');
    onSetlistsUpdated();
  };

  const handleMoveItem = async (index: number, direction: 'up' | 'down') => {
    if (!currentSetlist) return;
    const items = [...currentSetlist.items];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    if (targetIndex < 0 || targetIndex >= items.length) return;

    const temp = items[index];
    items[index] = items[targetIndex];
    items[targetIndex] = temp;

    const reordered = items.map((item, idx) => ({ ...item, order: idx + 1 }));
    await db.setlists.update(currentSetlist.id, { items: reordered });
    setEditingNoteIndex(null);
    setEditingNoteText('');
    onSetlistsUpdated();
  };

  const handleShare = async () => {
    if (!currentSetlist) return;
    const shareUrl = generateShareableUrl(currentSetlist);
    const ok = await copyTextToClipboard(shareUrl);
    setCopyStatus(ok ? 'copied' : 'error');
    setTimeout(() => setCopyStatus('idle'), 3500);
  };

  const handleShareImage = async () => {
    if (!currentSetlist || imageShareStatus === 'generating') return;
    setImageShareStatus('generating');
    const result = await shareOrCopySetlistImage({
      setlist: currentSetlist,
      songs,
      overrides,
      targetSedeId: effectiveListSedeId,
      sedeLabel: effectiveListSedeLabel,
      isMusicianMode
    });
    setImageShareStatus(result);
    window.setTimeout(() => setImageShareStatus('idle'), 3500);
  };

  const shareUrl = useMemo(
    () => (currentSetlist ? generateShareableUrl(currentSetlist) : ''),
    [currentSetlist]
  );
  const whatsAppUrl = useMemo(
    () => (currentSetlist ? generateWhatsAppLink(currentSetlist, shareUrl) : ''),
    [currentSetlist, shareUrl]
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-28">
      {/* Selector de Repertorios Guardados */}
      <div className="glass-surface rounded-2xl p-4 sm:p-5 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <ListMusic className="w-5 h-5 text-[#1ed760]" />
            <h2 className="text-lg font-extrabold text-white tracking-tight">Repertorios de Culto</h2>
          </div>

          <div className="flex items-center gap-2">
            {onOpenBackup && (
              <button
                onClick={onOpenBackup}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] rounded-full text-xs font-semibold text-neutral-200 transition-all duration-150 active:scale-[0.97]"
                title="Respaldar o restaurar listas de culto en este dispositivo"
              >
                <HardDrive className="w-3.5 h-3.5 text-[#1ed760]" />
                <span className="hidden sm:inline">Copia de Seguridad</span>
                <span className="sm:hidden">Respaldar</span>
              </button>
            )}

            <button
              onClick={() => setIsCreatingNew(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1db954] hover:bg-[#1ed760] rounded-full text-xs font-bold text-[#0e1012] shadow-[0_0_14px_rgba(29,185,84,0.25)] transition-all duration-150 active:scale-[0.97]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              <span>Nuevo Repertorio</span>
            </button>
          </div>
        </div>

        {/* Pestañas de repertorios */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {savedSetlists.map(set => (
            <button
              key={set.id}
              onClick={() => setActiveSetlistId(set.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-150 active:scale-[0.97] flex items-center gap-2 border ${
                set.id === activeSetlistId
                  ? 'bg-white text-[#0e1012] font-bold border-white shadow-sm'
                  : 'bg-white/[0.05] text-[#b3b3b3] border-white/[0.08] hover:bg-white/[0.1] hover:text-white font-semibold'
              }`}
            >
              <span>{set.name}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  set.id === activeSetlistId
                    ? 'bg-[#0e1012]/15 text-[#0e1012] font-bold'
                    : 'bg-white/[0.08] text-[#b3b3b3]'
                }`}
              >
                {set.items.length}
              </span>
            </button>
          ))}

          {savedSetlists.length === 0 && (
            <p className="text-xs text-[#7a7a7a] py-2">
              No hay repertorios guardados aún. Presiona "Nuevo Repertorio" para crear uno.
            </p>
          )}
        </div>
      </div>

      {/* Detalle del Repertorio Activo (Hero Card Dark Glass) */}
      {currentSetlist && (
        <div className="hero-glass-card rounded-3xl p-4 sm:p-6 shadow-2xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#1db954]/15 border border-[#1db954]/30 flex items-center justify-center shrink-0">
                <ListMusic className="w-5 h-5 text-[#1ed760]" />
              </div>
              <div className="space-y-1 min-w-0">
                {isRenamingSetlist ? (
                  <form onSubmit={handleRenameSetlist} className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={renameSetName}
                      onChange={e => setRenameSetName(e.target.value)}
                      className="px-3 py-1 bg-white/[0.07] border border-[#1ed760] rounded-full text-sm font-bold text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] rounded-full text-xs font-bold"
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRenamingSetlist(false)}
                      className="px-2 py-1 text-xs text-[#b3b3b3] hover:text-white"
                    >
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-xl font-extrabold text-white tracking-tight truncate">{currentSetlist.name}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameSetName(currentSetlist.name);
                        setIsRenamingSetlist(true);
                      }}
                      title="Renombrar repertorio"
                      className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSetlist}
                      title="Eliminar repertorio"
                      className="p-1.5 rounded-full text-[#b3b3b3] hover:text-rose-400 hover:bg-rose-950/50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <p className="text-xs text-[#b3b3b3] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#1ed760]" />
                  <span>Fecha: {currentSetlist.date} • {getSedeDisplayName(currentSetlist.sedeId)}</span>
                </p>
              </div>
            </div>

            {/* Botones de Compartición en Píldora */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShare}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.09] rounded-full text-xs font-semibold text-neutral-100 transition-all duration-150 active:scale-[0.97]"
                title="Copiar enlace comprimido al portapapeles"
              >
                {copyStatus === 'copied' ? (
                  <Check className="w-4 h-4 text-[#1ed760]" />
                ) : copyStatus === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-amber-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>
                  {copyStatus === 'copied'
                    ? '¡Enlace Copiado!'
                    : copyStatus === 'error'
                      ? 'Usa WhatsApp para compartir'
                      : 'Copiar Enlace'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleShareImage}
                disabled={imageShareStatus === 'generating'}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.09] rounded-full text-xs font-semibold text-neutral-100 disabled:opacity-60 transition-all duration-150 active:scale-[0.97]"
                title="Generar imagen del repertorio y copiarla para compartir"
              >
                {imageShareStatus === 'copied' ||
                imageShareStatus === 'shared' ||
                imageShareStatus === 'downloaded' ? (
                  <Check className="w-4 h-4 text-[#1ed760]" />
                ) : imageShareStatus === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-amber-400" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-[#1ed760]" />
                )}
                <span>
                  {imageShareStatus === 'generating'
                    ? 'Generando...'
                    : imageShareStatus === 'copied'
                      ? '¡Imagen Copiada!'
                      : imageShareStatus === 'shared'
                        ? '¡Imagen Compartida!'
                        : imageShareStatus === 'downloaded'
                          ? 'Imagen Descargada'
                          : imageShareStatus === 'error'
                            ? 'Error al generar'
                            : 'Compartir Imagen'}
                </span>
              </button>

              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-4 py-2 bg-[#1db954] hover:bg-[#1ed760] rounded-full text-xs font-bold text-[#0e1012] shadow-[0_0_16px_rgba(29,185,84,0.28)] transition-all duration-150 active:scale-[0.97]"
              >
                <Share2 className="w-4 h-4" strokeWidth={2.4} />
                <span>Compartir por WhatsApp</span>
              </a>
            </div>
          </div>

          {/* Lista de Canciones y Notas del Culto */}
          <div className="space-y-2">
            {(() => {
              const songsCount = currentSetlist.items.filter(item => !isSetlistNoteItem(item)).length;
              const notesCount = currentSetlist.items.length - songsCount;
              return (
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Orden del Servicio ({songsCount}{' '}
                  {songsCount === 1 ? 'canción' : 'canciones'}
                  {notesCount > 0 ? `, ${notesCount} ${notesCount === 1 ? 'nota' : 'notas'}` : ''})
                </h4>
              );
            })()}

            {currentSetlist.items.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#7a7a7a] border border-dashed border-white/[0.1] rounded-2xl">
                Añade canciones o notas a este culto usando los controles inferiores.
              </div>
            ) : (
              (() => {
                let songCounter = 0;
                return currentSetlist.items.map((item, idx) => {
                  const isNote = isSetlistNoteItem(item);
                  const songNumber = isNote ? null : ++songCounter;
                  const song = !isNote ? songsById.get(item.songId) : undefined;
                  const songOverride = !isNote ? sedeOverridesBySongId.get(item.songId) : undefined;
                  const resolved = song
                    ? resolveSongForDisplay(
                        song,
                        effectiveListSedeId,
                        songOverride ? [songOverride] : [],
                        { sedeLabel: effectiveListSedeLabel }
                      )
                    : null;
                  const liveKey = resolved?.key || item.key;
                  const isEditingThisNote = isNote && editingNoteIndex === idx;

                  return (
                    <div
                      key={`${isNote ? 'note' : 'song'}_${item.songId}_${idx}`}
                      className={`flex flex-col gap-2 p-3 rounded-2xl border transition-colors ${
                        isNote
                          ? 'bg-amber-950/25 border-amber-400/30 hover:border-amber-400/50'
                          : 'bg-[#16181c] border-white/[0.11] hover:border-white/[0.2] shadow-sm shadow-black/25'
                      }`}
                    >
                      {/* Fila superior: canciones con número + título; notas sin número ni etiqueta "Nota" */}
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isNote ? (
                          <StickyNote
                            className="w-4 h-4 text-amber-400 shrink-0 mt-1"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="w-6 h-6 mt-0.5 flex items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-slate-400 shrink-0">
                            {songNumber}
                          </span>
                        )}

                        {isNote ? (
                          isEditingThisNote ? (
                            <form
                              onSubmit={e => handleSaveEditedNote(e, idx)}
                              className="flex-1 min-w-0 flex flex-col sm:flex-row gap-2"
                            >
                              <input
                                type="text"
                                required
                                autoFocus
                                value={editingNoteText}
                                onChange={e => setEditingNoteText(e.target.value)}
                                aria-label="Texto de la nota"
                                className="flex-1 min-w-0 px-3 py-1.5 bg-white/[0.07] border border-amber-400/70 rounded-full text-xs sm:text-sm text-white focus:outline-none"
                              />
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="submit"
                                  disabled={!editingNoteText.trim()}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-xs font-bold text-[#0e1012] transition-colors"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Guardar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelEditNote}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-neutral-200 transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancelar</span>
                                </button>
                              </div>
                            </form>
                          ) : (
                            <p className="flex-1 min-w-0 text-sm font-medium text-amber-100 whitespace-pre-wrap break-words leading-snug">
                              {item.notes || ''}
                            </p>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectSong(item.songId, effectiveListSedeId, liveKey, {
                                setlistId: currentSetlist.id,
                                itemIndex: idx
                              })
                            }
                            className="flex-1 min-w-0 text-sm font-semibold text-white hover:text-[#1ed760] text-left transition-colors flex flex-wrap items-center gap-1.5 leading-snug"
                          >
                            <span className="break-words">{resolved?.title || song?.title || item.songId}</span>
                            {!song && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-400/30 shrink-0">
                                Sin descargar
                              </span>
                            )}
                          </button>
                        )}
                      </div>

                      {/* Fila inferior: tono a la izquierda (canciones en Modo Músico) y acciones a la derecha */}
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                        <div className={isNote ? 'min-w-0' : 'min-w-0 pl-8'}>
                          {!isNote && isMusicianMode && (
                            <span className="text-xs text-[#b3b3b3]">
                              Tono: <strong className="text-[#1ed760]">{liveKey}</strong>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isNote && (
                            <button
                              type="button"
                              onClick={() =>
                                isEditingThisNote
                                  ? handleCancelEditNote()
                                  : handleStartEditNote(idx, item.notes || '')
                              }
                              title={isEditingThisNote ? 'Cancelar edición' : 'Editar nota'}
                              aria-label="Editar nota"
                              className={`p-1.5 rounded-full transition-colors ${
                                isEditingThisNote
                                  ? 'bg-amber-950/60 text-amber-300'
                                  : 'hover:bg-white/[0.1] text-[#b3b3b3] hover:text-amber-300'
                              }`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, 'up')}
                            disabled={idx === 0}
                            title="Subir en el orden"
                            aria-label="Subir en el orden"
                            className="p-1.5 rounded-full hover:bg-white/[0.1] text-[#b3b3b3] hover:text-white disabled:opacity-20 transition-colors"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, 'down')}
                            disabled={idx === currentSetlist.items.length - 1}
                            title="Bajar en el orden"
                            aria-label="Bajar en el orden"
                            className="p-1.5 rounded-full hover:bg-white/[0.1] text-[#b3b3b3] hover:text-white disabled:opacity-20 transition-colors"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            title="Eliminar del repertorio"
                            aria-label="Eliminar del repertorio"
                            className="p-1.5 rounded-full hover:bg-rose-950/50 text-[#7a7a7a] hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>

          {/* Formulario para Agregar Nota al Culto */}
          <div className="pt-4 border-t border-white/[0.07] space-y-2">
            <h4 className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
              <StickyNote className="w-3.5 h-3.5 text-amber-400" />
              <span>Agregar Nota al Culto</span>
            </h4>
            <form onSubmit={handleAddNoteToSetlist} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Ej: Oración de apertura, Lectura Salmo 23, Santa Cena..."
                value={newNoteText}
                onChange={e => setNewNoteText(e.target.value)}
                className="flex-1 px-4 py-2 bg-white/[0.06] border border-white/[0.09] rounded-full text-xs sm:text-sm text-white placeholder-[#7a7a7a] focus:outline-none focus:border-amber-400/70 transition-colors"
              />
              <button
                type="submit"
                disabled={!newNoteText.trim()}
                className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-default text-xs font-bold text-[#0e1012] shrink-0 transition-all duration-150 active:scale-[0.97]"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span>Agregar Nota</span>
              </button>
            </form>
          </div>

          {/* Buscador para Agregar Canción al Repertorio (igual a la sección Canciones) */}
          <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
            <h4 className="text-xs font-semibold text-neutral-200">Agregar Canción al Culto</h4>

            <div className="relative">
              <Search className="w-4 h-4 text-[#b3b3b3] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por título o parte de la letra..."
                value={songSearchQuery}
                onChange={e => setSongSearchQuery(e.target.value)}
                className="w-full pl-10 pr-8 py-2 bg-white/[0.06] border border-white/[0.09] rounded-full text-xs sm:text-sm text-white placeholder-[#7a7a7a] focus:outline-none focus:border-[#1ed760]/70 transition-colors"
              />
              {songSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSongSearchQuery('')}
                  aria-label="Limpiar búsqueda de canción"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#b3b3b3] hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {(indexedCatalog.length > 0 || showFavoritesOnly) && (
              <CatalogAlphabetBar
                showFavoritesOnly={showFavoritesOnly}
                onToggleFavorites={() => setShowFavoritesOnly(prev => !prev)}
                favoriteCount={favoriteIds.size}
                indexLetters={indexLetters}
                firstPageByLetter={firstPageByLetter}
                pageLetters={pageLetters}
                onJumpToLetter={handleJumpToLetter}
              />
            )}

            <div
              ref={pickerListRef}
              className="bg-[#121418]/90 border border-white/[0.11] rounded-2xl p-1.5 sm:p-2 space-y-2 max-h-80 overflow-y-auto"
            >
              {groupedPageCatalog.map(group => (
                <div
                  key={group.letter}
                  ref={el => {
                    letterSectionRefs.current[group.letter] = el;
                  }}
                  className="divide-y divide-white/[0.06] scroll-mt-2"
                >
                  <div className="sticky top-0 z-10 px-2.5 py-1 rounded-lg bg-[#0e1012]/90 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#1ed760] tracking-wide">
                      {group.letter}
                    </span>
                    <span className="text-[10px] text-[#7a7a7a] font-medium">
                      {group.items.length}
                    </span>
                  </div>

                  {group.items.map(({ song, resolvedItem, openingLine }) => {
                    const hasLocalOverride = resolvedItem.isLocalOverride;
                    const isSedeExclusive = Boolean(song.sedeId && song.sedeId !== 'general');
                    const showSedeBadge = hasLocalOverride || isSedeExclusive;
                    const isFav = favoriteIds.has(song.id);

                    return (
                      <div
                        key={song.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-white/[0.06] transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs sm:text-sm text-white truncate">
                              {resolvedItem.title}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isFav && (
                                <Star
                                  className="w-3 h-3 text-amber-400 fill-amber-400"
                                  aria-label="Canción favorita"
                                />
                              )}
                              {showSedeBadge && (
                                <span
                                  className="text-[10px] px-2 py-0.5 rounded-full bg-[#1db954]/15 text-[#1ed760] border border-[#1db954]/30 font-semibold"
                                  title="Versión local o exclusiva de esta sede"
                                >
                                  Sede
                                </span>
                              )}
                              {isMusicianMode && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.08] text-neutral-200 border border-white/[0.08] font-semibold">
                                  {resolvedItem.key}
                                </span>
                              )}
                            </div>
                          </div>
                          <SongSearchPreview
                            sections={resolvedItem.sections}
                            query={deferredSongSearchQuery}
                            fallbackText={openingLine || song.artist || 'Sin vista previa'}
                            className="text-[11px] text-[#b3b3b3] truncate mt-0.5"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAddSongToSetlist(song.id)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1db954] hover:bg-[#1ed760] text-[11px] font-bold text-[#0e1012] shrink-0 transition-all duration-150 active:scale-[0.96]"
                        >
                          <Plus className="w-3 h-3" strokeWidth={2.5} />
                          <span>Agregar</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}

              {filteredCatalog.length === 0 && (
                <div className="py-6 px-3 text-center text-xs text-[#b3b3b3] space-y-2">
                  {showFavoritesOnly ? (
                    <>
                      <Star className="w-5 h-5 text-amber-400/75 mx-auto" />
                      <p className="leading-relaxed">
                        Aún no tienes canciones favoritas guardadas en este dispositivo.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowFavoritesOnly(false)}
                        className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[#1ed760] font-semibold transition-colors"
                      >
                        Ver todas las canciones
                      </button>
                    </>
                  ) : (
                    <p className="text-[#7a7a7a]">No se encontraron canciones que coincidan.</p>
                  )}
                </div>
              )}
            </div>

            {filteredCatalog.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-2xl glass-surface text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => goToPickerPage(safePage - 1)}
                  aria-label="Página anterior del selector"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-neutral-100 font-semibold disabled:opacity-35 disabled:cursor-default transition-all duration-150 active:scale-[0.97]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>

                <div className="text-center leading-tight">
                  <span className="block text-[11px] font-bold text-white">
                    Pág. {safePage} de {totalPages}
                  </span>
                  <span className="text-[10px] text-[#b3b3b3]">
                    {startIndex + 1}–{endIndex} de {filteredCatalog.length}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => goToPickerPage(safePage + 1)}
                  aria-label="Página siguiente del selector"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-neutral-100 font-semibold disabled:opacity-35 disabled:cursor-default transition-all duration-150 active:scale-[0.97]"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Nuevo Repertorio */}
      {isCreatingNew && (
        <div
          onClick={() => setIsCreatingNew(false)}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#18181c]/95 backdrop-blur-xl border border-white/[0.1] rounded-3xl w-full max-w-md p-6 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#1ed760]" />
              Nuevo Repertorio de Culto
            </h3>
            <form onSubmit={handleCreateSetlist} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Nombre o Motivo del Culto
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Culto Dominical Mañana, Vigilia de Jóvenes"
                  value={newSetName}
                  onChange={e => setNewSetName(e.target.value)}
                  className="w-full px-3.5 py-2 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white focus:outline-none focus:border-[#1ed760]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#b3b3b3] hover:bg-white/[0.08] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full text-xs font-bold bg-[#1db954] hover:bg-[#1ed760] text-[#0e1012] transition-colors"
                >
                  Crear Lista
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialogModal
        isOpen={confirmDeleteOpen && Boolean(currentSetlist)}
        title="Eliminar repertorio"
        message={`¿Eliminar el repertorio "${currentSetlist?.name || ''}" de este dispositivo?`}
        confirmLabel="Eliminar"
        variant="danger"
        isProcessing={isDeletingSetlist}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={confirmDeleteSetlist}
      />
    </div>
  );
});
