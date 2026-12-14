# Plan de Desarrollo — Vista Previa de Frase Coincidente en Buscadores

## 1. Objetivo Técnico

Mejorar la experiencia de búsqueda en la aplicación para que, cuando el usuario busque una canción escribiendo una parte de su letra (mínimo 2 caracteres), la línea secundaria que aparece debajo del título muestre **la frase o fragmento exacto donde coincide la búsqueda** con un **resaltado visual sutil**, en lugar de mostrar siempre la primera línea de la canción (`openingLine`).

### Alcance exacto
- **Buscador principal del Cancionero** (`src/App.tsx`): reemplazar la visualización fija de `openingLine` por el fragmento coincidente cuando haya una búsqueda activa que aparezca en la letra.
- **Buscador de "Agregar Canción al Culto" en Repertorios** (`src/components/SetlistManager.tsx`): aplicar exactamente el mismo comportamiento y estilo de resaltado sutil.
- **Sin búsqueda activa o coincidencia exclusiva en título:** mantener intacto el comportamiento actual (mostrar `openingLine` o el texto de respaldo).
- **Respeto a la sede activa:** operar sobre `resolvedItem.sections`, reflejando automáticamente versiones/overrides locales de la sede seleccionada.
- **Rendimiento preservado (~0 ms de costo adicional):**
  - No se modifica el pre-índice `buildIndexedCatalog` ni el filtrado `filterIndexedCatalog` (que continúan ejecutándose en < 2 ms sobre las 894 canciones).
  - El cálculo del fragmento es **perezoso (bajo demanda)** y solo corre sobre las canciones visibles de la página actual (**máximo 30 tarjetas**, `CATALOG_PAGE_SIZE = 30`) cuando `deferredSearchQuery` tiene al menos 2 caracteres normalizados.
  - Cuando la búsqueda está vacía o tiene menos de 2 caracteres, retorna en tiempo constante `O(1)` sin recorrer secciones.

---

## 2. Pseudocódigo y Flujo Lógico

### 2.1 Flujo de datos
```text
Usuario escribe en buscador (Cancionero o Repertorios)
  └─> useDeferredValue(query) evita bloquear el teclado
        └─> filterIndexedCatalog(baseCatalogPool, deferredQuery)  [sin cambios, < 2 ms]
              └─> paginateCatalogItems(..., CATALOG_PAGE_SIZE = 30)  [máx. 30 canciones]
                    └─> computeCatalogAlphabetMeta(...)
                          └─> Render de cada tarjeta visible (<= 30):
                                └─> <SongSearchPreview sections={resolvedItem.sections} query={deferredQuery} fallbackText={openingLine || ...} />
                                      └─> getSearchPreviewSnippet(sections, query, fallbackText)
                                            ├─ Si query normalizado tiene < 2 caracteres:
                                            │    retorna { before: fallbackText, match: '', after: '', isLyricsMatch: false }
                                            ├─ Busca coincidencia insensible a tildes/mayúsculas en líneas limpias (sin acordes `[...]`):
                                            │    1) Primero en cada línea individual (corte temprano al primer acierto)
                                            │    2) Si cruza salto de línea, sobre la letra unida por espacios
                                            ├─ Si coincide:
                                            │    Recorta inteligentemente con "…" si el inicio de la coincidencia
                                            │    está lejos del borde izquierdo (para que sea visible en celular)
                                            │    y devuelve { before, match, after, isLyricsMatch: true }
                                            └─ Si no coincide en la letra (solo título):
                                                 retorna { before: fallbackText, match: '', after: '', isLyricsMatch: false }
```

### 2.2 Pseudocódigo de `songEditorHelper.ts`

```ts
CONST MIN_SNIPPET_QUERY_LENGTH = 2
CONST SNIPPET_LEADING_CONTEXT_MAX = 24   // Si la coincidencia empieza después del char 24, recortar inicio
CONST SNIPPET_LEADING_CONTEXT_KEEP = 16  // Caracteres de contexto previo al recortar inicio
CONST SNIPPET_TRAILING_CONTEXT_MAX = 90  // Máximo de contexto posterior para evitar cadenas gigantes al unir líneas

INTERFACE SearchPreviewSnippet:
  before: string
  match: string
  after: string
  isLyricsMatch: boolean

FUNCION findNormalizedMatchRange(cleanText: string, normQuery: string) -> { start: number, end: number } | null:
  // Mapea cada carácter normalizado (sin tildes, minúscula) a su índice exacto en cleanText
  normChars = []
  indexMap = []

  PARA i = 0 HASTA cleanText.length - 1:
    normSegment = cleanText[i]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    PARA k = 0 HASTA normSegment.length - 1:
      normChars.push(normSegment[k])
      indexMap.push(i)

  normString = normChars.join('')
  matchPos = normString.indexOf(normQuery)
  SI matchPos === -1:
    RETORNAR null

  origStart = indexMap[matchPos]
  origEnd = indexMap[matchPos + normQuery.length - 1] + 1

  // Incluir marcas diacríticas combinantes (NFD) si las hubiera al final del último carácter
  MIENTRAS origEnd < cleanText.length Y /[\u0300-\u036f]/.test(cleanText[origEnd]):
    origEnd++

  RETORNAR { start: origStart, end: origEnd }

FUNCION buildCroppedSnippet(sourceText: string, start: number, end: number, maxTrailing: number | null) -> SearchPreviewSnippet:
  sliceStart = 0
  prefixEllipsis = ''

  SI start > SNIPPET_LEADING_CONTEXT_MAX:
    rawStart = Math.max(0, start - SNIPPET_LEADING_CONTEXT_KEEP)
    // Ajustar hacia adelante al próximo inicio de palabra para no partir una palabra a la mitad
    spaceAfter = sourceText.indexOf(' ', rawStart)
    SI spaceAfter !== -1 Y spaceAfter < start:
      sliceStart = spaceAfter + 1
    SINO:
      sliceStart = rawStart
    SI sliceStart > 0:
      prefixEllipsis = '…'

  sliceEnd = sourceText.length
  suffixEllipsis = ''

  SI maxTrailing !== null Y (sourceText.length - end) > maxTrailing:
    rawEnd = end + maxTrailing
    spaceBefore = sourceText.lastIndexOf(' ', rawEnd)
    sliceEnd = (spaceBefore > end) ? spaceBefore : rawEnd
    suffixEllipsis = '…'

  before = prefixEllipsis + sourceText.slice(sliceStart, start)
  match = sourceText.slice(start, end)
  after = sourceText.slice(end, sliceEnd) + suffixEllipsis

  RETORNAR { before, match, after, isLyricsMatch: true }

FUNCION getSearchPreviewSnippet(
  sections: SongSection[],
  query: string,
  fallbackText: string
) -> SearchPreviewSnippet:
  normQuery = normalizeSearchText(query).replace(/\s+/g, ' ')

  SI normQuery.length < MIN_SNIPPET_QUERY_LENGTH:
    RETORNAR { before: fallbackText, match: '', after: '', isLyricsMatch: false }

  cleanLines = []
  // Paso 1: búsqueda por línea individual con corte temprano
  PARA cada section EN sections:
    PARA cada rawLine EN section.lines:
      cleaned = rawLine.includes('[')
        ? stripChordsFromLine(rawLine)
        : rawLine.replace(/\s+/g, ' ').trim()
      SI cleaned.length === 0: CONTINUAR

      cleanLines.push(cleaned)
      range = findNormalizedMatchRange(cleaned, normQuery)
      SI range !== null:
        RETORNAR buildCroppedSnippet(cleaned, range.start, range.end, null)

  // Paso 2: respaldo cuando la frase buscada cruza un salto de línea
  SI cleanLines.length > 1:
    joinedLyrics = cleanLines.join(' ')
    range = findNormalizedMatchRange(joinedLyrics, normQuery)
    SI range !== null:
      RETORNAR buildCroppedSnippet(joinedLyrics, range.start, range.end, SNIPPET_TRAILING_CONTEXT_MAX)

  // Paso 3: no coincide en letra (coincidió solo en título) -> conservar primera línea
  RETORNAR { before: fallbackText, match: '', after: '', isLyricsMatch: false }
```

### 2.3 Pseudocódigo del componente reutilizable `SongSearchPreview.tsx`

```tsx
COMPONENTE SongSearchPreview({ sections, query, fallbackText, className }):
  snippet = getSearchPreviewSnippet(sections, query, fallbackText)

  RETORNAR (
    <p className={className}>
      {snippet.before}
      {snippet.match && (
        <span className="text-neutral-100 font-medium bg-[#1db954]/15 rounded px-0.5">
          {snippet.match}
        </span>
      )}
      {snippet.after}
    </p>
  )
```

> **Diseño del resaltado sutil:** sobre el texto secundario `#b3b3b3`, el tramo coincidente pasa a `text-neutral-100 font-medium` con un halo muy suave `bg-[#1db954]/15 rounded px-0.5`, coherente con la paleta verde esmeralda de la app y legible sin distraer visualmente.

---

## 3. Impacto (Archivos, Componentes y Métodos Afectados)

| Archivo | Tipo de cambio | Elementos afectados |
| :--- | :--- | :--- |
| [src/services/songEditorHelper.ts](file:///f:/Desarrollo/app_lyrics/src/services/songEditorHelper.ts) | Modificar | Nueva interfaz `SearchPreviewSnippet`, helpers privados `findNormalizedMatchRange` y `buildCroppedSnippet`, y función exportada `getSearchPreviewSnippet`. |
| `src/components/SongSearchPreview.tsx` | Crear | Nuevo componente presentacional ligero `SongSearchPreview` reutilizado por ambos buscadores para garantizar consistencia visual y cero duplicación. |
| [src/App.tsx](file:///f:/Desarrollo/app_lyrics/src/App.tsx) | Modificar | Importar `SongSearchPreview` y reemplazar el `<p>` de `openingLine` en la lista del Cancionero principal. |
| [src/components/SetlistManager.tsx](file:///f:/Desarrollo/app_lyrics/src/components/SetlistManager.tsx) | Modificar | Importar `SongSearchPreview` y reemplazar el `<p>` de `openingLine` en el buscador "Agregar Canción al Culto". |
| [tests/stabilization.test.ts](file:///f:/Desarrollo/app_lyrics/tests/stabilization.test.ts) | Modificar | Agregar pruebas unitarias para `getSearchPreviewSnippet` (sin query, query < 2 chars, coincidencia con tildes/acordes, recorte en líneas largas, frase que cruza salto de línea, solo coincidencia en título) y renderizado de `SongSearchPreview`. |

---

## 4. Ubicación Exacta de las Modificaciones

1. **[src/services/songEditorHelper.ts](file:///f:/Desarrollo/app_lyrics/src/services/songEditorHelper.ts)**
   - **Líneas 349–351** (inmediatamente después del cierre de `filterIndexedCatalog` en la línea 349 y antes de `paginateCatalogItems` en la línea 351):
     - Insertar constantes `MIN_SNIPPET_QUERY_LENGTH`, `SNIPPET_LEADING_CONTEXT_MAX`, `SNIPPET_LEADING_CONTEXT_KEEP`, `SNIPPET_TRAILING_CONTEXT_MAX`.
     - Insertar interfaz exportada `SearchPreviewSnippet`.
     - Insertar helpers internos `findNormalizedMatchRange`, `buildCroppedSnippet` y función exportada `getSearchPreviewSnippet`.

2. **`src/components/SongSearchPreview.tsx`** *(archivo nuevo)*
   - Crear componente funcional `SongSearchPreview` con props `{ sections: SongSection[]; query: string; fallbackText: string; className?: string }`.

3. **[src/App.tsx](file:///f:/Desarrollo/app_lyrics/src/App.tsx)**
   - **Después de la línea 65** (bloque de imports de `./components/...`): importar `SongSearchPreview` desde `./components/SongSearchPreview`.
   - **Líneas 1234–1236** (dentro del `.map` de `group.items` en el componente `App`):
     - Reemplazar:
       ```tsx
       <p className="text-xs text-[#b3b3b3] truncate mt-0.5">
         {openingLine || 'Sin letra registrada'}
       </p>
       ```
     - Por:
       ```tsx
       <SongSearchPreview
         sections={resolvedItem.sections}
         query={deferredSearchQuery}
         fallbackText={openingLine || 'Sin letra registrada'}
         className="text-xs text-[#b3b3b3] truncate mt-0.5"
       />
       ```

4. **[src/components/SetlistManager.tsx](file:///f:/Desarrollo/app_lyrics/src/components/SetlistManager.tsx)**
   - **Después de la línea 43** (`import { CatalogAlphabetBar } from './CatalogAlphabetBar';`): importar `SongSearchPreview` desde `./SongSearchPreview`.
   - **Líneas 930–932** (dentro del `.map` de `group.items` en la sección "Agregar Canción al Culto" de `SetlistManager`):
     - Reemplazar:
       ```tsx
       <p className="text-[11px] text-[#b3b3b3] truncate mt-0.5">
         {openingLine || song.artist || 'Sin vista previa'}
       </p>
       ```
     - Por:
       ```tsx
       <SongSearchPreview
         sections={resolvedItem.sections}
         query={deferredSongSearchQuery}
         fallbackText={openingLine || song.artist || 'Sin vista previa'}
         className="text-[11px] text-[#b3b3b3] truncate mt-0.5"
       />
       ```

5. **[tests/stabilization.test.ts](file:///f:/Desarrollo/app_lyrics/tests/stabilization.test.ts)**
   - **Líneas 12–30**: agregar `getSearchPreviewSnippet` al bloque de imports de `../src/services/songEditorHelper` e importar `SongSearchPreview` desde `../src/components/SongSearchPreview`.
   - **Antes de la línea 1449** (cierre del `describe` final): añadir caso de prueba unitaria verificando todos los escenarios de `getSearchPreviewSnippet` y el HTML renderizado por `SongSearchPreview`.

---

## 5. Verificación Posterior a la Implementación (Fase 2)

1. Ejecutar `npm run typecheck` para confirmar cero errores de TypeScript.
2. Ejecutar `npx vitest run` para validar las pruebas existentes y las nuevas pruebas de `getSearchPreviewSnippet` y `SongSearchPreview`.
3. Ejecutar `npm run build` para verificar el empaquetado de producción PWA sin errores ni advertencias de compilación.
