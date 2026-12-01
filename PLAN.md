# Plan de Desarrollo Técnico — Corrección Integral del Sistema de Versiones por Sede y Optimización de Rendimiento

## 1. Objetivo Técnico

Corregir de raíz las inconsistencias del sistema de versiones por sede (**overrides** y canciones exclusivas) en todas las vistas de la aplicación y eliminar los bloqueos de 1 a 2 segundos al cambiar entre vistas (`Cancionero` ↔ `Repertorios` y lista ↔ detalle), manteniendo 100% intacta la arquitectura offline-first a costo \$0.

### Diagnóstico de Fallos en el Sistema de Versiones
1. **Títulos editados ignorados en catálogos e índices (`App.tsx`, `SetlistManager.tsx`, `songEditorHelper.ts`):**
   - `App.tsx` (línea 699) y `SetlistManager.tsx` (línea 857) renderizan `{song.title}` (el título base general) en vez de `{resolvedItem.title}` (el título resuelto de la sede activa).
   - `buildIndexedCatalog` ordena por `song.title` *antes* de resolver el override y calcula `letter` sobre `song.title` en lugar de `resolvedItem.title`; además `App.tsx` (línea 312) y `SetlistManager.tsx` (línea 187) agrupan alfabéticamente usando `item.song.title`.
   - En consecuencia, al renombrar una canción en una sede (ej. *Sede Palestina*), seguía apareciendo el título original y bajo la letra original tanto en **Cancionero** como en **Repertorios**.
2. **Tono congelado y contexto de sede desalineado en Repertorios (`SetlistManager.tsx`, `App.tsx`, `setlistImageService.ts`):**
   - Cada tarjeta en `Orden del Servicio` (`SetlistManager.tsx:697`) imprime el campo estático `item.key` guardado al momento de agregar la canción en lugar del tono vivo resuelto para la sede (`resolved?.key || item.key`), y `setlistImageService.ts:44` también priorizaba `item.key` antes que `resolved?.key`.
   - Al abrir una canción desde **Repertorios** (`SetlistManager.tsx:675` y `App.tsx:374/933`), se enviaba ese `item.key` antiguo como `expectedKey` (`selectedItemKey`). En `MusicianView.tsx:63`, `getSemitoneDifference(song.key, expectedKey)` transponía a la fuerza el tono recién editado de vuelta al tono anterior guardado en el repertorio.
   - Adicionalmente, `SetlistManager` (`líneas 138, 675, 681`) y `App.tsx` (`línea 344` vía `songContextSedeId`) resolvían las canciones del repertorio usando `currentSetlist.sedeId` en vez de la sede seleccionada globalmente (`activeSedeId`). Eso causaba que un repertorio creado en `general` no reflejara los cambios de *Palestina* al seleccionar *Palestina*, y que un repertorio creado en *Palestina* siguiera mostrando versiones de *Palestina* al cambiar a `general`.
3. **Pérdida silenciosa de versiones recién editadas ante cachés de GitHub (`gitSyncService.ts`):**
   - Al guardar un override o canción de sede con conexión, `markLocalRecordAsSynced` cambia inmediatamente `syncSource` a `'remote'`. Si minutos/segundos después se ejecuta `syncSedeFromGitHub` (al volver a la app por `visibilitychange` o cambiar de sede) y `/api/sync` o `raw.githubusercontent.com` sirve un `overrides.json` / `local_songs.json` todavía cacheado sin ese nuevo registro, el bloque de poda (`pruningScopeFilter` en `mergeRemoteRecords`, líneas 126–140) lo interpreta como borrado remoto y lo elimina de IndexedDB.

### Diagnóstico de Problemas de Rendimiento (Congelamiento 1–2s al cambiar de vista)
1. **Re-indexación síncrona redundante al cambiar de pestaña (`App.tsx:916` + `SetlistManager.tsx:142`):**
   - Cambiar de `Cancionero` a `Repertorios` desmonta y vuelve a montar `<SetlistManager />`, descartando sus `useMemo` y obligando a ejecutar `buildIndexedCatalog` completo en el hilo principal sobre todo el catálogo.
2. **Instanciación masiva en ordenamientos (`songEditorHelper.ts:178`):**
   - `compareSongTitlesEs` llama `cleanA.localeCompare(cleanB, 'es', { sensitivity: 'base' })`, creando un nuevo objeto ICU `Intl.Collator` en cada comparación del `.sort()` (`O(N log N)` veces por renderizado del índice), lo cual cuesta ~400–1200 ms en móviles/WebKit iOS.
3. **Doble pasada Regex de ChordPro por canción (`songEditorHelper.ts:283-295`):**
   - `buildIndexedCatalog` recorre todas las secciones con `getCleanLyrics` para `normLyrics` y vuelve a recorrerlas dentro de `getSongOpeningLine`, aplicando `.replace(/\[[^\]]+\]/g, '')` incluso en líneas sin acordes.
4. **Cálculos costosos sin memoizar por render (`App.tsx`, `SetlistManager.tsx`):**
   - `SetlistManager.tsx:356-357` ejecuta `LZString.compressToEncodedURIComponent` en cada render (incluso tecleando en búsqueda o notas), y `songs.find(...)` (`O(N)`) por cada fila del repertorio.
   - `App.tsx:348-361` filtra `effectiveSongs` y ejecuta `resolveSongForDisplay` (con `transposeSections`) sin `useMemo`.
   - `App.tsx:916` destruye y reconstruye completamente el DOM de `Cancionero` ↔ `Repertorios` en cada cambio de pestaña.

---

## 2. Pseudocódigo y Flujo Lógico

### A. Regla Única de Sede Activa en Todas las Vistas (`App.tsx`, `SetlistManager.tsx`, `setlistImageService.ts`)
```text
Principio rector:
  activeSedeId seleccionada en la app gobierna la resolución de canciones en:
    1) Cancionero (lista + búsqueda + detalle Lector/Músico + Proyección + Editor)
    2) Repertorios (tarjetas del servicio + buscador + imagen PNG + apertura al detalle)
  Si activeSedeId === 'general':
    resolveSongForDisplay(song, 'general', overrides) retorna siempre la versión base pura
    e isSongVisibleInSede oculta canciones exclusivas de sedes.

En SetlistManager.tsx:
  effectiveListSedeId = activeSedeId   // (en lugar de currentSetlist.sedeId)
  Construir mapas memoizados:
    songsById = new Map(songs.map(s => [s.id, s]))
    sedeOverridesList = activeSedeId !== 'general' ? overrides.filter(o => o.sedeId === activeSedeId) : []
    overridesBySongId = new Map(sedeOverridesList.map(o => [o.baseSongId, o]))

  Al renderizar cada item de currentSetlist.items:
    song = songsById.get(item.songId)
    override = overridesBySongId.get(item.songId)
    resolved = song ? resolveSongForDisplay(song, activeSedeId, override ? [override] : [], { sedeLabel }) : null
    displayTitle = resolved?.title || song?.title || item.songId
    liveKey = resolved?.key || item.key
    // En tarjeta inferior: mostrar liveKey
    // Al tocar el título: onSelectSong(item.songId, activeSedeId, liveKey, { setlistId, itemIndex })

En setlistImageService.ts:
  Aceptar sedeIdOverride opcional o respetar (activeSedeId || setlist.sedeId || 'general').
  Para cada canción del repertorio:
    resolved = resolveSongForDisplay(baseSong, targetSedeId, overrides)
    keyLabel = (resolved?.key || item.key || baseSong?.originalKey || '').trim()
    // resolved.key tiene prioridad sobre item.key congelado

En App.tsx:
  effectiveSedeId = activeSedeId   // Fuente única alineada con la sede seleccionada
  En onSelectSong y navigateToSetlistIndex:
    No forzar selectedItemKey con item.key cuando la canción existe localmente (su tono resuelto ya vive en activeDisplaySong.key); usar selectedItemKey = null (o solo cuando !foundSelectedSong).
  En onSave de SongEditorModal:
    Cuando se guarda una canción o override (savedSong.id), si hay repertorios locales cuyo item.songId === savedSong.id y setlist.sedeId === effectiveSedeId (o general si corresponde), actualizar item.key al nuevo tono guardado para mantener consistencia incluso si luego se exporta el enlace.
```

### B. Títulos, Orden y Letras por Sede en el Catálogo Indexado (`songEditorHelper.ts`, `App.tsx`, `SetlistManager.tsx`)
```text
Singleton colador de ordenamiento alfabético en español:
  const ES_TITLE_COLLATOR = new Intl.Collator('es', { sensitivity: 'base' })

  función compareSongTitlesEs(titleA, titleB):
    cleanA = stripLeadingPunctuation(titleA)
    cleanB = stripLeadingPunctuation(titleB)
    retornar ES_TITLE_COLLATOR.compare(cleanA, cleanB)

En buildIndexedCatalog(songs, activeSedeId, overrides, sedeLabel):
  1. Filtrar songs visibles en activeSedeId.
  2. Construir sedeOverrideMap solo si activeSedeId !== 'general'.
  3. Para cada canción visible:
     - Resolver resolvedItem usando ov ? [ov] : [].
     - En UNA sola pasada sobre resolvedItem.sections:
       limpiar corchetes solo si line.includes('['), capturar primera línea no vacía (openingLine) y acumular texto limpio (cleanLyrics).
     - Calcular letter = getSongInitialLetter(resolvedItem.title).
     - normTitle = normalizeSearchText(`${song.title} ${resolvedItem.title}`).
  4. Ordenar resultado por compareSongTitlesEs(a.resolvedItem.title, b.resolvedItem.title).

En App.tsx y SetlistManager.tsx:
  - En computeCatalogAlphabetMeta(..., item => item.resolvedItem.title, ...)
  - En tarjeta del catálogo (App.tsx:699 y SetlistManager.tsx:857): mostrar {resolvedItem.title}
```

### C. Protección contra Poda Prematura en Sincronización (`gitSyncService.ts`)
```text
En mergeRemoteRecords(table, remoteItems, pruningScopeFilter):
  const PRUNE_GRACE_WINDOW_MS = 10 * 60 * 1000 // 10 minutos para absorber caché CDN de GitHub Raw / edge
  const now = Date.now()
  Al filtrar idsToDelete:
    - Mantener condiciones: pruningScopeFilter(local) && local.syncSource === 'remote' && !remoteIdSet.has(local.id)
    - ADEMÁS verificar fecha de local.updatedAt:
      si !Number.isNaN(localTime) && (now - localTime) < PRUNE_GRACE_WINDOW_MS -> NO podar (proteger de caché viejo)
```

### D. Eliminación de Congelamiento al Cambiar de Vistas (`App.tsx`, `SetlistManager.tsx`, `MusicianView.tsx`, `ReaderView.tsx`)
```text
1. Reutilizar indexedCatalog ya calculado en App.tsx:
   - Pasar precomputedCatalog={indexedCatalog} a <SetlistManager />.
   - En SetlistManager: si precomputedCatalog existe, usarlo directamente sin volver a ejecutar buildIndexedCatalog().
2. Evitar desmontar/remontar las vistas pesadas al cambiar de pestaña en App.tsx:
   - Renderizar el panel de Cancionero y <SetlistManager /> manteniendo el montaje (ocultando el inactivo con clase CSS `hidden`, manteniendo `activeTab` en estado y barra móvil/desktop).
   - Esto evita destruir y recrear árboles DOM completos + hooks de Dexie + refs al alternar entre Canciones y Repertorios.
3. Memoizar rutas críticas:
   - Memoizar shareUrl y whatsAppUrl en SetlistManager con useMemo(..., [currentSetlist]).
   - Memoizar effectiveSongs, foundSelectedSong, activeBaseSong y activeDisplaySong en App.tsx con useMemo.
   - Envolver MusicianView, ReaderView, CatalogAlphabetBar y SetlistManager con React.memo.
```

---

## 3. Impacto

- **Archivos modificados:**
  - `src/services/songEditorHelper.ts`: Singleton `Intl.Collator` en `compareSongTitlesEs`, pasada única en `buildIndexedCatalog`, cálculo de `letter` y ordenamiento usando `resolvedItem.title`.
  - `src/services/setlistImageService.ts`: Parámetro opcional `targetSedeId` y resolución prioritaria de `resolved?.key` sobre `item.key` congelado.
  - `src/services/gitSyncService.ts`: Ventana de gracia en `mergeRemoteRecords` para no podar overrides o canciones de sede recién sincronizadas cuando GitHub Raw/edge aún sirve un JSON cacheado.
  - `src/App.tsx`:
    - Uso consistente de `activeSedeId` en todas las vistas.
    - Mostrar `{resolvedItem.title}` y agrupar por `item.resolvedItem.title`.
    - No sobreescribir `activeDisplaySong.key` con `item.key` congelado del repertorio (y sincronizar `db.setlists` al guardar una canción si corresponde).
    - Memoizar `effectiveSongs`/`activeDisplaySong`, pasar `precomputedCatalog={indexedCatalog}` a `SetlistManager`, y alternar pestañas `Cancionero` ↔ `Repertorios` sin desmontar/remontar árboles completos.
  - `src/components/SetlistManager.tsx`:
    - Resolver todas las tarjetas, buscador e imagen con `activeSedeId` (mostrando `resolved?.title` y `resolved?.key || item.key`).
    - Reutilizar `precomputedCatalog` cuando venga desde `App.tsx`, memoizar `shareUrl`/`whatsAppUrl` y usar mapas `O(1)` (`songsById`, `overridesBySongId`) + `React.memo`.
  - `src/components/MusicianView.tsx` y `src/components/ReaderView.tsx`: Envolver con `React.memo`.
  - `tests/stabilization.test.ts` y `tests/gitSyncService.test.ts`: Agregar pruebas unitarias de regresión para validar título/tono editado en todas las vistas de sede, aislamiento total al volver a `general`, protección contra poda por caché CDN y rendimiento/estructura de `buildIndexedCatalog`.

---

## 4. Ubicación Exacta de Modificaciones

| Archivo | Símbolo / Sección | Referencia exacta de líneas | Cambio a realizar |
| :--- | :--- | :--- | :--- |
| `src/services/songEditorHelper.ts` | `compareSongTitlesEs` y `buildIndexedCatalog` | Líneas `175-180` y `258-297` | Usar singleton `ES_TITLE_COLLATOR`; en `buildIndexedCatalog` extraer `openingLine` y `cleanLyrics` en una sola pasada, calcular `letter` con `resolvedItem.title` y ordenar el arreglo final por `resolvedItem.title`. |
| `src/services/gitSyncService.ts` | `mergeRemoteRecords` | Líneas `125-141` | Añadir protección temporal (`PRUNE_GRACE_WINDOW_MS`) para no eliminar registros con `updatedAt` reciente durante podas por caché CDN. |
| `src/services/setlistImageService.ts` | `GenerateSetlistImageOptions` y `buildSetlistImageRows` | Líneas `12-54` | Soportar `targetSedeId?: string`, resolver con `targetSedeId || setlist.sedeId || 'general'` y priorizar `resolved?.key || item.key` en `keyLabel`. |
| `src/App.tsx` | Resolución de catálogo y vista activa | Líneas `266-399`, `699`, `916-945`, `995-1018` | Agrupar por `resolvedItem.title`; renderizar `{resolvedItem.title}` en línea `699`; memoizar `effectiveSongs`/`activeDisplaySong`; usar `activeSedeId` como fuente de verdad sin forzar `selectedItemKey` viejo; mantener pestañas montadas (`hidden`); pasar `precomputedCatalog={indexedCatalog}`; actualizar tonos en `db.setlists` al guardar cambios si coincide `songId`. |
| `src/components/SetlistManager.tsx` | Props, memos, tarjetas de orden, exportación y buscador | Líneas `49-192`, `342-358`, `578-705`, `855-880` | Aceptar `precomputedCatalog?: IndexedCatalogItem[]`, memoizar `songsById`/`overridesBySongId`/`shareUrl`/`whatsAppUrl`, resolver tarjetas y buscador contra `activeSedeId` (`resolved?.title` y `resolved?.key || item.key`), pasar `targetSedeId: activeSedeId` a `shareOrCopySetlistImage` y agrupar por `resolvedItem.title`. |
| `src/components/MusicianView.tsx` | Exportación del componente | Líneas `46-48` y `263` | Envolver componente con `React.memo`. |
| `src/components/ReaderView.tsx` | Exportación del componente | Líneas `37-39` y `214` | Envolver componente con `React.memo`. |
| `tests/stabilization.test.ts` | Nuevas pruebas `[V1-Versiones]` | Después de la línea `926` | Verificar título/tono de override en `buildIndexedCatalog`, `SetlistManager` (tarjeta + buscador) y `buildSetlistImageRows`, además de aislamiento en `'general'`. |
| `tests/gitSyncService.test.ts` | Prueba de protección ante caché CDN | Después de la línea `188` | Verificar que `syncSedeFromGitHub` no poda un override recién guardado con `syncSource: 'remote'` cuyo `updatedAt` esté dentro de la ventana de gracia. |
