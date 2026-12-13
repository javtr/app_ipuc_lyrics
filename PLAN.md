# Plan de Desarrollo Técnico — Migración Única de Catálogo, Editor de Canciones, Detector Inteligente de Duplicados y Asistente Simplificado (2 Pestañas)

## 1. Objetivo Técnico

1. **Migración única del Catálogo Oficial en producción (`origin/catalog`) con respaldo previo:**
   - Descargar y guardar un respaldo íntegro de las canciones actuales en `origin/catalog` hacia `herramientas_locales/salida/backups/catalog_backup_<fecha>.json`.
   - Reemplazar `catalog.json` en `origin/catalog` únicamente con las canciones exportadas de Holyrics (`herramientas_locales/TODAS.json`), aplicando limpieza tipográfica segura (`!.` → `!`, `?.` → `?`, `.//` → `//`, `//.` → `//`, espacios múltiples → 1 espacio, sin alterar el contenido ni repetir versos).
   - No se agrega ningún botón de "reemplazar catálogo" en la interfaz web porque esta migración se ejecuta **una sola vez**.
2. **Edición directa de canciones en el Asistente Web Local:**
   - Añadir un botón **Editar** en cada canción de la pestaña **Catálogo** que abra un modal limpio para modificar `Título`, `Artista`, `Tono` y `Letra / Secciones`, además de un botón rápido **"Limpiar formato"** para corregir espacios y puntuación automáticamente antes de guardar.
3. **Algoritmo Inteligente de Detección de Duplicados + Comparador Lado a Lado:**
   - Implementar un motor de similitud multi-capa (`compute_song_similarity` / `find_duplicate_pairs`) capaz de detectar duplicados reales aunque tengan **títulos distintos** o **diferencias de puntuación / redacción / orden de versos**:
     - **Capa 1 (Normalización profunda):** remueve acentos, signos (`//`, puntuación), corchetes de acordes `[G]`, colapsa líneas repetidas dentro del mismo canto y normaliza espacios.
     - **Capa 2 (Shingles de 4 palabras + Similitud Jaccard + Coincidencia de título):** calcula `jaccard = |A ∩ B| / |A ∪ B|` sobre bloques de 4 palabras y relación de tamaño `max(lenA, lenB) / min(lenA, lenB)` para distinguir duplicados reales (`jaccard >= 0.45` o `título normalizado igual` o `containment >= 0.72` con longitud comparable `<= 2.2x`) sin confundir *Popurrís* largos con canciones individuales.
   - Mostrar resultados en un **Comparador Lado a Lado** (`Canción A` vs `Canción B`, porcentaje de similitud y letras completas) con botones **"Eliminar izquierda"**, **"Eliminar derecha"** y **"No es duplicado"**.
4. **Simplificación del Asistente a 2 pestañas únicas (`herramientas_locales/asistente_catalogo.html`):**
   - **Pestaña 1 — `Catálogo`:** buscar, filtrar, ver letra, **Editar**, **Buscar duplicados** (lado a lado) y **Eliminar** (individual o múltiple).
   - **Pestaña 2 — `Importar canciones`:** unifica las 3 fuentes en un solo lugar (**Pegar letra directa**, **URL de página web**, **Archivo JSON**), ejecutando siempre el detector inteligente contra todo el catálogo actual para importar únicamente las canciones no repetidas. *(Se retira la pestaña separada "Importar desde Fuentes Web").*

---

## 2. Pseudocódigo y Flujo Lógico

```text
1. Migración Única de Respaldo y Reemplazo (en ejecución Fase 2):
----------------------------------------------------------------
  1.1 git fetch origin catalog
  1.2 Guardar origin/catalog:catalog.json intacto en:
      herramientas_locales/salida/backups/catalog_backup_YYYYMMDD_HHMMSS.json
  1.3 Leer TODAS.json (987 entradas) -> convert_holyrics_entry_to_song(..., clean_punctuation=True)
      - clean_lyric_line_punctuation():
          './/' -> '//', '//.' -> '//', '!.' -> '!', '?.' -> '?'
          colapsar múltiples espacios a uno solo
      - Deduplicar solo idénticos exactos por (id/título exacto) dentro de TODAS.json si colisionaran
        para que el usuario revise los duplicados similares con la UI lado a lado
  1.4 Publicar ese nuevo catalog.json a origin/catalog vía objetos Git sin tocar master

2. Motor Inteligente de Duplicados (herramientas_locales/asistente_catalogo.py):
--------------------------------------------------------------------------------
  función deep_normalize_lyrics_words(sections) -> list[str]:
    texto = unir líneas de sections quitando acordes [X], marcas //, x2, bis, signos y tildes
    de-duplicar líneas consecutivas repetidas
    retornar lista de palabras minúsculas

  función build_shingles(words, k=4) -> set[str]:
    si len(words) < k -> retornar { ' '.join(words) } si words si no set()
    retornar { ' '.join(words[i:i+k]) para i en 0..len(words)-k }

  función evaluate_pair_similarity(songA, songB) -> { score, reason } | None:
    tKeyA = normalize_title_key(songA.title)
    tKeyB = normalize_title_key(songB.title)
    si tKeyA == tKeyB: retornar { score: 1.0, reason: 'Título idéntico' }

    shA, shB = shingles(songA), shingles(songB)
    inter = len(shA & shB)
    si inter == 0 -> retornar None
    jaccard = inter / len(shA | shB)
    containment = inter / min(len(shA), len(shB))
    ratio = max(len(shA), len(shB)) / min(len(shA), len(shB))

    si jaccard >= 0.42:
      retornar { score: round(jaccard, 2), reason: 'Letra muy similar' }
    si containment >= 0.72 y ratio <= 2.2:
      retornar { score: round(containment, 2), reason: 'Misma letra con variantes' }
    // Si título es similar (difflib SequenceMatcher >= 0.80) y containment >= 0.30:
    si title_ratio >= 0.80 y containment >= 0.30:
      retornar { score: round(max(jaccard, title_ratio), 2), reason: 'Título y letra parecidos' }
    retornar None

  Rutas HTTP en asistente_catalogo.py:
    GET  /api/catalog/duplicates -> compara pares de working_songs usando índice invertido de shingles (O(N * avg_hits) rápido en ~980 canciones, < 80ms) y devuelve lista ordenada por similitud descendente:
         [{ pairId, score, reason, left: songA, right: songB }]
    POST /api/import/extract -> unifica fuentes para pestaña "Importar canciones":
         - source: 'paste' | 'web-url' | 'json-file'
         - Extrae / convierte canciones a BaseSong
         - Contrasta cada canción contra working_songs con evaluate_pair_similarity()
         - Etiqueta cada candidata como duplicateStatus: 'new' | 'duplicate' (con score, reason y matchedTitle)
    POST /api/catalog/upsert -> guarda edición de canción existente o inserta canciones nuevas manteniendo orden

3. Interfaz Web Local Simplificada (herramientas_locales/asistente_catalogo.html):
-----------------------------------------------------------------------------------
  Barra de pestañas (solo 2):
    [ Catálogo ]   [ Importar canciones ]

  En Pestaña "Catálogo":
    - Botón "Buscar duplicados" (abre panel / vista comparativa Lado a Lado)
    - En cada fila del listado: botón "Ver", botón "Editar" (abre modal de edición completa con "Limpiar formato") y botón "Eliminar"
    - Vista Comparador de Duplicados (Lado a Lado):
        Muestra Par N de M (Similitud % + motivo)
        Columna Izquierda: Título, Tono, Letra completa de Canción A + botón rojo "Eliminar izquierda"
        Columna Derecha  : Título, Tono, Letra completa de Canción B + botón rojo "Eliminar derecha"
        Botón "Omitir / No son iguales" (pasa al siguiente par)

  En Pestaña "Importar canciones":
    - Selector de 3 fuentes:
        1) Pegar letra directa (input Título, Artista/Tono, textarea Letra -> botón "Analizar letra")
        2) Desde URL (input/textarea URL(s) -> botón "Extraer de URL")
        3) Desde Archivo JSON (input file .json -> botón "Analizar JSON")
    - Resultado unificado: lista con insignia "Nueva" o "Repetida (X% igual a ...)", previsualización/ajuste y botón "Agregar no repetidas al catálogo"
```

---

## 3. Impacto
- **Catálogo en producción (`origin/catalog`):**
  - Respaldo guardado localmente en `herramientas_locales/salida/backups/`.
  - `catalog.json` en `origin/catalog` actualizado una única vez con el catálogo depurado de Holyrics (`TODAS.json`).
- **Archivos modificados en `herramientas_locales/`:**
  - `herramientas_locales/asistente_catalogo.py`: limpia puntuación en conversión Holyrics, añade `evaluate_pair_similarity` / índice invertido `find_duplicate_pairs` (`GET /api/catalog/duplicates`), reemplaza endpoints separados por `POST /api/import/extract` unificado (`paste`, `web-url`, `json-file`) y permite editar canciones en `upsert_songs`.
  - `herramientas_locales/asistente_catalogo.html`: simplifica la UI a 2 pestañas (**Catálogo** e **Importar canciones**), agrega **Modal de Edición** (con limpieza rápida de formato) y **Comparador Lado a Lado de Duplicados** (`Eliminar izquierda` / `Eliminar derecha`).
- **Sin cambios necesarios en la app pública (`src/`, `functions/`, `tests/`).** *(Nota: para que las apps de usuarios ya instaladas borren las canciones antiguas que ya no están en `origin/catalog`, sigue siendo útil desplegar el cambio ya guardado en `src/services/gitSyncService.ts` cuando el usuario lo indique).*

---

## 4. Ubicación Exacta de Modificaciones

| Archivo / Destino | Símbolo / Sección | Referencia exacta de líneas | Cambio a realizar |
| :--- | :--- | :--- | :--- |
| `origin/catalog:catalog.json` | Respaldo y reemplazo único | Rama `catalog` + `herramientas_locales/salida/backups/` | Respaldar `catalog.json` actual y publicar el catálogo limpio convertido desde `TODAS.json`. |
| `herramientas_locales/asistente_catalogo.py` | Normalización y similitud inteligente | `L53-L235` | Añadir `clean_typography`, `deep_normalize_lyrics_words`, `build_shingles`, `evaluate_pair_similarity` y `find_duplicate_pairs` (con índice invertido para respuesta inmediata). |
| `herramientas_locales/asistente_catalogo.py` | `CatalogAssistantState` y `AssistantHandler` | `L480-L790` | Reemplazar flujos antiguos por `GET /api/catalog/duplicates` y `POST /api/import/extract` (`paste` / `web-url` / `json-file`) y asegurar preservación de edición en `upsert_songs`. |
| `herramientas_locales/asistente_catalogo.html` | Pestañas, Modal Editor y Comparador Lado a Lado | `L150-L960` | Dejar únicamente las pestañas **Catálogo** e **Importar canciones**, agregar Modal Editor de canción, Comparador Lado a Lado de duplicados y panel de 3 fuentes en **Importar canciones**. |
