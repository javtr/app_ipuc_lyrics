import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getSemitoneDifference,
  groupChordTokensIntoWords,
  parseChordProLine,
  transposeChord,
  transposeChordProText
} from '../src/services/chordParser';
import { parseTextToSections } from '../src/services/chordSerializer';
import {
  CATALOG_PAGE_SIZE,
  NOTE_SETLIST_SONG_ID,
  buildIndexedCatalog,
  buildOverrideTitle,
  filterAndSortSongsByTitle,
  filterIndexedCatalog,
  findAdjacentSongIndexInSetlist,
  generateUniqueSongSlug,
  getSearchPreviewSnippet,
  getSongInitialLetter,
  getSongOpeningLine,
  groupEntriesAlphabetically,
  hasChordAnnotations,
  isSetlistNoteItem,
  matchesSongTitleOrLyrics,
  normalizeSearchText,
  paginateCatalogItems,
  restoreChordsInEditedSections
} from '../src/services/songEditorHelper';
import { buildSetlistImageRows } from '../src/services/setlistImageService';
import { resolveSongForDisplay, isSongVisibleInSede } from '../src/services/songResolver';
import { compressSetlist, copyTextToClipboard, decompressSetlist } from '../src/services/urlSharing';
import { importBackupFromJson } from '../src/services/backupService';
import {
  getStoredSedes,
  normalizeSedeSlug,
  saveCustomSede,
  syncGeneralCatalog
} from '../src/services/gitSyncService';
import { db, initializeDatabase } from '../src/db';
import { MusicianView } from '../src/components/MusicianView';
import { ReaderView } from '../src/components/ReaderView';
import { ProjectionView } from '../src/components/ProjectionView';
import { SetlistManager } from '../src/components/SetlistManager';
import { CorrectionModal } from '../src/components/CorrectionModal';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { ConfirmDialogModal } from '../src/components/ConfirmDialogModal';
import { IosInstallGuideModal } from '../src/components/IosInstallGuideModal';
import { SongSearchPreview } from '../src/components/SongSearchPreview';
import { SedeSelector } from '../src/components/SedeSelector';
import { SongEditorModal } from '../src/components/SongEditorModal';
import { canSessionEditSede } from '../src/services/cloudApiService';
import {
  FONT_SIZE_STEPS,
  MUSICIAN_FONT_SIZE_KEY,
  READER_FONT_SIZE_KEY,
  canShowInstallPromptButton,
  detectBraveAndroid,
  detectIosBrowser,
  exitAppFullscreen,
  hasBrowserUserActivation,
  isAndroidUserAgent,
  isAppStandalone,
  isIosDevice,
  loadSavedFontSize,
  loadSavedNavState,
  pushHistoryGuardPair,
  requestAppFullscreen,
  resolvePopStateNavigation,
  resolveProjectionSwipeDirection,
  sanitizeNavState,
  saveFontSize,
  saveNavState,
  stepFontSize
} from '../src/services/preferencesService';
import { BaseSong, DisplaySong, SedeProfile, SedeSongOverride, Setlist, SongSection } from '../src/types';

vi.mock('../src/hooks/useWakeLock', () => ({
  useWakeLock: () => ({
    isSupported: false,
    isActive: false,
    requestWakeLock: vi.fn(),
    releaseWakeLock: vi.fn(),
    toggleWakeLock: vi.fn()
  })
}));

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    }
  };
}

describe('Estabilización y Regresión: Validación + Nuevos Hallazgos + Correcciones', () => {
  const baseSong: BaseSong = {
    id: 'sublime-gracia',
    title: 'Sublime Gracia',
    artist: 'John Newton',
    originalKey: 'G',
    bpm: 72,
    timeSignature: '3/4',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sections: [
      {
        id: 'v1',
        type: 'verse',
        label: 'Verso 1',
        lines: [
          '[G]Sublime gracia del [C]Señor[G]',
          'Per[Em]dido y Él [D]me ha[G]lló'
        ]
      }
    ]
  };

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('[C1/E3] preserva los acordes de líneas no editadas cuando se corrige una canción en Modo Lector', () => {
    const original: SongSection[] = [
      {
        id: 'v1',
        type: 'verse',
        label: 'Verso 1',
        lines: [
          '[G]Sublime gracia del [C]Señor[G]',
          'Que a un [Em]infeliz sal[D]vó'
        ]
      }
    ];

    const editedInReaderMode: SongSection[] = [
      {
        id: 'v1',
        type: 'verse',
        label: 'Verso 1',
        lines: [
          'Sublime gracia del Señor',
          'Que a un pecador salvó'
        ]
      }
    ];

    expect(hasChordAnnotations(original)).toBe(true);
    const merged = restoreChordsInEditedSections(editedInReaderMode, original);

    expect(merged[0].lines[0]).toBe('[G]Sublime gracia del [C]Señor[G]');
    expect(merged[0].lines[1]).toBe('Que a un pecador salvó');
  });

  it('[C2] agrupa sílabas intra-palabra sin dividir "Per[Em]dido" y sin clases gap-x ni xs:inline en MusicianView', () => {
    const tokens = parseChordProLine('Per[Em]dido y Él [D]me ha[G]lló');
    const words = groupChordTokensIntoWords(tokens);

    expect(words.find(w => !w.isSpace && w.tokens.some(t => t.text === 'Per'))?.tokens).toEqual([
      { text: 'Per' },
      { chord: 'Em', text: 'dido' }
    ]);
    expect(words.find(w => !w.isSpace && w.tokens.some(t => t.text === 'ha'))?.tokens).toEqual([
      { text: 'ha' },
      { chord: 'G', text: 'lló' }
    ]);

    const displaySong: DisplaySong = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: baseSong.sections,
      isLocalOverride: false
    };

    const html = renderToStaticMarkup(
      React.createElement(MusicianView, {
        song: displaySong,
        expectedKey: 'A',
        setlistNav: {
          canPrev: true,
          canNext: false,
          onPrev: vi.fn(),
          onNext: vi.fn(),
          onReturnToSetlist: vi.fn()
        },
        onEnterProjection: vi.fn(),
        onEditFullSong: vi.fn(),
        onReportCorrection: vi.fn()
      })
    );

    expect(html).not.toContain('gap-x-1.5');
    expect(html).not.toContain('xs:inline');
    expect(html).not.toContain('Solo Letra');
    expect(html).not.toContain('Artista:');
    expect(html).not.toContain('Crear versión sede');
    expect(html).not.toContain('>Editar<');
    expect(html).not.toContain('>Scroll<');
    expect(html).not.toContain('Tono:<');
    expect(html).not.toContain('Bajar medio tono');
    expect(html).not.toContain('Subir medio tono');
    expect(html).toContain('flex-nowrap');
    expect(html).toContain('aria-label="Editar canción"');
    expect(html).toContain('Reportar cambios');
    expect(html).toContain('aria-label="Canción anterior del repertorio"');
    expect(html).toContain('>Repertorio<');
    expect(html).toContain('aria-label="Siguiente canción del repertorio"');
    // Tono pre-transpuesto automáticamente desde SetlistItem.key = 'A' (+2 semitonos sobre G -> A, C -> D)
    expect(html).toContain('Tono en repertorio:');
    expect(html).toContain('>A<');
    expect(html).toContain('>D<');
  });

  it('[C3] resolveSongForDisplay auto-transpone cuando el override solo cambia customKey y usa nombre legible de sede', () => {
    const keyOnlyOverride: SedeSongOverride = {
      id: 'sublime-gracia_sede-palestina',
      baseSongId: 'sublime-gracia',
      sedeId: 'sede-palestina',
      customKey: 'A',
      updatedAt: '2026-11-11T12:00:00.000Z'
    };

    const resolved = resolveSongForDisplay(baseSong, 'sede-palestina', [keyOnlyOverride], {
      sedeLabel: 'Sede Palestina'
    });

    expect(resolved.key).toBe('A');
    expect(resolved.title).toBe('Sublime Gracia (Sede Palestina)');
    expect(resolved.sections[0].lines[0]).toBe('[A]Sublime gracia del [D]Señor[A]');
    expect(resolved.sections[0].lines[1]).toBe('Per[F#m]dido y Él [E]me ha[A]lló');
  });

  it('[C3/E2] calcula diferencias de semitono y soporta enarmónicos (Cb, Fb, B#, E#) y tonalidades menores', () => {
    expect(getSemitoneDifference('G', 'A')).toBe(2);
    expect(getSemitoneDifference('G', 'F')).toBe(-2);
    expect(getSemitoneDifference('Em', 'F#m')).toBe(2);
    expect(getSemitoneDifference('Bb', 'C')).toBe(2);
    expect(transposeChord('Cb', 1)).toBe('C');
    expect(transposeChord('E#', 1)).toBe('F#');
  });

  it('[C4] buildOverrideTitle evita concatenar "(Versión ...)" múltiples veces y generateUniqueSongSlug normaliza acentos y colisiones', () => {
    const once = buildOverrideTitle('Sublime Gracia', 'Sublime Gracia', 'Sede Palestina');
    expect(once).toBe('Sublime Gracia (Sede Palestina)');

    const twice = buildOverrideTitle(once, 'Sublime Gracia', 'Sede Palestina', once);
    expect(twice).toBe('Sublime Gracia (Sede Palestina)');

    expect(normalizeSearchText('¡Cuán Grande es Él!')).toBe('¡cuan grande es el!');
    expect(generateUniqueSongSlug('¡Canción de Adoración!', ['sublime-gracia'])).toBe('cancion-de-adoracion');
    expect(
      generateUniqueSongSlug('Canción de Adoración', ['cancion-de-adoracion', 'cancion-de-adoracion-2'])
    ).toBe('cancion-de-adoracion-3');
  });

  it('[C5] SetlistManager renderiza sede legible, indicador Sin descargar y sin clase inexistente slate-850', () => {
    const setlist: Setlist = {
      id: 'setlist_domingo',
      name: 'Culto Domingo',
      date: '2026-11-15',
      sedeId: 'sede-palestina',
      createdAt: '2026-11-11T10:00:00.000Z',
      items: [
        { songId: 'sublime-gracia', key: 'A', order: 1 },
        { songId: 'cancion-no-descargada', key: 'D', order: 2 }
      ]
    };
    const sedes: SedeProfile[] = [
      { id: 'general', name: 'Catálogo General' },
      { id: 'sede-palestina', name: 'Sede Palestina' }
    ];

    const html = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong],
        activeSedeId: 'sede-palestina',
        sedesList: sedes,
        savedSetlists: [setlist],
        isMusicianMode: true,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );

    expect(html).toContain('Sede Palestina');
    expect(html).toContain('Sin descargar');
    expect(html).not.toContain('slate-850');
  });

  it('[C5/LAN] copyTextToClipboard recurre a execCommand cuando navigator.clipboard no existe (HTTP en red local)', async () => {
    vi.stubGlobal('navigator', {});
    const execCommand = vi.fn().mockReturnValue(true);
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    const mockTextarea = {
      value: '',
      setAttribute: vi.fn(),
      select: vi.fn(),
      style: {} as Record<string, string>
    };
    vi.stubGlobal('document', {
      execCommand,
      createElement: vi.fn(() => mockTextarea),
      body: { appendChild, removeChild }
    });

    const copied = await copyTextToClipboard('http://192.168.1.50:5173/#repertorio=abc');
    expect(copied).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });

  it('[C6] normalizeSedeSlug y saveCustomSede persisten sedes locales incluso tras sincronizar catálogo remoto', async () => {
    expect(normalizeSedeSlug('Chinchiná Norte ')).toBe('chinchina-norte');

    const customSede: SedeProfile = {
      id: 'sede-chinchina',
      name: 'Sede Chinchiná',
      shortName: 'Chinchiná'
    };
    saveCustomSede(customSede);

    vi.stubGlobal('navigator', { onLine: true });
    vi.spyOn(db.songs, 'toArray').mockResolvedValue([]);
    vi.spyOn(db.songs, 'bulkPut').mockResolvedValue('ok' as never);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('sedes.json')) {
        return new Response(
          JSON.stringify([{ id: 'general', name: 'Catálogo General', isDefault: true }]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([baseSong]), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncGeneralCatalog({ force: true });
    expect(res.sedes?.some(s => s.id === 'sede-chinchina')).toBe(true);
    expect(getStoredSedes([]).some(s => s.id === 'sede-chinchina')).toBe(true);
  });

  it('[E2] parseChordProLine preserva texto con corchete sin cerrar y parseTextToSections limpia CRLF', () => {
    const tokens = parseChordProLine('[G hola mundo');
    expect(tokens.map(t => t.text).join('')).toBe('[G hola mundo');

    const sections = parseTextToSections('{verse: Verso 1}\r\nSublime gracia\r\nQue salvó\r\n');
    expect(sections[0].lines).toEqual(['Sublime gracia', 'Que salvó']);
  });

  it('[E2] decompressSetlist produce ID determinístico evitando duplicados', () => {
    const setlist: Setlist = {
      id: 'setlist_1',
      name: 'Culto Domingo',
      date: '2026-11-15',
      sedeId: 'sede-palestina',
      createdAt: '2026-11-11T10:00:00.000Z',
      items: [{ songId: 'sublime-gracia', key: 'A', order: 1 }]
    };

    const compressed = compressSetlist(setlist);
    const first = decompressSetlist(compressed);
    const second = decompressSetlist(compressed);

    expect(first?.id).toBe('imported_culto-domingo_2026-11-15_sede-palestina');
    expect(first?.id).toBe(second?.id);
  });

  it('[E2] importBackupFromJson valida elementos antes de llamar a IndexedDB', async () => {
    const bulkPutSpy = vi.spyOn(db.songs, 'bulkPut').mockResolvedValue('ok' as never);

    const badBackup = JSON.stringify({
      app: 'AppLyrics',
      version: '1.0',
      data: {
        songs: [{ broken: true }],
        overrides: [],
        setlists: []
      }
    });

    await expect(importBackupFromJson(badBackup)).rejects.toThrow(
      'Algunos registros del archivo de respaldo están incompletos o dañados.'
    );
    expect(bulkPutSpy).not.toHaveBeenCalled();
  });

  it('[E2] ReaderView, ProjectionView y CorrectionModal renderizan sin clases rotas ni estados erróneos', () => {
    const displaySong: DisplaySong = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: [],
      isLocalOverride: false
    };

    const readerHtml = renderToStaticMarkup(
      React.createElement(ReaderView, {
        song: displaySong,
        setlistNav: {
          canPrev: false,
          canNext: true,
          onPrev: vi.fn(),
          onNext: vi.fn(),
          onReturnToSetlist: vi.fn()
        },
        onEnterProjection: vi.fn(),
        onEditSong: vi.fn(),
        onReportCorrection: vi.fn()
      })
    );
    expect(readerHtml).not.toContain('xs:inline');
    expect(readerHtml).not.toContain('Auto-Scroll');
    expect(readerHtml).not.toContain('Editar Letra');
    expect(readerHtml).not.toContain('Ver Acordes');
    expect(readerHtml).not.toContain('Ver acordes para músicos');
    expect(readerHtml).not.toContain('Autor / Artista');
    expect(readerHtml).toContain('flex-nowrap');
    expect(readerHtml).toContain('aria-label="Editar letra de la canción"');
    expect(readerHtml).toContain('Reportar cambios');
    expect(readerHtml).toContain('Proyección');
    expect(readerHtml).toContain('aria-label="Canción anterior del repertorio"');
    expect(readerHtml).toContain('>Repertorio<');
    expect(readerHtml).toContain('aria-label="Siguiente canción del repertorio"');

    const projHtml = renderToStaticMarkup(
      React.createElement(ProjectionView, {
        song: displaySong,
        onClose: vi.fn()
      })
    );
    expect(projHtml).not.toContain('1/0');
    expect(projHtml).toContain('Esta canción aún no tiene estrofas disponibles para proyectar.');

    const corrHtml = renderToStaticMarkup(
      React.createElement(CorrectionModal, {
        song: baseSong,
        isOpen: true,
        onClose: vi.fn()
      })
    );
    expect(corrHtml).toContain('Guardar Sugerencia');
  });

  it('[UX1] getSongOpeningLine y matchesSongTitleOrLyrics extraen frase inicial y buscan por título o contenido ignorando artista y tags', () => {
    const taggedSong: BaseSong = {
      ...baseSong,
      tags: ['adoracion', 'himno']
    };
    const opening = getSongOpeningLine(taggedSong.sections);
    expect(opening).toBe('Sublime gracia del Señor');

    expect(matchesSongTitleOrLyrics(taggedSong, 'sublime gracia')).toBe(true);
    expect(matchesSongTitleOrLyrics(taggedSong, 'perdido y el me hallo')).toBe(true);
    expect(matchesSongTitleOrLyrics(taggedSong, 'me hallo')).toBe(true);
    expect(matchesSongTitleOrLyrics(taggedSong, 'John Newton')).toBe(false);
    expect(matchesSongTitleOrLyrics(taggedSong, 'adoracion')).toBe(false);
  });

  it('[UX2] transposeChordProText transpone acordes preservando directivas de sección y letras', () => {
    const raw = '{verse: Verso 1}\n[G]Sublime gracia del [C]Señor\nQue a un [Em]infeliz [D]salvó';
    const transposed = transposeChordProText(raw, 2);

    expect(transposed).toContain('{verse: Verso 1}');
    expect(transposed).toContain('[A]Sublime gracia del [D]Señor');
    expect(transposed).toContain('Que a un [F#m]infeliz [E]salvó');
  });

  it('[UX3] MobileBottomNav y SongEditorModal mantienen navegación desplazable, sin Artista/Destino y pie en una fila', () => {
    const navHtml = renderToStaticMarkup(
      React.createElement(MobileBottomNav, {
        activeTab: 'catalog',
        onSelectTab: vi.fn(),
        onOpenSedeSelector: vi.fn(),
        activeSedeName: 'General'
      })
    );

    expect(navHtml).not.toContain('fixed bottom-0');
    expect(navHtml).toContain('Canciones');
    expect(navHtml).toContain('Repertorios');

    const editorHtml = renderToStaticMarkup(
      React.createElement(SongEditorModal, {
        isOpen: true,
        initialSong: baseSong,
        activeSedeId: 'sede-palestina',
        activeSedeLabel: 'Sede Palestina',
        isMusicianMode: true,
        hasLocalOverride: true,
        onClose: vi.fn(),
        onSave: vi.fn(),
        onDeleteSong: vi.fn(),
        onRestoreOverride: vi.fn()
      })
    );

    expect(editorHtml).not.toContain('Artista o Autor');
    expect(editorHtml).not.toContain('Destino:');
    expect(editorHtml).not.toContain('Modo Músico (Letra con Acordes)');
    expect(editorHtml).not.toContain('Editar: Sublime Gracia');
    expect(editorHtml).toContain('aria-label="Cerrar editor"');
    expect(editorHtml).toContain('Vista Previa');
    expect(editorHtml).toContain('Tono en esta Sede *');
    expect(editorHtml).toContain('aria-label="Bajar medio tono"');
    expect(editorHtml).toContain('aria-label="Subir medio tono"');
    expect(editorHtml).toContain('flex-nowrap');
    expect(editorHtml).toContain('Restaurar general');
    expect(editorHtml).toContain('Guardar');

    const sedeExclusiveSong: BaseSong = {
      ...baseSong,
      id: 'canto-palestina',
      sedeId: 'sede-palestina',
      syncSource: 'local'
    };
    const exclusiveEditorHtml = renderToStaticMarkup(
      React.createElement(SongEditorModal, {
        isOpen: true,
        initialSong: sedeExclusiveSong,
        activeSedeId: 'sede-palestina',
        isMusicianMode: true,
        hasLocalOverride: true,
        onClose: vi.fn(),
        onSave: vi.fn(),
        onDeleteSong: vi.fn(),
        onRestoreOverride: vi.fn()
      })
    );
    expect(exclusiveEditorHtml).not.toContain('Restaurar general');
    expect(exclusiveEditorHtml).toContain('aria-label="Eliminar canción"');
  });

  it('[UX4] isSongVisibleInSede aisla canciones exclusivas de sede y migrateLegacySedeSongs corrige canciones previas', async () => {
    const sedeOnlySong: BaseSong = {
      ...baseSong,
      id: 'cancion-prueba-palestina',
      title: 'Canción de Prueba',
      sedeId: 'sede-palestina',
      syncSource: 'local'
    };

    expect(isSongVisibleInSede(baseSong, 'general')).toBe(true);
    expect(isSongVisibleInSede(baseSong, 'sede-palestina')).toBe(true);
    expect(isSongVisibleInSede(sedeOnlySong, 'sede-palestina')).toBe(true);
    expect(isSongVisibleInSede(sedeOnlySong, 'general')).toBe(false);
    expect(isSongVisibleInSede(sedeOnlySong, 'sede-central')).toBe(false);

    const legacyOrphanSong: BaseSong = {
      ...baseSong,
      id: 'prueba-antigua',
      title: 'Prueba Antigua',
      syncSource: 'local'
    };
    const legacyOverride: SedeSongOverride = {
      id: 'prueba-antigua_sede-palestina',
      baseSongId: 'prueba-antigua',
      sedeId: 'sede-palestina',
      customKey: 'A',
      localNotes: 'Nota Palestina',
      updatedAt: '2026-11-11T10:00:00.000Z',
      syncSource: 'local'
    };

    vi.spyOn(db.songs, 'count').mockResolvedValue(1);
    vi.spyOn(db.overrides, 'count').mockResolvedValue(1);
    vi.spyOn(db.songs, 'toArray').mockResolvedValue([legacyOrphanSong]);
    vi.spyOn(db.overrides, 'toArray').mockResolvedValue([legacyOverride]);
    const putSongSpy = vi.spyOn(db.songs, 'put').mockResolvedValue('prueba-antigua');
    const deleteOverrideSpy = vi.spyOn(db.overrides, 'delete').mockResolvedValue();

    await initializeDatabase();

    expect(putSongSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'prueba-antigua',
        sedeId: 'sede-palestina',
        originalKey: 'A',
        notes: 'Nota Palestina'
      })
    );
    expect(deleteOverrideSpy).toHaveBeenCalledWith('prueba-antigua_sede-palestina');
  });

  it('[UX5] oculta indicador Online/Offline, oculta trigger superior de sede y oculta editar/crear sin sesión conservando repertorios', () => {
    // 1. Sin conexión visible ni botón superior cuando hideTriggerButton = true
    const hiddenSelectorHtml = renderToStaticMarkup(
      React.createElement(SedeSelector, {
        activeSedeId: 'sede-palestina',
        onSelectSede: vi.fn(),
        isOnline: true,
        hideTriggerButton: true,
        adminSession: null
      })
    );
    expect(hiddenSelectorHtml).toBe('');
    expect(hiddenSelectorHtml).not.toContain('Online');
    expect(hiddenSelectorHtml).not.toContain('Offline');

    const visibleSelectorHtml = renderToStaticMarkup(
      React.createElement(SedeSelector, {
        activeSedeId: 'sede-palestina',
        onSelectSede: vi.fn(),
        isOnline: false,
        hideTriggerButton: false,
        adminSession: null
      })
    );
    expect(visibleSelectorHtml).not.toContain('Online');
    expect(visibleSelectorHtml).not.toContain('Offline');
    expect(visibleSelectorHtml).not.toContain('Registrar nueva Sede');

    // 2. Sin sesión autorizada, ReaderView y MusicianView no muestran botones de edición
    expect(canSessionEditSede(null, 'sede-palestina')).toBe(false);
    expect(canSessionEditSede(null, 'general')).toBe(false);

    const displaySong: DisplaySong = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: baseSong.sections,
      isLocalOverride: false
    };

    const readerNoAuth = renderToStaticMarkup(
      React.createElement(ReaderView, {
        song: displaySong,
        onEnterProjection: vi.fn(),
        onEditSong: undefined
      })
    );
    expect(readerNoAuth).not.toContain('aria-label="Editar letra de la canción"');

    const musicianNoAuth = renderToStaticMarkup(
      React.createElement(MusicianView, {
        song: displaySong,
        onEnterProjection: vi.fn(),
        onEditFullSong: undefined
      })
    );
    expect(musicianNoAuth).not.toContain('aria-label="Editar canción"');

    // 3. Repertorios locales permanecen disponibles sin sesión
    const setlistHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong],
        activeSedeId: 'sede-palestina',
        savedSetlists: [],
        isMusicianMode: false,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );
    expect(setlistHtml).toContain('Repertorios');
    expect(setlistHtml).toContain('Nuevo');
  });

  it('[UX6] ordena y agrupa canciones alfabéticamente (con tildes y signos) y reemplaza el select de repertorios por buscador', () => {
    expect(getSongInitialLetter('¡Cuán Grande Es Él!')).toBe('C');
    expect(getSongInitialLetter('Ángel del Señor')).toBe('A');
    expect(getSongInitialLetter('10000 Razones')).toBe('#');

    const songsSample: BaseSong[] = [
      { ...baseSong, id: 's1', title: 'Sublime Gracia' },
      { ...baseSong, id: 's2', title: '¡Alabadle!' },
      { ...baseSong, id: 's3', title: 'Ángel de Luz' },
      { ...baseSong, id: 's4', title: 'Cuan Bello es el Señor' },
      { ...baseSong, id: 's5', title: '100 Razones' }
    ];

    const grouped = groupEntriesAlphabetically(songsSample, s => s.title);
    expect(grouped.map(g => g.letter)).toEqual(['A', 'C', 'S', '#']);
    expect(grouped[0].items.map(s => s.title)).toEqual(['¡Alabadle!', 'Ángel de Luz']);

    const { matches, totalMatching } = filterAndSortSongsByTitle(songsSample, 'cuan', 2);
    expect(totalMatching).toBe(1);
    expect(matches[0].id).toBe('s4');

    const { matches: limited, totalMatching: totalAll } = filterAndSortSongsByTitle(songsSample, '', 3);
    expect(totalAll).toBe(5);
    expect(limited).toHaveLength(3);

    // SetlistManager usa buscador por título y botón Agregar sin <select>
    const setlist: Setlist = {
      id: 'setlist_buscador',
      name: 'Culto Prueba',
      date: '2026-11-26',
      sedeId: 'general',
      items: [],
      createdAt: '2026-11-26T15:00:00.000Z'
    };

    const setlistHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: songsSample,
        activeSedeId: 'general',
        savedSetlists: [setlist],
        isMusicianMode: true,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );

    expect(setlistHtml).toContain('Buscar por título o parte de la letra...');
    expect(setlistHtml).toContain('aria-label="Índice alfabético de canciones"');
    expect(setlistHtml).toContain('aria-label="Ver canciones favoritas"');
    expect(setlistHtml).toContain('Cuan Bello es el Señor');
    expect(setlistHtml).toContain('¡Alabadle!');
    expect(setlistHtml).not.toContain('<select');

    const manySongs: BaseSong[] = Array.from({ length: 35 }, (_, idx) => ({
      ...baseSong,
      id: `song-${idx + 1}`,
      title: `Canto ${String(idx + 1).padStart(2, '0')}`
    }));
    const manyHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: manySongs,
        activeSedeId: 'general',
        savedSetlists: [setlist],
        isMusicianMode: false,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );
    expect(manyHtml).toContain('Pág. 1 de 2');
    expect(manyHtml).toContain('1–30 de 35');
  });

  it('[UX7] buildIndexedCatalog precalcula índice veloz, prioriza título y pagina de 30 en 30 canciones', () => {
    const bulkSongs: BaseSong[] = Array.from({ length: 75 }, (_, idx) => ({
      ...baseSong,
      id: `himno-${idx + 1}`,
      title: idx < 40 ? `Alabanza ${String(idx + 1).padStart(2, '0')}` : `Canto ${String(idx + 1).padStart(2, '0')}`,
      sections: [
        {
          id: 'v1',
          type: 'verse',
          label: 'Verso 1',
          lines: idx === 70 ? ['[G]Esta estrofa menciona misericordia eterna'] : ['[C]Letra normal de prueba']
        }
      ]
    }));

    const indexed = buildIndexedCatalog(bulkSongs, 'general', [], 'Catálogo General');
    expect(indexed).toHaveLength(75);
    expect(indexed[0].letter).toBe('A');
    expect(indexed[70].normLyrics).toContain('misericordia');

    // Filtrado sobre letra precalculada sin corchetes
    const lyricsHits = filterIndexedCatalog(indexed, 'misericordia');
    expect(lyricsHits).toHaveLength(1);
    expect(lyricsHits[0].song.id).toBe('himno-71');

    // Paginación estricta de 30 en 30 (75 canciones => 3 páginas: 30, 30, 15)
    expect(CATALOG_PAGE_SIZE).toBe(30);
    const p1 = paginateCatalogItems(indexed, 1, CATALOG_PAGE_SIZE);
    expect(p1.pageItems).toHaveLength(30);
    expect(p1.totalPages).toBe(3);
    expect(p1.startIndex).toBe(0);
    expect(p1.endIndex).toBe(30);

    const p3 = paginateCatalogItems(indexed, 3, CATALOG_PAGE_SIZE);
    expect(p3.pageItems).toHaveLength(15);
    expect(p3.currentPage).toBe(3);

    // Página donde empieza la letra 'C' (índice 40 => página 2)
    const firstCIndex = indexed.findIndex(item => item.letter === 'C');
    expect(Math.floor(firstCIndex / CATALOG_PAGE_SIZE) + 1).toBe(2);
  });

  it('[UX8-iOS] ConfirmDialogModal renderiza diálogos seguros sin confirm/alert y ProjectionView soporta Safari iOS sin Fullscreen API', () => {
    const confirmHtml = renderToStaticMarkup(
      React.createElement(ConfirmDialogModal, {
        isOpen: true,
        title: 'Eliminar repertorio',
        message: '¿Eliminar "Culto Domingo" de este dispositivo?',
        confirmLabel: 'Eliminar',
        variant: 'danger',
        onCancel: vi.fn(),
        onConfirm: vi.fn()
      })
    );
    expect(confirmHtml).toContain('role="dialog"');
    expect(confirmHtml).toContain('Eliminar repertorio');
    expect(confirmHtml).toContain('Cancelar');
    expect(confirmHtml).toContain('Eliminar');

    // ProjectionView en entorno iOS/SSR donde document.documentElement.requestFullscreen no existe
    const projectionHtml = renderToStaticMarkup(
      React.createElement(ProjectionView, {
        song: {
          id: baseSong.id,
          title: baseSong.title,
          key: baseSong.originalKey,
          sections: baseSong.sections,
          isLocalOverride: false
        },
        onClose: vi.fn()
      })
    );
    expect(projectionHtml).toContain('h-[100dvh]');
    expect(projectionHtml).not.toContain('title="Pantalla Completa"');
  });

  it('[UX9-Favoritos] ReaderView, MusicianView y ConfirmDialogModal muestran estrella y diálogo de favoritos', () => {
    const sampleDisplay = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: baseSong.sections,
      isLocalOverride: false
    };

    const readerUnfav = renderToStaticMarkup(
      React.createElement(ReaderView, {
        song: sampleDisplay,
        isFavorite: false,
        onToggleFavorite: vi.fn(),
        onEnterProjection: vi.fn()
      })
    );
    expect(readerUnfav).toContain('aria-label="Agregar a favoritos"');
    expect(readerUnfav).not.toContain('fill-amber-400');

    const musicianFav = renderToStaticMarkup(
      React.createElement(MusicianView, {
        song: sampleDisplay,
        isFavorite: true,
        onToggleFavorite: vi.fn(),
        onEnterProjection: vi.fn()
      })
    );
    expect(musicianFav).toContain('aria-label="Quitar de favoritos"');
    expect(musicianFav).toContain('fill-amber-400');

    const favDialogHtml = renderToStaticMarkup(
      React.createElement(ConfirmDialogModal, {
        isOpen: true,
        title: 'Agregar canción a favoritos',
        message: '¿Agregar "Sublime Gracia" a tus canciones favoritas en este dispositivo?',
        confirmLabel: 'Aceptar',
        cancelLabel: 'Cancelar',
        variant: 'favorite',
        onCancel: vi.fn(),
        onConfirm: vi.fn()
      })
    );
    expect(favDialogHtml).toContain('Agregar canción a favoritos');
    expect(favDialogHtml).toContain('Aceptar');
    expect(favDialogHtml).toContain('Cancelar');
  });

  it('[UX10-Repertorios] SetlistManager soporta Compartir Imagen, notas desplazables, tarjetas de 2 filas sin ampliar y buscador con favoritas + A-Z', () => {
    const secondSong: BaseSong = {
      ...baseSong,
      id: 'song-2',
      title: 'Alabaré',
      originalKey: 'C'
    };

    const mixedSetlist: Setlist = {
      id: 'setlist_ux10',
      name: 'Culto Domingo',
      date: '2026-12-01',
      sedeId: 'general',
      items: [
        { type: 'song', songId: baseSong.id, key: 'G', order: 1 },
        { type: 'note', songId: NOTE_SETLIST_SONG_ID, key: '', order: 2, notes: 'Oración de apertura' },
        { type: 'song', songId: secondSong.id, key: 'C', order: 3 }
      ],
      createdAt: '2026-12-01T10:00:00.000Z'
    };

    const html = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong, secondSong],
        activeSedeId: 'general',
        savedSetlists: [mixedSetlist],
        isMusicianMode: true,
        favoriteIds: new Set([baseSong.id]),
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );

    // 1. Botón Compartir Imagen presente junto a Copiar Enlace y WhatsApp
    expect(html).toContain('Copiar Enlace');
    expect(html).toContain('Compartir Imagen');
    expect(html).toContain('Compartir por WhatsApp');

    // 2. Barra de selección de tono previa eliminada
    expect(html).not.toContain('Seleccionada:');
    expect(html).not.toContain('placeholder="Tono"');

    // 3. Buscador idéntico al de Canciones con Estrella de Favoritas a la izquierda de A y barra A-Z
    expect(html).toContain('Buscar por título o parte de la letra...');
    expect(html).toContain('Ver favoritas (1)');

    // 4. Tarjetas en 2 filas sin ExternalLink; notas sin etiqueta "Nota", sin numeración y con icono Editar nota
    expect(html).not.toContain('lucide-external-link');
    expect(html).not.toContain('>Nota<');
    expect(html).toContain('Oración de apertura');
    expect(html).toContain('Agregar Nota al Culto');
    expect(html).toContain('aria-label="Editar nota"');
    expect(html).toContain('aria-label="Subir en el orden"');
    expect(html).toContain('aria-label="Bajar en el orden"');
    expect(html).toContain('aria-label="Eliminar del repertorio"');
    // Solo las canciones se numeran (1 y 2), la nota intermedia no ocupa número
    expect(html).toContain('Orden del Servicio (2 canciones, 1 nota)');
    const songBadgePrefix = 'rounded-full bg-slate-900 text-xs font-bold text-slate-400 shrink-0">';
    expect(html).toContain(`${songBadgePrefix}1</span>`);
    expect(html).toContain(`${songBadgePrefix}2</span>`);
    expect(html).not.toContain(`${songBadgePrefix}3</span>`);

    // 5. Filas de imagen incluyen tono incluso en Modo Lector y numeran solo canciones
    const imageRowsReaderMode = buildSetlistImageRows({
      setlist: mixedSetlist,
      songs: [baseSong, secondSong],
      isMusicianMode: false
    });
    expect(imageRowsReaderMode).toEqual([
      { kind: 'song', songNumber: 1, text: 'Sublime Gracia', keyLabel: 'G' },
      { kind: 'note', text: 'Oración de apertura' },
      { kind: 'song', songNumber: 2, text: 'Alabaré', keyLabel: 'C' }
    ]);

    // 6. Roundtrip de URL preserva notas y salto de notas en navegación < / >
    const compressed = compressSetlist(mixedSetlist);
    const decompressed = decompressSetlist(compressed);
    expect(decompressed).not.toBeNull();
    expect(decompressed!.items).toHaveLength(3);
    expect(isSetlistNoteItem(decompressed!.items[1])).toBe(true);
    expect(decompressed!.items[1].notes).toBe('Oración de apertura');

    expect(findAdjacentSongIndexInSetlist(mixedSetlist.items, 0, 1)).toBe(2);
    expect(findAdjacentSongIndexInSetlist(mixedSetlist.items, 2, -1)).toBe(0);
    expect(findAdjacentSongIndexInSetlist(mixedSetlist.items, 0, -1)).toBe(-1);
  });

  it('[V1-Versiones] ediciones de título y tono en una sede se reflejan en Cancionero, Repertorios e Imagen, y se ocultan en General', () => {
    const palOverride: SedeSongOverride = {
      id: 'sublime-gracia_sede-palestina',
      baseSongId: baseSong.id,
      sedeId: 'sede-palestina',
      customTitle: 'Águila Renovada (Palestina)',
      customKey: 'D',
      updatedAt: '2026-12-01T12:00:00.000Z',
      syncSource: 'local'
    };

    // 1. buildIndexedCatalog ordena, agrupa por letra e indexa el título editado en la sede
    const palCatalog = buildIndexedCatalog([baseSong], 'sede-palestina', [palOverride], 'Sede Palestina');
    expect(palCatalog).toHaveLength(1);
    expect(palCatalog[0].resolvedItem.title).toBe('Águila Renovada (Palestina)');
    expect(palCatalog[0].resolvedItem.key).toBe('D');
    expect(palCatalog[0].letter).toBe('A');

    // En 'general' ningún cambio de sede es visible
    const genCatalog = buildIndexedCatalog([baseSong], 'general', [palOverride], 'Catálogo General');
    expect(genCatalog).toHaveLength(1);
    expect(genCatalog[0].resolvedItem.title).toBe('Sublime Gracia');
    expect(genCatalog[0].resolvedItem.key).toBe('G');
    expect(genCatalog[0].letter).toBe('S');

    // 2. Setlist creado previamente en 'general' con tono congelado 'G' usa versión viva de la sede activa
    const legacySetlist: Setlist = {
      id: 'setlist_versiones',
      name: 'Culto Prueba Versiones',
      date: '2026-12-01',
      sedeId: 'general',
      items: [{ type: 'song', songId: baseSong.id, key: 'G', order: 1 }],
      createdAt: '2026-12-01T11:00:00.000Z'
    };

    const palHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong],
        overrides: [palOverride],
        activeSedeId: 'sede-palestina',
        savedSetlists: [legacySetlist],
        isMusicianMode: true,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );
    expect(palHtml).toContain('Águila Renovada (Palestina)');
    expect(palHtml).toContain('>D<');
    expect(palHtml).not.toContain('Sublime Gracia');

    // Al volver a 'general', aunque el repertorio fuera de Palestina, no se muestran cambios de Palestina
    const setlistFromPal: Setlist = { ...legacySetlist, sedeId: 'sede-palestina' };
    const genHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong],
        overrides: [palOverride],
        activeSedeId: 'general',
        savedSetlists: [setlistFromPal],
        isMusicianMode: true,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );
    expect(genHtml).toContain('Sublime Gracia');
    expect(genHtml).toContain('>G<');
    expect(genHtml).not.toContain('Águila Renovada (Palestina)');

    // 3. Imagen PNG prioriza la versión y tono resueltos de la sede activa sobre el item.key antiguo
    const palImageRows = buildSetlistImageRows({
      setlist: legacySetlist,
      songs: [baseSong],
      overrides: [palOverride],
      targetSedeId: 'sede-palestina'
    });
    expect(palImageRows).toEqual([
      { kind: 'song', songNumber: 1, text: 'Águila Renovada (Palestina)', keyLabel: 'D' }
    ]);

    const genImageRows = buildSetlistImageRows({
      setlist: setlistFromPal,
      songs: [baseSong],
      overrides: [palOverride],
      targetSedeId: 'general'
    });
    expect(genImageRows).toEqual([
      { kind: 'song', songNumber: 1, text: 'Sublime Gracia', keyLabel: 'G' }
    ]);
  });

  it('[V2-Compartir] ReaderView y MusicianView muestran Compartir solo con onShareSong y MusicianView ya no tiene el boton de luna', () => {
    const sample = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: baseSong.sections,
      isLocalOverride: false
    };

    const readerWith = renderToStaticMarkup(
      React.createElement(ReaderView, { song: sample, onShareSong: vi.fn(), onEnterProjection: vi.fn() })
    );
    const readerWithout = renderToStaticMarkup(
      React.createElement(ReaderView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(readerWith).toContain('aria-label="Copiar enlace de la canción"');
    expect(readerWithout).not.toContain('aria-label="Copiar enlace de la canción"');

    const musicianWith = renderToStaticMarkup(
      React.createElement(MusicianView, { song: sample, onShareSong: vi.fn(), onEnterProjection: vi.fn() })
    );
    const musicianWithout = renderToStaticMarkup(
      React.createElement(MusicianView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(musicianWith).toContain('aria-label="Copiar enlace de la canción"');
    expect(musicianWithout).not.toContain('aria-label="Copiar enlace de la canción"');
    expect(musicianWith).not.toContain('Evitar que la pantalla se apague');
    expect(musicianWith).not.toContain('lucide-moon');
  });

  it('[V3-SpotifyUI] listas de canciones no renderizan avatar circular y las vistas aplican halo ambiental y cajas con contraste', () => {
    const sample = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: [
        { id: 'v1', type: 'verse' as const, label: 'Verso 1', lines: ['[G]Sublime gracia'] },
        { id: 'c1', type: 'chorus' as const, label: 'Coro', lines: ['[C]Alabadle'] }
      ],
      isLocalOverride: false
    };

    const readerHtml = renderToStaticMarkup(
      React.createElement(ReaderView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(readerHtml).toContain('from-[#1db954]/[0.16]');
    expect(readerHtml).toContain('bg-[#1a1d21]/95');
    expect(readerHtml).toContain('bg-[#1e2421]');

    const musicianHtml = renderToStaticMarkup(
      React.createElement(MusicianView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(musicianHtml).toContain('from-[#1db954]/[0.16]');
    expect(musicianHtml).toContain('bg-[#1a1d21]/95');
    expect(musicianHtml).toContain('bg-[#1e2421]');

    const setlistHtml = renderToStaticMarkup(
      React.createElement(SetlistManager, {
        songs: [baseSong],
        activeSedeId: 'general',
        savedSetlists: [],
        isMusicianMode: false,
        onSelectSong: vi.fn(),
        onSetlistsUpdated: vi.fn()
      })
    );
    expect(setlistHtml).not.toContain('w-7 h-7 rounded-full');
  });

  it('[V4-NavegacionYFuente] persiste tamaños de fuente ampliados (3xl/4xl), ubicación de navegación y modal de salida', () => {
    expect(FONT_SIZE_STEPS).toEqual(['sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl']);
    expect(stepFontSize('2xl', 1)).toBe('3xl');
    expect(stepFontSize('3xl', 1)).toBe('4xl');
    expect(stepFontSize('4xl', 1)).toBe('4xl');
    expect(stepFontSize('sm', -1)).toBe('sm');

    expect(loadSavedFontSize(READER_FONT_SIZE_KEY)).toBe('base');
    saveFontSize(READER_FONT_SIZE_KEY, '4xl');
    saveFontSize(MUSICIAN_FONT_SIZE_KEY, '3xl');
    expect(loadSavedFontSize(READER_FONT_SIZE_KEY)).toBe('4xl');
    expect(loadSavedFontSize(MUSICIAN_FONT_SIZE_KEY)).toBe('3xl');

    localStorage.setItem(READER_FONT_SIZE_KEY, 'gigante');
    expect(loadSavedFontSize(READER_FONT_SIZE_KEY)).toBe('base');

    saveFontSize(READER_FONT_SIZE_KEY, '4xl');
    saveFontSize(MUSICIAN_FONT_SIZE_KEY, '4xl');

    const sample = {
      id: baseSong.id,
      title: baseSong.title,
      key: baseSong.originalKey,
      sections: [{ id: 'v1', type: 'verse' as const, label: 'Verso 1', lines: ['[G]Sublime gracia'] }],
      isLocalOverride: false
    };

    const readerHtml = renderToStaticMarkup(
      React.createElement(ReaderView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(readerHtml).toContain('text-5xl sm:text-6xl');

    const musicianHtml = renderToStaticMarkup(
      React.createElement(MusicianView, { song: sample, onEnterProjection: vi.fn() })
    );
    expect(musicianHtml).toContain('text-3xl sm:text-4xl');
    expect(musicianHtml).toContain('text-2xl sm:text-3xl');

    saveNavState({
      activeTab: 'setlists',
      selectedSongId: 'alabare',
      isExplicitSongSelection: true,
      mobileView: 'detail',
      selectedSetlistId: 'culto-domingo',
      setlistNavContext: { setlistId: 'culto-domingo', itemIndex: 2 }
    });
    expect(loadSavedNavState()).toEqual({
      activeTab: 'setlists',
      selectedSongId: 'alabare',
      isExplicitSongSelection: true,
      mobileView: 'detail',
      selectedSetlistId: 'culto-domingo',
      setlistNavContext: { setlistId: 'culto-domingo', itemIndex: 2 }
    });

    const sanitized = sanitizeNavState({
      activeTab: 'otra' as 'catalog',
      selectedSongId: '   ',
      mobileView: 'invalido' as 'list',
      setlistNavContext: { setlistId: 'x', itemIndex: -1 }
    });
    expect(sanitized).toEqual({});

    const exitModalHtml = renderToStaticMarkup(
      React.createElement(ConfirmDialogModal, {
        isOpen: true,
        title: '¿Salir de IPUC Lyrics?',
        message: '¿Deseas salir de la aplicación o continuar aquí?',
        confirmLabel: 'Salir',
        cancelLabel: 'Continuar aquí',
        variant: 'exit',
        onConfirm: vi.fn(),
        onCancel: vi.fn()
      })
    );
    expect(exitModalHtml).toContain('¿Salir de IPUC Lyrics?');
    expect(exitModalHtml).toContain('Continuar aquí');
    expect(exitModalHtml).toContain('bg-[#1db954]');
  });

  it('[V5-BackExitGuard] intercepta todo retroceso a raíz (__appLyricsGuard, null, {}) y exige confirmación explícita para salir', () => {
    const replaceState = vi.fn();
    const pushState = vi.fn();
    const navSnapshot = {
      activeTab: 'catalog' as const,
      selectedSongId: 'sublime-gracia',
      isExplicitSongSelection: false,
      mobileView: 'list' as const,
      selectedSetlistId: null,
      setlistNavContext: null
    };

    const armed = pushHistoryGuardPair('/canciones', navSnapshot, { replaceState, pushState });
    expect(armed).toBe(true);
    expect(replaceState).toHaveBeenCalledWith({ __appLyricsGuard: true }, '', '/canciones');
    expect(pushState).toHaveBeenCalledWith(
      { __appLyricsNav: true, nav: navSnapshot },
      '',
      '/canciones'
    );

    // 1. Cualquier caída a raíz (guard, null o estado vacío) debe disparar prompt_exit
    for (const rootState of [{ __appLyricsGuard: true }, null, {}]) {
      expect(
        resolvePopStateNavigation({
          ignoreNextPopstate: false,
          isExitingApp: false,
          showExitConfirm: false,
          openOverlay: null,
          eventState: rootState
        })
      ).toEqual({ kind: 'prompt_exit' });
    }

    // 2. Repetir Atrás con el modal ya abierto mantiene el diálogo (nunca saca sin confirmar)
    expect(
      resolvePopStateNavigation({
        ignoreNextPopstate: false,
        isExitingApp: false,
        showExitConfirm: true,
        openOverlay: null,
        eventState: null
      })
    ).toEqual({ kind: 'keep_exit_modal' });

    // 3. Si hay overlay activo, lo cierra primero antes que historial o salida
    expect(
      resolvePopStateNavigation({
        ignoreNextPopstate: false,
        isExitingApp: false,
        showExitConfirm: false,
        openOverlay: 'isProjectionMode',
        eventState: { __appLyricsGuard: true }
      })
    ).toEqual({ kind: 'close_overlay', overlay: 'isProjectionMode' });

    // 4. Si hay entrada interna __appLyricsNav válida, restaura navegación
    expect(
      resolvePopStateNavigation({
        ignoreNextPopstate: false,
        isExitingApp: false,
        showExitConfirm: false,
        openOverlay: null,
        eventState: {
          __appLyricsNav: true,
          nav: { activeTab: 'catalog', selectedSongId: 'alabare', mobileView: 'detail' }
        }
      })
    ).toEqual({
      kind: 'restore_nav',
      nav: { activeTab: 'catalog', selectedSongId: 'alabare', mobileView: 'detail' }
    });

    // 5. Una vez el usuario confirma Salir (isExitingApp=true), deja salir sin bloquear
    expect(
      resolvePopStateNavigation({
        ignoreNextPopstate: false,
        isExitingApp: true,
        showExitConfirm: false,
        openOverlay: null,
        eventState: { __appLyricsGuard: true }
      })
    ).toEqual({ kind: 'ignore' });

    // 6. Detección de navigator.userActivation para evitar intervención de Chrome Android
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });
    expect(hasBrowserUserActivation()).toBe(false);
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    expect(hasBrowserUserActivation()).toBe(true);
  });

  it('[V6-FullscreenVertical] activa fullscreen directo Android/iOS, elimina Blackout y usa navegación vertical', () => {
    const reqAndroid = vi.fn().mockResolvedValue(undefined);
    const exitAndroid = vi.fn().mockResolvedValue(undefined);
    expect(
      requestAppFullscreen({
        fullscreenElement: null,
        documentElement: { requestFullscreen: reqAndroid }
      })
    ).toBe(true);
    expect(reqAndroid).toHaveBeenCalledWith({ navigationUI: 'hide' });

    const reqWebkit = vi.fn();
    const exitWebkit = vi.fn();
    expect(
      requestAppFullscreen({
        webkitFullscreenElement: null,
        documentElement: { webkitRequestFullscreen: reqWebkit }
      })
    ).toBe(true);
    expect(reqWebkit).toHaveBeenCalledTimes(1);

    // Safari iOS sin Fullscreen API devuelve false sin lanzar errores
    expect(
      requestAppFullscreen({
        documentElement: {}
      })
    ).toBe(false);

    exitAppFullscreen({
      fullscreenElement: {} as Element,
      exitFullscreen: exitAndroid
    });
    expect(exitAndroid).toHaveBeenCalledTimes(1);

    exitAppFullscreen({
      webkitFullscreenElement: {} as Element,
      webkitExitFullscreen: exitWebkit
    });
    expect(exitWebkit).toHaveBeenCalledTimes(1);

    // Swipe vertical (arriba = siguiente, abajo = anterior; horizontal o corto = null)
    expect(resolveProjectionSwipeDirection(5, 80)).toBe('next');
    expect(resolveProjectionSwipeDirection(10, -75)).toBe('prev');
    expect(resolveProjectionSwipeDirection(90, 20)).toBeNull();
    expect(resolveProjectionSwipeDirection(0, 15)).toBeNull();

    const projectionHtml = renderToStaticMarkup(
      React.createElement(ProjectionView, {
        song: {
          id: baseSong.id,
          title: baseSong.title,
          key: baseSong.originalKey,
          sections: [
            { id: 'v1', type: 'verse', label: 'Verso 1', lines: ['[G]Sublime gracia'] },
            { id: 'c1', type: 'chorus', label: 'Coro', lines: ['[C]Alabadle'] }
          ],
          isLocalOverride: false
        },
        setlistNav: {
          canPrev: true,
          canNext: true,
          onPrev: vi.fn(),
          onNext: vi.fn(),
          onReturnToSetlist: vi.fn()
        },
        onClose: vi.fn()
      })
    );

    expect(projectionHtml).not.toContain('Blackout');
    expect(projectionHtml).not.toContain('Pantalla en negro');
    expect(projectionHtml).not.toContain('title="Pantalla Completa"');
    expect(projectionHtml).not.toContain('1/2 • Verso 1');
    expect(projectionHtml).toContain('aria-label="Canción anterior del repertorio"');
    expect(projectionHtml).toContain('>Repertorio<');
    expect(projectionHtml).toContain('aria-label="Siguiente canción del repertorio"');
    expect(projectionHtml).toContain('touch-none');
    expect(projectionHtml).toContain('Tocar arriba para retroceder');
    expect(projectionHtml).toContain('Tocar abajo para avanzar');
    expect(projectionHtml).toContain('aria-label="Estrofa anterior"');
    expect(projectionHtml).toContain('aria-label="Siguiente estrofa"');
    expect(projectionHtml).toContain('lucide-chevron-up');
    expect(projectionHtml).toContain('lucide-chevron-down');
  });

  it('[V7-PWAInstall] botón discreto Instalar solo aparece cuando aplica y detecta modo standalone y Brave Android', async () => {
    expect(canShowInstallPromptButton(true, false, false)).toBe(true);
    expect(canShowInstallPromptButton(false, false, false)).toBe(false);
    expect(canShowInstallPromptButton(true, true, false)).toBe(false);
    expect(canShowInstallPromptButton(true, false, true)).toBe(false);

    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockReturnValue({ matches: true })
    });
    expect(isAppStandalone()).toBe(true);

    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockReturnValue({ matches: false })
    });
    vi.stubGlobal('navigator', { standalone: false });
    expect(isAppStandalone()).toBe(false);

    vi.stubGlobal('navigator', { standalone: true });
    expect(isAppStandalone()).toBe(true);

    expect(isAndroidUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(true);
    expect(isAndroidUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);

    expect(
      await detectBraveAndroid({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
        brave: { isBrave: async () => true }
      })
    ).toBe(true);
    expect(
      await detectBraveAndroid({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)'
      })
    ).toBe(false);
    expect(
      await detectBraveAndroid({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        brave: { isBrave: async () => true }
      })
    ).toBe(false);

    // Detección iOS / iPadOS y guía visual para Safari y Chrome iOS
    const iphoneSafariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    const iphoneChromeUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1';
    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

    expect(isIosDevice(iphoneSafariUa, 'iPhone', 5)).toBe(true);
    expect(isIosDevice(iphoneChromeUa, 'iPhone', 5)).toBe(true);
    expect(isIosDevice(ipadDesktopUa, 'MacIntel', 5)).toBe(true);
    expect(isIosDevice(ipadDesktopUa, 'MacIntel', 0)).toBe(false);
    expect(isIosDevice('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe(false);

    expect(detectIosBrowser(iphoneSafariUa)).toBe('safari');
    expect(detectIosBrowser(iphoneChromeUa)).toBe('chrome');
    expect(canShowInstallPromptButton(false, false, false, true)).toBe(true);
    expect(canShowInstallPromptButton(false, true, false, true)).toBe(false);

    const safariGuideHtml = renderToStaticMarkup(
      React.createElement(IosInstallGuideModal, {
        isOpen: true,
        browser: 'safari',
        onClose: vi.fn()
      })
    );
    expect(safariGuideHtml).toContain('Instalar en iPhone / iPad');
    expect(safariGuideHtml).toContain('barra inferior de Safari');
    expect(safariGuideHtml).toContain('Agregar a inicio');

    const chromeGuideHtml = renderToStaticMarkup(
      React.createElement(IosInstallGuideModal, {
        isOpen: true,
        browser: 'chrome',
        onClose: vi.fn()
      })
    );
    expect(chromeGuideHtml).toContain('arriba a la derecha');
    expect(chromeGuideHtml).toContain('Chrome iOS');
  });

  it('[SEARCH-SNIPPET] getSearchPreviewSnippet y SongSearchPreview muestran la frase coincidente con resaltado sutil', () => {
    const sections = [
      {
        id: 'sec-v1',
        type: 'verse' as const,
        label: 'Verso 1',
        lines: ['[G]Primera línea de apertura', '[C]Segunda línea sin coincidencia']
      },
      {
        id: 'sec-c1',
        type: 'chorus' as const,
        label: 'Coro',
        lines: [
          'Porque grande es tu [D]fidelidad Señor',
          'En todo tiempo y en todo lugar nos sostendrá tu Espíritu Santo hoy'
        ]
      }
    ];

    // 1. Sin búsqueda o consulta menor a 2 caracteres -> conserva primera frase sin resaltado
    expect(getSearchPreviewSnippet(sections, '', 'Primera línea de apertura')).toEqual({
      before: 'Primera línea de apertura',
      match: '',
      after: '',
      isLyricsMatch: false
    });
    expect(getSearchPreviewSnippet(sections, 'f', 'Primera línea de apertura')).toEqual({
      before: 'Primera línea de apertura',
      match: '',
      after: '',
      isLyricsMatch: false
    });

    // 2. Búsqueda con tildes/mayúsculas diferentes y acordes ChordPro intercalados
    const accentMatch = getSearchPreviewSnippet(sections, 'fidelidad senor', 'Primera línea de apertura');
    expect(accentMatch.isLyricsMatch).toBe(true);
    expect(accentMatch.before).toBe('Porque grande es tu ');
    expect(accentMatch.match).toBe('fidelidad Señor');
    expect(accentMatch.after).toBe('');

    // 3. Línea larga con coincidencia lejana -> recorta inicio con elipsis para visibilidad en móvil
    const longLineMatch = getSearchPreviewSnippet(sections, 'espiritu santo', 'Primera línea de apertura');
    expect(longLineMatch.isLyricsMatch).toBe(true);
    expect(longLineMatch.before.startsWith('…')).toBe(true);
    expect(longLineMatch.match).toBe('Espíritu Santo');
    expect(longLineMatch.after).toBe(' hoy');

    // 4. Frase que cruza salto de línea entre dos renglones consecutivos
    const crossLineMatch = getSearchPreviewSnippet(sections, 'senor en todo', 'Primera línea de apertura');
    expect(crossLineMatch.isLyricsMatch).toBe(true);
    expect(crossLineMatch.match).toBe('Señor En todo');

    // 5. Coincidencia exclusiva en el título (no está en letra) -> mantiene fallback original
    const titleOnlyFallback = getSearchPreviewSnippet(sections, 'titulo inexistente', 'Primera línea de apertura');
    expect(titleOnlyFallback).toEqual({
      before: 'Primera línea de apertura',
      match: '',
      after: '',
      isLyricsMatch: false
    });

    // 6. Componente SongSearchPreview renderiza tramo resaltado sutilmente
    const previewHtml = renderToStaticMarkup(
      React.createElement(SongSearchPreview, {
        sections,
        query: 'espiritu santo',
        fallbackText: 'Primera línea de apertura',
        className: 'text-xs text-[#b3b3b3] truncate mt-0.5'
      })
    );
    expect(previewHtml).toContain('text-neutral-100 font-medium bg-[#1db954]/15');
    expect(previewHtml).toContain('Espíritu Santo');
  });
});
