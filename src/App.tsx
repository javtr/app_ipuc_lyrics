import { useState, useEffect, useCallback, useRef, useMemo, useDeferredValue } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  ListMusic,
  Search,
  Sparkles,
  Share2,
  Plus,
  Music,
  AlertTriangle,
  Church,
  X,
  ChevronLeft,
  ChevronRight,
  Star
} from 'lucide-react';
import { db, initializeDatabase } from './db';
import { AdminSession, BaseSong, SedeProfile, SyncStatus } from './types';
import { isSongVisibleInSede } from './services/songResolver';
import { copyTextToClipboard, decompressSetlist, generateSongShareUrl, parseSongShareHash } from './services/urlSharing';
import { checkAndRequestStoragePersistence } from './services/backupService';
import {
  CATALOG_PAGE_SIZE,
  buildIndexedCatalog,
  computeCatalogAlphabetMeta,
  filterIndexedCatalog,
  findAdjacentSongIndexInSetlist,
  isSetlistNoteItem,
  paginateCatalogItems
} from './services/songEditorHelper';
import {
  getLastSyncAt,
  getStoredSedes,
  syncCatalogAndSede,
  syncSedeFromGitHub
} from './services/gitSyncService';
import {
  canSessionEditSede,
  createRemoteSede,
  flushPendingCorrections,
  flushPendingSyncQueue,
  getStoredSession,
  publishOrQueueChange
} from './services/cloudApiService';
import { SedeSelector, SEDES_LIST } from './components/SedeSelector';
import { MusicianView } from './components/MusicianView';
import { ProjectionView } from './components/ProjectionView';
import { SetlistManager, SetlistSelectionContext } from './components/SetlistManager';
import { SetlistNavProps } from './components/SetlistNavControls';
import { CatalogAlphabetBar } from './components/CatalogAlphabetBar';
import { CorrectionModal } from './components/CorrectionModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SongEditorModal } from './components/SongEditorModal';
import { ReaderView } from './components/ReaderView';
import { BackupModal } from './components/BackupModal';
import { AdminAuthModal } from './components/AdminAuthModal';
import { ConfirmDialogModal } from './components/ConfirmDialogModal';

const ACTIVE_SEDE_STORAGE_KEY = 'app_lyrics_active_sede';

export function App() {
  const [activeTab, setActiveTab] = useState<'catalog' | 'setlists'>('catalog');
  const [activeSedeId, setActiveSedeId] = useState<string>(() => {
    return localStorage.getItem(ACTIVE_SEDE_STORAGE_KEY) || 'general';
  });
  const [selectedSetlistId, setSelectedSetlistId] = useState<string | null>(null);
  const [setlistNavContext, setSetlistNavContext] = useState<SetlistSelectionContext | null>(null);
  const [selectedSongId, setSelectedSongId] = useState<string>('sublime-gracia');
  const [isExplicitSongSelection, setIsExplicitSongSelection] = useState<boolean>(false);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [isProjectionMode, setIsProjectionMode] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pendingJumpLetter, setPendingJumpLetter] = useState<string | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState<boolean>(false);
  const [favoriteConfirmSong, setFavoriteConfirmSong] = useState<{
    id: string;
    title: string;
    isCurrentlyFavorite: boolean;
  } | null>(null);
  const [isSavingFavorite, setIsSavingFavorite] = useState<boolean>(false);
  const [correctionSong, setCorrectionSong] = useState<BaseSong | null>(null);
  const [importNotification, setImportNotification] = useState<string | null>(null);
  const [isSedeSelectorOpen, setIsSedeSelectorOpen] = useState<boolean>(false);
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [songToEdit, setSongToEdit] = useState<BaseSong | null>(null);
  const [editorOriginalTitle, setEditorOriginalTitle] = useState<string | undefined>(undefined);
  const [editorInitialNotes, setEditorInitialNotes] = useState<string | undefined>(undefined);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState<boolean>(false);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(() => getStoredSession());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [sedesList, setSedesList] = useState<SedeProfile[]>(() => getStoredSedes(SEDES_LIST));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => getLastSyncAt());
  const [isMusicianMode, setIsMusicianMode] = useState<boolean>(() => {
    return localStorage.getItem('app_lyrics_musician_mode') === 'true';
  });

  const activeSedeRef = useRef(activeSedeId);
  activeSedeRef.current = activeSedeId;
  const importTimerRef = useRef<number | null>(null);
  const lastAutoSyncMsRef = useRef<number>(0);
  const letterSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const catalogTopRef = useRef<HTMLDivElement | null>(null);
  const catalogListRef = useRef<HTMLDivElement | null>(null);

  const toggleMusicianMode = () => {
    const nextMode = !isMusicianMode;
    setIsMusicianMode(nextMode);
    localStorage.setItem('app_lyrics_musician_mode', nextMode.toString());
  };

  const runSync = useCallback(async (targetSedeId: string, force: boolean = false) => {
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }

    lastAutoSyncMsRef.current = Date.now();
    setSyncStatus('syncing');
    const flushRes = await flushPendingSyncQueue();
    if (flushRes.authExpired) {
      setAdminSession(null);
    }
    await flushPendingCorrections();

    const result = await syncCatalogAndSede(targetSedeId, { force });
    if (result.sedes && result.sedes.length > 0) {
      setSedesList(result.sedes);
    } else {
      setSedesList(getStoredSedes(SEDES_LIST));
    }
    setLastSyncAt(getLastSyncAt());
    setSyncStatus(result.status);
  }, []);

  const handleSelectSede = useCallback(async (nextSedeId: string) => {
    setActiveSedeId(nextSedeId);
    setSetlistNavContext(null);
    localStorage.setItem(ACTIVE_SEDE_STORAGE_KEY, nextSedeId);
    setSedesList(getStoredSedes(SEDES_LIST));

    const currentSong = await db.songs.get(selectedSongId);
    if (currentSong && !isSongVisibleInSede(currentSong, nextSedeId)) {
      const allDbSongs = await db.songs.toArray();
      const firstVisible = allDbSongs.find(s => isSongVisibleInSede(s, nextSedeId));
      setIsExplicitSongSelection(false);
      setSelectedSongId(firstVisible?.id || 'sublime-gracia');
      setMobileView('list');
    }

    if (nextSedeId !== 'general' && navigator.onLine) {
      setSyncStatus('syncing');
      const result = await syncSedeFromGitHub(nextSedeId, { force: true });
      setLastSyncAt(getLastSyncAt());
      setSyncStatus(result.status);
    }
  }, [selectedSongId]);

  const handleSelectSedeRef = useRef(handleSelectSede);
  handleSelectSedeRef.current = handleSelectSede;

  // Inicializar base de datos IndexedDB en primer montaje y sincronizar desde GitHub
  useEffect(() => {
    initializeDatabase()
      .then(() => {
        if (navigator.onLine) {
          return runSync(activeSedeRef.current);
        }
      })
      .catch(err => console.error('Error al iniciar BD local:', err));

    checkAndRequestStoragePersistence().catch(err => console.warn('Error al verificar persistencia:', err));

    const handleOnline = () => {
      setIsOnline(true);
      runSync(activeSedeRef.current).catch(err => console.warn('Error al re-sincronizar:', err));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        if (Date.now() - lastAutoSyncMsRef.current >= 10_000) {
          runSync(activeSedeRef.current, false).catch(err =>
            console.warn('Error al sincronizar al volver a la app:', err)
          );
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Detección e importación de repertorios compartidos vía URL hash (#repertorio=...)
    const checkSharedUrl = async () => {
      const sharedSong = parseSongShareHash(window.location.hash);
      if (sharedSong) {
        window.history.replaceState(null, '', window.location.pathname);
        if (sharedSong.sedeId !== activeSedeRef.current) {
          await handleSelectSedeRef.current(sharedSong.sedeId);
        }
        let existing = await db.songs.get(sharedSong.songId);
        if (!existing && navigator.onLine) {
          await syncCatalogAndSede(sharedSong.sedeId, { force: true });
          setLastSyncAt(getLastSyncAt());
          existing = await db.songs.get(sharedSong.songId);
        }
        setSelectedSongId(sharedSong.songId);
        setIsExplicitSongSelection(true);
        setSetlistNavContext(null);
        setActiveTab('catalog');
        setMobileView('detail');
        return;
      }

      if (window.location.hash.startsWith('#repertorio=')) {
        const compressed = window.location.hash.replace('#repertorio=', '');
        const importedSetlist = decompressSetlist(compressed);
        if (importedSetlist) {
          await db.setlists.put(importedSetlist);
          setActiveTab('setlists');

          let notification = `¡Repertorio "${importedSetlist.name}" importado exitosamente!`;
          if (navigator.onLine) {
            const syncRes = await syncCatalogAndSede(importedSetlist.sedeId || 'general', {
              force: true
            });
            if (syncRes.sedes && syncRes.sedes.length > 0) {
              setSedesList(syncRes.sedes);
            }
            if (syncRes.status === 'synced') {
              setLastSyncAt(getLastSyncAt());
              notification = `¡Repertorio "${importedSetlist.name}" importado y sincronizado!`;
            }
          } else if (importedSetlist.sedeId && importedSetlist.sedeId !== 'general') {
            notification = `¡Repertorio "${importedSetlist.name}" importado! (Sin conexión: usando catálogo local)`;
          }

          setImportNotification(notification);
          window.history.replaceState(null, '', window.location.pathname);
          if (importTimerRef.current) {
            clearTimeout(importTimerRef.current);
          }
          importTimerRef.current = window.setTimeout(() => setImportNotification(null), 5000);
        }
      }
    };

    checkSharedUrl();
    window.addEventListener('hashchange', checkSharedUrl);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('hashchange', checkSharedUrl);
      if (importTimerRef.current) {
        clearTimeout(importTimerRef.current);
      }
    };
  }, [runSync]);

  // Consultas reactivas a IndexedDB con Dexie
  const songs = useLiveQuery(() => db.songs.toArray()) || [];
  const overrides = useLiveQuery(() => db.overrides.toArray()) || [];
  const setlists = useLiveQuery(() => db.setlists.toArray()) || [];
  const pendingSyncItems = useLiveQuery(() => db.pendingSync.toArray()) || [];
  const favorites = useLiveQuery(() => db.favorites.toArray()) || [];
  const favoriteIds = useMemo(() => new Set(favorites.map(f => f.songId)), [favorites]);
  const canEditGeneral = adminSession?.role === 'master';

  const currentSedeProfile = sedesList.find(s => s.id === activeSedeId) || {
    name: activeSedeId === 'general' ? 'Catálogo General' : activeSedeId,
    shortName: activeSedeId === 'general' ? 'General' : activeSedeId.replace(/^sede-/, '')
  };

  // Pre-índice memoizado, filtrado instantáneo (incl. Favoritas) y paginación de 30 canciones por página
  const indexedCatalog = useMemo(
    () => buildIndexedCatalog(songs, activeSedeId, overrides, currentSedeProfile.name),
    [songs, activeSedeId, overrides, currentSedeProfile.name]
  );

  const baseCatalogPool = useMemo(
    () =>
      showFavoritesOnly
        ? indexedCatalog.filter(item => favoriteIds.has(item.song.id))
        : indexedCatalog,
    [indexedCatalog, showFavoritesOnly, favoriteIds]
  );

  const filteredCatalog = useMemo(
    () => filterIndexedCatalog(baseCatalogPool, deferredSearchQuery),
    [baseCatalogPool, deferredSearchQuery]
  );

  useEffect(() => {
    setCurrentPage(1);
    setPendingJumpLetter(null);
  }, [deferredSearchQuery, activeSedeId, showFavoritesOnly]);

  const {
    pageItems,
    currentPage: safePage,
    totalPages,
    startIndex,
    endIndex
  } = useMemo(
    () => paginateCatalogItems(filteredCatalog, currentPage, CATALOG_PAGE_SIZE),
    [filteredCatalog, currentPage]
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
    setCurrentPage(targetPage);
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

  const goToPage = (nextPage: number) => {
    setPendingJumpLetter(null);
    setCurrentPage(nextPage);
    if (catalogListRef.current) {
      catalogListRef.current.scrollTop = 0;
    }
    catalogTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // La sede seleccionada en la app gobierna todas las vistas (Cancionero, Repertorios, Canción y Proyección)
  const effectiveSedeId = activeSedeId;
  const canCreateInActiveSede = canSessionEditSede(adminSession, activeSedeId);
  const canEditDisplayedSong = canSessionEditSede(adminSession, effectiveSedeId);
  const effectiveSedeProfile = currentSedeProfile;

  const indexedCatalogMap = useMemo(
    () => new Map(indexedCatalog.map(item => [item.song.id, item])),
    [indexedCatalog]
  );

  const matchedCatalogItem = useMemo(() => {
    if (indexedCatalogMap.has(selectedSongId)) {
      return indexedCatalogMap.get(selectedSongId);
    }
    return isExplicitSongSelection ? undefined : indexedCatalog[0];
  }, [indexedCatalogMap, indexedCatalog, selectedSongId, isExplicitSongSelection]);

  const isMissingRequestedSong = Boolean(
    isExplicitSongSelection && songs.length > 0 && !indexedCatalogMap.has(selectedSongId)
  );
  const activeBaseSong = matchedCatalogItem?.song;
  const activeDisplaySong = matchedCatalogItem?.resolvedItem || null;

  const activeNavSetlist = useMemo(
    () => (setlistNavContext ? setlists.find(s => s.id === setlistNavContext.setlistId) : undefined),
    [setlistNavContext, setlists]
  );

  const navigateToSetlistIndex = (targetIndex: number) => {
    if (!activeNavSetlist) return;
    const targetItem = activeNavSetlist.items[targetIndex];
    if (!targetItem || isSetlistNoteItem(targetItem)) return;
    setSelectedSongId(targetItem.songId);
    setIsExplicitSongSelection(true);
    setSetlistNavContext({ setlistId: activeNavSetlist.id, itemIndex: targetIndex });
    setMobileView('detail');
  };

  const prevSetlistSongIndex =
    activeNavSetlist && setlistNavContext
      ? findAdjacentSongIndexInSetlist(activeNavSetlist.items, setlistNavContext.itemIndex, -1)
      : -1;
  const nextSetlistSongIndex =
    activeNavSetlist && setlistNavContext
      ? findAdjacentSongIndexInSetlist(activeNavSetlist.items, setlistNavContext.itemIndex, 1)
      : -1;

  const setlistNav: SetlistNavProps | undefined = useMemo(
    () =>
      activeNavSetlist &&
      setlistNavContext &&
      setlistNavContext.itemIndex >= 0 &&
      setlistNavContext.itemIndex < activeNavSetlist.items.length
        ? {
            canPrev: prevSetlistSongIndex !== -1,
            canNext: nextSetlistSongIndex !== -1,
            onPrev: () => {
              if (prevSetlistSongIndex !== -1) navigateToSetlistIndex(prevSetlistSongIndex);
            },
            onNext: () => {
              if (nextSetlistSongIndex !== -1) navigateToSetlistIndex(nextSetlistSongIndex);
            },
            onReturnToSetlist: () => {
              setSelectedSetlistId(activeNavSetlist.id);
              setActiveTab('setlists');
            }
          }
        : undefined,
    [activeNavSetlist, setlistNavContext, prevSetlistSongIndex, nextSetlistSongIndex]
  );

  const openEditorForActiveSong = () => {
    if (!activeBaseSong || !activeDisplaySong) return;
    if (!canSessionEditSede(adminSession, effectiveSedeId)) return;

    const editableSong: BaseSong = {
      id: activeBaseSong.id,
      title: activeDisplaySong.title,
      artist: activeDisplaySong.artist,
      originalKey: activeDisplaySong.key,
      bpm: activeDisplaySong.bpm,
      timeSignature: activeDisplaySong.timeSignature,
      sections: activeDisplaySong.sections,
      tags: activeBaseSong.tags,
      sedeId: activeBaseSong.sedeId,
      notes: activeDisplaySong.notes,
      updatedAt: activeBaseSong.updatedAt,
      syncSource: activeBaseSong.syncSource
    };

    setSongToEdit(editableSong);
    setEditorOriginalTitle(activeBaseSong.title);
    setEditorInitialNotes(activeDisplaySong.notes);
    setIsEditorOpen(true);
  };

  const openCreateSongEditor = () => {
    if (!canSessionEditSede(adminSession, activeSedeId)) return;

    setSongToEdit(null);
    setEditorOriginalTitle(undefined);
    setEditorInitialNotes(undefined);
    setIsEditorOpen(true);
  };

  const syncSetlistKeysForSong = async (songId: string, nextKey: string, targetScopeSedeId: string) => {
    const cleanKey = nextKey.trim();
    if (!cleanKey) return;
    const allSetlists = await db.setlists.toArray();
    for (const setlist of allSetlists) {
      const listSede = setlist.sedeId || 'general';
      if (listSede !== targetScopeSedeId) continue;

      let changed = false;
      const updatedItems = setlist.items.map(item => {
        if (!isSetlistNoteItem(item) && item.songId === songId && item.key !== cleanKey) {
          changed = true;
          return { ...item, key: cleanKey };
        }
        return item;
      });

      if (changed) {
        await db.setlists.update(setlist.id, { items: updatedItems });
      }
    }
  };

  const handleRestoreOverride = async (songId: string) => {
    if (!effectiveSedeId || effectiveSedeId === 'general') return;
    await db.overrides.delete(`${songId}_${effectiveSedeId}`);
    const baseSong = await db.songs.get(songId);
    if (baseSong) {
      await syncSetlistKeysForSong(songId, baseSong.originalKey, effectiveSedeId);
    }
    const res = await publishOrQueueChange({
      action: 'delete_override',
      targetSedeId: effectiveSedeId,
      songId
    });
    if (res.authExpired) setAdminSession(null);
  };

  const handleDeleteSong = async (songId: string) => {
    const existingSong = await db.songs.get(songId);
    const isSedeOwn = Boolean(existingSong?.sedeId && existingSong.sedeId !== 'general');
    const isAllowed = !existingSong || existingSong.syncSource === 'local' || isSedeOwn || canEditGeneral;
    if (!isAllowed) {
      return;
    }

    const deleteTargetSedeId = isSedeOwn && existingSong?.sedeId ? existingSong.sedeId : 'general';
    await db.songs.delete(songId);
    const relatedOverrides = overrides.filter(o => o.baseSongId === songId);
    if (relatedOverrides.length > 0) {
      await db.overrides.bulkDelete(relatedOverrides.map(o => o.id));
    }

    const res = await publishOrQueueChange({
      action: 'delete_song',
      targetSedeId: deleteTargetSedeId,
      songId
    });
    if (res.authExpired) setAdminSession(null);

    setIsExplicitSongSelection(false);
    setSetlistNavContext(null);
    setSelectedSongId(
      indexedCatalog.find(item => item.song.id !== songId)?.song.id || 'sublime-gracia'
    );
    setMobileView('list');
  };

  const handleOpenBackupModal = useCallback(() => {
    setIsBackupModalOpen(true);
  }, []);

  const handleSetlistsUpdatedNoop = useCallback(() => {}, []);

  const handleShareActiveSong = useCallback(async (): Promise<boolean> => {
    if (!activeBaseSong) return false;
    return copyTextToClipboard(generateSongShareUrl(activeBaseSong.id, activeSedeId));
  }, [activeBaseSong, activeSedeId]);

  const handleSelectSongFromSetlist = useCallback(
    (
      songId: string,
      _sourceSedeId?: string,
      _itemKey?: string,
      setlistContext?: SetlistSelectionContext
    ) => {
      setSelectedSongId(songId);
      setIsExplicitSongSelection(true);
      if (setlistContext) {
        setSelectedSetlistId(setlistContext.setlistId);
        setSetlistNavContext(setlistContext);
      } else {
        setSetlistNavContext(null);
      }
      setActiveTab('catalog');
      setMobileView('detail');
    },
    []
  );

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      {/* Barra de Notificación de Importación */}
      {importNotification && (
        <div className="bg-emerald-600 text-white text-xs sm:text-sm font-semibold py-2.5 px-4 text-center shadow-lg flex items-center justify-center gap-2">
          <Share2 className="w-4 h-4" />
          <span>{importNotification}</span>
        </div>
      )}

      {/* Barra de Navegación Superior (Desplazable para maximizar área móvil) */}
      <header className="relative z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo y Nombre */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-950 shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div>
              <span className="font-extrabold text-sm sm:text-lg text-white tracking-tight flex items-center gap-1.5">
                IPUC Lyrics
              </span>
              <span className="hidden sm:block text-[10px] text-slate-400 font-medium">
                Alabanza & Medios Audiovisuales
              </span>
            </div>
          </div>

          {/* Navegación por pestañas (Desktop) y selector de sede */}
          <div className="flex items-center gap-2 sm:gap-4">
            <nav className="hidden lg:flex items-center p-1 bg-slate-900 border border-slate-800 rounded-xl">
              <button
                onClick={() => {
                  setActiveTab('catalog');
                  setSetlistNavContext(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'catalog'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Cancionero</span>
              </button>

              <button
                onClick={() => setActiveTab('setlists')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'setlists'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5" />
                <span>Repertorios</span>
              </button>
            </nav>

            {/* Selector de Sede (disparado desde barra inferior móvil o panel lateral PC) */}
            <SedeSelector
              activeSedeId={activeSedeId}
              onSelectSede={handleSelectSede}
              isOnline={isOnline}
              isOpenControlled={isSedeSelectorOpen ? true : undefined}
              onCloseControlled={() => setIsSedeSelectorOpen(false)}
              sedesList={sedesList}
              syncStatus={syncStatus}
              lastSyncAt={lastSyncAt}
              onManualSync={() => runSync(activeSedeId, true)}
              adminSession={adminSession}
              hideTriggerButton
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              pendingSyncCount={pendingSyncItems.length}
              onRemoteCreateSede={async profile => {
                await createRemoteSede(profile);
                await runSync(profile.id, true);
              }}
            />

            {/* Conmutador Global Modo Músico / Modo Lector */}
            <button
              onClick={toggleMusicianMode}
              title={isMusicianMode ? 'Desactivar modo músico (Ver solo letra lírica)' : 'Activar modo músico (Ver acordes y teoría musical)'}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shrink-0 ${
                isMusicianMode
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500 shadow-sm shadow-emerald-950'
                  : 'bg-slate-900/90 text-slate-400 border-slate-700 hover:text-white'
              }`}
            >
              <Music className={`w-3.5 h-3.5 ${isMusicianMode ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">
                {isMusicianMode ? 'Modo Músico' : 'Modo Lector'}
              </span>
              <span className="sm:hidden">
                {isMusicianMode ? 'Músico' : 'Lector'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6">
        <div className={activeTab === 'catalog' ? 'lg:grid lg:grid-cols-12 lg:gap-6' : 'hidden'}>
            {/* Columna Izquierda: Catálogo y Búsqueda */}
            <div className={`space-y-3 sm:space-y-4 lg:col-span-4 ${
              mobileView === 'detail' ? 'hidden lg:block' : 'block'
            }`}>
              {/* Barra de Búsqueda y Botón Nueva Canción (solo con sesión autorizada) */}
              <div ref={catalogTopRef} className="flex items-center gap-2 scroll-mt-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar por título o parte de la letra..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-9 py-2 sm:py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {canCreateInActiveSede && (
                  <button
                    onClick={openCreateSongEditor}
                    title="Crear nueva canción"
                    className="flex items-center gap-1 px-3 py-2 sm:py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shrink-0 shadow-sm transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="hidden sm:inline">Nueva</span>
                  </button>
                )}
              </div>

              {/* Índice Alfabético Rápido con Acceso Directo a Favoritas a la izquierda de la A */}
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

              {/* Lista de Canciones Paginada (máx. 30 por página) y Agrupada Alfabéticamente */}
              <div
                ref={catalogListRef}
                className="bg-slate-900/60 border border-slate-800 rounded-2xl p-1.5 sm:p-2 space-y-2 lg:max-h-[calc(100vh-320px)] lg:overflow-y-auto"
              >
                {groupedPageCatalog.map(group => (
                  <div
                    key={group.letter}
                    ref={el => {
                      letterSectionRefs.current[group.letter] = el;
                    }}
                    className="space-y-1 scroll-mt-2"
                  >
                    <div className="sticky top-0 z-10 px-2.5 py-1 rounded-lg bg-slate-950/90 backdrop-blur-sm border-b border-slate-800/80 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-emerald-400 tracking-wide">
                        {group.letter}
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        {group.items.length}
                      </span>
                    </div>

                    {group.items.map(({ song, resolvedItem, openingLine }) => {
                      const hasLocalOverride = resolvedItem.isLocalOverride;
                      const isSedeExclusive = Boolean(song.sedeId && song.sedeId !== 'general');
                      const showSedeBadge = hasLocalOverride || isSedeExclusive;
                      const isFav = favoriteIds.has(song.id);
                      const isSelected = activeBaseSong ? song.id === activeBaseSong.id : false;

                      return (
                        <div
                          key={song.id}
                          onClick={() => {
                            setSelectedSongId(song.id);
                            setIsExplicitSongSelection(true);
                            setSetlistNavContext(null);
                            setMobileView('detail');
                          }}
                          className={`group p-3 rounded-xl cursor-pointer transition-all flex items-center justify-between active:scale-[0.99] ${
                            isSelected
                              ? 'bg-slate-800 border border-emerald-600/40 text-white shadow-md'
                              : 'hover:bg-slate-800/80 text-slate-300 hover:text-white'
                          }`}
                        >
                          <div className="flex-1 min-w-0 pr-2">
                            <div className="flex items-center gap-1.5">
                              {isFav && (
                                <Star
                                  aria-label="Favorita"
                                  className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0"
                                />
                              )}
                              <h4 className="text-sm font-semibold truncate">{resolvedItem.title}</h4>
                              {showSedeBadge && (
                                <span
                                  title="Versión o canción exclusiva de esta sede"
                                  className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                                />
                              )}
                            </div>
                            <p className="text-xs text-slate-400 truncate mt-0.5">
                              {openingLine || 'Sin letra registrada'}
                            </p>
                          </div>

                          {(isMusicianMode || showSedeBadge) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {isMusicianMode && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-bold">
                                  {resolvedItem.key}
                                </span>
                              )}

                              {showSedeBadge && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 font-medium">
                                  Sede
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}

                {filteredCatalog.length === 0 && (
                  <div className="py-8 px-4 text-center text-xs text-slate-400 space-y-2.5">
                    {showFavoritesOnly && !deferredSearchQuery.trim() ? (
                      <>
                        <Star className="w-6 h-6 text-amber-400/70 mx-auto" />
                        <p className="leading-relaxed">
                          Aún no tienes canciones favoritas guardadas en este dispositivo. Entra a cualquier canción y toca el ícono de estrella para guardarla.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowFavoritesOnly(false)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold transition-colors"
                        >
                          Ver todas las canciones
                        </button>
                      </>
                    ) : (
                      <p className="text-slate-500">No se encontraron canciones que coincidan.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Controles de Paginación (30 canciones por página) */}
              {filteredCatalog.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => goToPage(safePage - 1)}
                    aria-label="Página anterior"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-35 disabled:cursor-default transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Anterior</span>
                  </button>

                  <div className="text-center leading-tight">
                    <span className="block text-[11px] font-bold text-slate-200">
                      Pág. {safePage} de {totalPages}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {startIndex + 1}–{endIndex} de {filteredCatalog.length}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => goToPage(safePage + 1)}
                    aria-label="Página siguiente"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-35 disabled:cursor-default transition-colors"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Panel Lateral de Sede y Sincronización para Escritorio (móvil usa la barra inferior) */}
              <div className="p-3 sm:p-4 rounded-xl bg-slate-900/40 border border-slate-800/80 text-xs text-slate-400 space-y-2.5 hidden lg:block">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Congregación Activa</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSedeSelectorOpen(true)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-emerald-300 transition-colors"
                  >
                    <Church className="w-3 h-3" />
                    <span>Cambiar / Sincronizar</span>
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Sede actual: <strong className="text-emerald-400">{currentSedeProfile.name}</strong>.
                </p>
              </div>
            </div>

            {/* Columna Derecha: Vista de Canción */}
            <div className={`lg:col-span-8 ${
              mobileView === 'list' ? 'hidden lg:block' : 'block'
            }`}>
              {isMissingRequestedSong ? (
                <div className="max-w-xl mx-auto mt-6 p-6 rounded-2xl bg-amber-950/30 border border-amber-800/60 text-center space-y-3">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">
                    Canción aún no descargada en este dispositivo
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    El repertorio solicita la canción <code className="text-amber-300">{selectedSongId}</code>, pero todavía no existe en tu catálogo local. Conéctate a internet y sincroniza el cancionero.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    {setlistNav && (
                      <button
                        onClick={setlistNav.onReturnToSetlist}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Volver al repertorio
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setIsExplicitSongSelection(false);
                        setSetlistNavContext(null);
                        setMobileView('list');
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
                    >
                      Volver al cancionero
                    </button>
                    {isOnline && (
                      <button
                        onClick={() => runSync(activeSedeId, true)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Actualizar cancionero ahora
                      </button>
                    )}
                  </div>
                </div>
              ) : activeDisplaySong ? (
                isMusicianMode ? (
                  <MusicianView
                    song={activeDisplaySong}
                    onShareSong={handleShareActiveSong}
                    setlistNav={setlistNav}
                    isFavorite={Boolean(activeBaseSong && favoriteIds.has(activeBaseSong.id))}
                    onToggleFavorite={
                      activeBaseSong
                        ? () =>
                            setFavoriteConfirmSong({
                              id: activeBaseSong.id,
                              title: activeDisplaySong.title,
                              isCurrentlyFavorite: favoriteIds.has(activeBaseSong.id)
                            })
                        : undefined
                    }
                    onEnterProjection={() => setIsProjectionMode(true)}
                    onBackToCatalog={() => {
                      setSetlistNavContext(null);
                      setMobileView('list');
                    }}
                    onEditFullSong={canEditDisplayedSong ? openEditorForActiveSong : undefined}
                    onReportCorrection={activeBaseSong ? () => setCorrectionSong(activeBaseSong) : undefined}
                  />
                ) : (
                  <ReaderView
                    song={activeDisplaySong}
                    onShareSong={handleShareActiveSong}
                    setlistNav={setlistNav}
                    isFavorite={Boolean(activeBaseSong && favoriteIds.has(activeBaseSong.id))}
                    onToggleFavorite={
                      activeBaseSong
                        ? () =>
                            setFavoriteConfirmSong({
                              id: activeBaseSong.id,
                              title: activeDisplaySong.title,
                              isCurrentlyFavorite: favoriteIds.has(activeBaseSong.id)
                            })
                        : undefined
                    }
                    onEnterProjection={() => setIsProjectionMode(true)}
                    onBackToCatalog={() => {
                      setSetlistNavContext(null);
                      setMobileView('list');
                    }}
                    onEditSong={canEditDisplayedSong ? openEditorForActiveSong : undefined}
                    onReportCorrection={activeBaseSong ? () => setCorrectionSong(activeBaseSong) : undefined}
                  />
                )
              ) : (
                <div className="text-center py-20 text-slate-500 text-sm">
                  {isMusicianMode
                    ? 'Selecciona una canción del catálogo para ver sus acordes y letra.'
                    : 'Selecciona una canción del catálogo para leer la letra.'}
                </div>
              )}
            </div>
          </div>

        {/* Vista de Repertorios (persistente en memoria para cambio instantáneo de pestaña) */}
        <div className={activeTab === 'setlists' ? 'block' : 'hidden'}>
          <SetlistManager
            songs={songs}
            overrides={overrides}
            activeSedeId={activeSedeId}
            sedesList={sedesList}
            savedSetlists={setlists}
            isMusicianMode={isMusicianMode}
            favoriteIds={favoriteIds}
            precomputedCatalog={indexedCatalog}
            selectedSetlistId={selectedSetlistId}
            onSelectSetlistId={setSelectedSetlistId}
            onOpenBackup={handleOpenBackupModal}
            onSelectSong={handleSelectSongFromSetlist}
            onSetlistsUpdated={handleSetlistsUpdatedNoop}
          />
        </div>
      </main>

      {/* Barra de Navegación Inferior Nativa para Móviles */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={tab => {
          setActiveTab(tab);
          if (tab === 'catalog') {
            setSetlistNavContext(null);
            setMobileView('list');
          }
        }}
        onOpenSedeSelector={() => setIsSedeSelectorOpen(true)}
        activeSedeName={currentSedeProfile.shortName || currentSedeProfile.name.replace('Catálogo ', '')}
      />

      {/* Modo Proyección (Pantalla Completa) */}
      {isProjectionMode && activeDisplaySong && (
        <ProjectionView
          song={activeDisplaySong}
          onClose={() => setIsProjectionMode(false)}
        />
      )}

      {/* Modal de Corrección de Letra General */}
      {correctionSong && (
        <CorrectionModal
          song={correctionSong}
          isOpen={!!correctionSong}
          onClose={() => setCorrectionSong(null)}
        />
      )}

      {/* Modal de Edición y Creación de Canciones */}
      {isEditorOpen && (
        <SongEditorModal
          isOpen={isEditorOpen}
          initialSong={songToEdit}
          originalSongTitle={editorOriginalTitle}
          initialNotes={editorInitialNotes}
          hasLocalOverride={Boolean(activeDisplaySong?.isLocalOverride && songToEdit)}
          canEditGeneral={canEditGeneral}
          activeSedeId={effectiveSedeId}
          activeSedeLabel={effectiveSedeProfile?.name}
          isMusicianMode={isMusicianMode}
          existingSongIds={songs.map(s => s.id)}
          onClose={() => setIsEditorOpen(false)}
          onSave={async (savedSong, meta) => {
            setSelectedSongId(savedSong.id);
            setIsExplicitSongSelection(true);
            setMobileView('detail');

            if (meta?.override && effectiveSedeId !== 'general') {
              await syncSetlistKeysForSong(
                savedSong.id,
                meta.override.customKey || savedSong.originalKey,
                effectiveSedeId
              );
              const res = await publishOrQueueChange({
                action: 'upsert_override',
                targetSedeId: effectiveSedeId,
                override: meta.override
              });
              if (res.authExpired) setAdminSession(null);
            } else {
              const targetSedeId =
                savedSong.sedeId && savedSong.sedeId !== 'general' ? savedSong.sedeId : 'general';
              await syncSetlistKeysForSong(savedSong.id, savedSong.originalKey, targetSedeId);
              const res = await publishOrQueueChange({
                action: 'upsert_song',
                targetSedeId,
                song: savedSong
              });
              if (res.authExpired) setAdminSession(null);
            }
          }}
          onDeleteSong={handleDeleteSong}
          onRestoreOverride={handleRestoreOverride}
        />
      )}

      {/* Modal de Copia de Seguridad y Datos */}
      {isBackupModalOpen && (
        <BackupModal
          isOpen={isBackupModalOpen}
          onClose={() => setIsBackupModalOpen(false)}
          onDataRestored={() => {}}
        />
      )}

      {/* Modal de Sesión de Administración */}
      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        activeSedeId={activeSedeId}
        sedesList={sedesList}
        currentSession={adminSession}
        pendingCount={pendingSyncItems.length}
        isOnline={isOnline}
        onSessionChanged={async nextSession => {
          setAdminSession(nextSession);
          if (nextSession && navigator.onLine) {
            await runSync(activeSedeRef.current, true);
          }
        }}
        onFlushPending={async () => {
          await runSync(activeSedeRef.current, true);
        }}
      />

      {/* Confirmación local para agregar o quitar canción de Favoritos */}
      <ConfirmDialogModal
        isOpen={Boolean(favoriteConfirmSong)}
        title={favoriteConfirmSong?.isCurrentlyFavorite ? 'Quitar de favoritos' : 'Agregar canción a favoritos'}
        message={
          favoriteConfirmSong?.isCurrentlyFavorite
            ? `¿Quitar "${favoriteConfirmSong.title}" de tus canciones favoritas en este dispositivo?`
            : `¿Agregar "${favoriteConfirmSong?.title || ''}" a tus canciones favoritas en este dispositivo?`
        }
        confirmLabel="Aceptar"
        cancelLabel="Cancelar"
        variant="favorite"
        isProcessing={isSavingFavorite}
        onCancel={() => setFavoriteConfirmSong(null)}
        onConfirm={async () => {
          if (!favoriteConfirmSong || isSavingFavorite) return;
          setIsSavingFavorite(true);
          try {
            if (favoriteConfirmSong.isCurrentlyFavorite) {
              await db.favorites.delete(favoriteConfirmSong.id);
            } else {
              await db.favorites.put({
                songId: favoriteConfirmSong.id,
                addedAt: new Date().toISOString()
              });
            }
            setFavoriteConfirmSong(null);
          } finally {
            setIsSavingFavorite(false);
          }
        }}
      />
    </div>
  );
}
