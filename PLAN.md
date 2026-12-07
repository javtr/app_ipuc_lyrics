# Plan de Desarrollo Técnico — Botón "Compartir canción" y retiro del ícono de luna

## 1. Objetivo Técnico

1. **Botón Compartir en la barra superior de cada canción** (`ReaderView` y `MusicianView`): copia al portapapeles un enlace directo a la canción. Quien lo abra (WhatsApp, etc.) verá esa canción en la app.
2. **Retirar el ícono de luna/sol (WakeLock)** de `MusicianView`: es el botón `Moon/Sun` (`MusicianView.tsx` L124-138) que alterna `useWakeLock`; el usuario no percibe efecto, por lo que se elimina.

### Evaluación de viabilidad (Compartir)
- **Viable, costo \$0, sin servidor:** igual que los repertorios, se usa el fragmento hash (`#...`), que nunca viaja al servidor.
- **No se comprime la canción completa** (el catálogo tiene ~4000 canciones y la app ya las descarga): el enlace solo lleva el **ID** de la canción y la **sede** para resolver la versión correcta. Enlace corto y estable:
  `https://<dominio>/#cancion=<songId>&sede=<sedeId>`
  (`sede` se omite cuando es `general`).
- **Decisión de diseño — sede:** al abrir el enlace con `sede=sede-palestina`, la app cambia a esa sede (reutilizando `handleSelectSede`) para que el receptor vea el mismo título/tono/letra editados. Con `general` o sin parámetro se muestra la versión base. (Alternativa descartada: no cambiar sede; el receptor vería la versión general y no la compartida.)
- **Canción no descargada aún:** si no existe localmente, se sincroniza (`syncCatalogAndSede(sede, {force:true})`) y luego se selecciona; si sigue sin existir, se muestra el aviso existente "Canción aún no descargada" (`isMissingRequestedSong`).
- **iOS Safari:** `copyTextToClipboard` ya incluye fallback `execCommand`; la copia se dispara directamente desde el clic (gesto de usuario). Retroalimentación visual con ícono `Check` 2.5 s, como en Repertorios.
- Sin cambio de esquema de BD ni de backend.

## 2. Pseudocódigo y Flujo Lógico

### A. Generación del enlace (`src/services/urlSharing.ts`)
```text
función generateSongShareUrl(songId, sedeId, baseUrl = origin+pathname):
  params = new URLSearchParams()
  params.set('cancion', songId)
  si sedeId && sedeId !== 'general': params.set('sede', sedeId)
  retornar `${baseUrl}#${params.toString()}`

función parseSongShareHash(hash): { songId, sedeId } | null
  si !hash.startsWith('#cancion='): retornar null
  params = new URLSearchParams(hash.slice(1))
  songId = params.get('cancion')?.trim()
  si !songId: retornar null
  retornar { songId, sedeId: params.get('sede') || 'general' }
```

### B. Botón en las vistas (`ReaderView.tsx`, `MusicianView.tsx`)
```text
Nueva prop opcional: onShareSong?: () => Promise<boolean> | boolean
Estado local: shareStatus: 'idle' | 'copied' | 'error'

handleShareClick:
  ok = await onShareSong()
  shareStatus = ok ? 'copied' : 'error'
  setTimeout(() => shareStatus = 'idle', 2500)

Render (en el grupo derecho, entre Favorito y Proyección):
  si onShareSong:
    <button aria-label="Copiar enlace de la canción" title="Copiar enlace para compartir">
      icono: copied -> Check (verde) | error -> AlertCircle (ámbar) | idle -> Share2
```

### C. Conexión en `App.tsx`
```text
handleShareActiveSong = useCallback(async () =>
  si !activeBaseSong: retornar false
  url = generateSongShareUrl(activeBaseSong.id, activeSedeId)
  retornar await copyTextToClipboard(url)
, [activeBaseSong, activeSedeId])

Pasar onShareSong={handleShareActiveSong} a <MusicianView> y <ReaderView>.
```

### D. Apertura del enlace (`App.tsx`, `checkSharedUrl`)
```text
En checkSharedUrl, además de '#repertorio=':
  shared = parseSongShareHash(window.location.hash)
  si shared:
    si shared.sedeId !== activeSedeRef.current: await handleSelectSede(shared.sedeId)
    existe = await db.songs.get(shared.songId)
    si !existe y navigator.onLine:
      await syncCatalogAndSede(shared.sedeId, { force: true })
    setSelectedSongId(shared.songId); setIsExplicitSongSelection(true)
    setSetlistNavContext(null); setActiveTab('catalog'); setMobileView('detail')
    window.history.replaceState(null, '', window.location.pathname)
```
Nota: `checkSharedUrl` está dentro de un `useEffect` con dependencia `[runSync]`; `handleSelectSede` depende de `selectedSongId`, por lo que se accede mediante `useRef` (`handleSelectSedeRef`) para no re-registrar listeners.

### E. Retiro de la luna (`MusicianView.tsx`)
```text
- Eliminar import de Sun y Moon (L8-9) y de useWakeLock (L18).
- Eliminar línea L60 (const {...} = useWakeLock()).
- Eliminar bloque {isWakeLockSupported && (<button ...>)} (L124-138) y actualizar el comentario L122.
- El hook src/hooks/useWakeLock.ts y tests/wakeLock.test.ts se conservan sin uso en UI (no se borran en este cambio; mock en stabilization.test.ts queda inofensivo).
```

## 3. Impacto
- **Modificados:** `src/services/urlSharing.ts`, `src/components/ReaderView.tsx`, `src/components/MusicianView.tsx`, `src/App.tsx`, `tests/stabilization.test.ts`, `tests/urlSharing.test.ts`.
- **Sin cambios:** BD (Dexie), backend, catálogo, `SPECIFICATIONS.md` (se puede añadir una línea en §5.1 si lo apruebas).
- **Riesgo bajo.** El único cambio de comportamiento global es que un enlace `#cancion=` puede cambiar la sede activa del receptor.

## 4. Ubicación Exacta

| Archivo | Símbolo | Líneas | Cambio |
| :--- | :--- | :--- | :--- |
| `src/services/urlSharing.ts` | tras `generateWhatsAppLink` | después de L109 | Añadir `generateSongShareUrl` y `parseSongShareHash`. |
| `src/components/ReaderView.tsx` | imports, props, estado, barra | L2-9, L16-25, L47, L107-122 | Importar `Share2, Check, AlertCircle`; prop `onShareSong`; `shareStatus`; botón entre Favorito y Proyección. |
| `src/components/MusicianView.tsx` | imports, props, hook, barra | L2-12, L18, L24-34, L60, L122-155 | Quitar `Sun, Moon, useWakeLock` y botón WakeLock; añadir prop `onShareSong`, `shareStatus` y botón compartir. |
| `src/App.tsx` | `checkSharedUrl` | L198-233 | Añadir rama `#cancion=` (pseudocódigo D). |
| `src/App.tsx` | nuevo `handleShareActiveSong` + `handleSelectSedeRef` | cerca de L505 (junto a `handleOpenBackupModal`) | `useCallback` descrito en C y ref para `handleSelectSede`. |
| `src/App.tsx` | `<MusicianView>` / `<ReaderView>` | L906 y L929 | Pasar `onShareSong={handleShareActiveSong}`. |
| `tests/urlSharing.test.ts` | nuevo caso | al final | Roundtrip `generateSongShareUrl` → `parseSongShareHash` (con/sin sede, ID con caracteres especiales). |
| `tests/stabilization.test.ts` | nuevo caso `[V2-Compartir]` | tras el último `it` | `ReaderView` y `MusicianView` renderizan `aria-label="Copiar enlace de la canción"` con `onShareSong`; no lo renderizan sin la prop; `MusicianView` ya no contiene el label `Evitar que la pantalla se apague`. |

## 5. Verificación
`npx vitest run` y `npm run build` (0 errores TypeScript), más prueba manual: copiar enlace en sede Palestina, abrirlo en ventana privada y comprobar sede, título y tono.
