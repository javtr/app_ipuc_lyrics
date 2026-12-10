# Plan de Desarrollo Técnico — Íconos PWA Reales, Manifiesto Completo y Botón Discreto de Instalación

## 1. Objetivo Técnico

Habilitar la instalabilidad real de **IPUC Lyrics** como **PWA** en **Brave**, **Chrome Android**, navegadores de escritorio e **iOS Safari**, y ofrecer un botón discreto dentro de la app cuando esté lista para instalarse:

1. **Generación de set completo de íconos en `public/` a partir de la imagen propuesta:**
   - Procesar con `Pillow` el emblema central (`[175, 52, 598, 476]` dentro de la imagen de `814 × 782`) eliminando el texto `"IPUC LYRICS"` y el fondo blanco exterior.
   - Componer el emblema sobre un degradado azul profundo continuo (`#123f7a` → `#0e1c4b`) de borde a borde para evitar marcos blancos o esquinas negras en Android e iOS, generando:
     - `public/pwa-512x512.png` (`512 × 512`, PNG RGB, `any`).
     - `public/pwa-192x192.png` (`192 × 192`, PNG RGB, `any`).
     - `public/pwa-maskable-512x512.png` (`512 × 512`, PNG RGB, emblema en zona segura central ~68% para `purpose: 'maskable'`).
     - `public/apple-touch-icon.png` (`180 × 180`, PNG opaco sin transparencia para Safari iOS).
     - `public/favicon.ico` (`16×16`, `32×32`, `48×48`).
2. **Corregir configuración PWA en `vite.config.ts` e `index.html`:**
   - Separar en `manifest.icons` las entradas `'any'` y `'maskable'` con sus rutas reales en `public/`.
   - Definir `id: '/'`, `lang: 'es'`, `theme_color: '#0e1012'` y `background_color: '#0e1012'` acordes al diseño Dark Glass actual.
   - Reemplazar `/vite.svg` en `index.html` por `/favicon.ico`, `/pwa-192x192.png` y `/apple-touch-icon.png`.
3. **Botón discreto "Instalar" (`beforeinstallprompt`) en `App.tsx`:**
   - Escuchar `beforeinstallprompt` y `appinstalled` verificando primero que la app no esté abierta ya como PWA instalada (`isAppStandalone()`).
   - Mostrar una píldora discreta (`<Download /> Instalar`) en la barra superior (junto a `Modo Lector / Músico`) **únicamente** cuando el navegador confirme que la instalación nativa está disponible y aún no se haya instalado.

---

## 2. Pseudocódigo y Flujo Lógico

```text
Paso A — Generación de activos en public/ (Python + Pillow dentro del workspace):
  imagenFuente = Image.open(rutaImagenUsuario)
  emblema = recortar cuadrado interior sin bordes blancos ni texto (175, 52, 598, 476)
  mascaraSuave = rectángulo redondeado con radio ajustado para fundir solo el centro (sin halo blanco)
  fondoDegradado(W, H) = degradado vertical suave #123f7a -> #0e1c4b

  función renderSquareIcon(size, innerScale):
    lienzo = fondoDegradado(size, size)
    targetInner = round(size * innerScale)
    pegar emblema redimensionado (LANCZOS) centrado con mascaraSuave
    retornar lienzo RGB

  guardar renderSquareIcon(512, 0.90) -> public/pwa-512x512.png
  guardar renderSquareIcon(192, 0.90) -> public/pwa-192x192.png
  guardar renderSquareIcon(512, 0.72) -> public/pwa-maskable-512x512.png
  guardar renderSquareIcon(180, 0.90) -> public/apple-touch-icon.png
  guardar favicon multi-tamaño (16, 32, 48) -> public/favicon.ico

Paso B — Helpers PWA en src/services/preferencesService.ts:
  interfaz BeforeInstallPromptEvent extends Event:
    prompt(): Promise<void>
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>

  función isAppStandalone(): boolean
    si matchMedia('(display-mode: standalone)').matches -> retornar true
    si navigator.standalone === true -> retornar true
    retornar false

  función canShowInstallPromptButton(hasPromptEvent, standalone, installed): boolean
    retornar Boolean(hasPromptEvent && !standalone && !installed)

Paso C — Integración en src/App.tsx:
  estado deferredInstallPrompt: BeforeInstallPromptEvent | null = null
  estado isAppInstalled: boolean = isAppStandalone()

  useEffect al montar:
    si isAppStandalone() -> return
    onBeforeInstallPrompt(e):
      e.preventDefault()
      setDeferredInstallPrompt(e)
    onAppInstalled():
      setDeferredInstallPrompt(null)
      setIsAppInstalled(true)

  función handleInstallApp():
    si !deferredInstallPrompt -> return
    await deferredInstallPrompt.prompt()
    await deferredInstallPrompt.userChoice
    setDeferredInstallPrompt(null)

  En <header> (junto al conmutador Modo Lector / Músico):
    si canShowInstallPromptButton(deferredInstallPrompt, isAppStandalone(), isAppInstalled):
      renderizar botón compacto glass-surface con icono <Download /> y texto "Instalar"
```

---

## 3. Impacto
- **Nuevos archivos en `public/`:**
  - `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`, `public/favicon.ico`.
- **Archivos de configuración / raíz:**
  - `vite.config.ts`: `includeAssets`, `manifest.id`, `manifest.lang`, colores `#0e1012`, e íconos separados (`any` y `maskable`).
  - `index.html`: enlaces a `/favicon.ico`, `/pwa-192x192.png`, `/apple-touch-icon.png` y `theme-color: #0e1012`.
- **Código fuente y pruebas:**
  - `src/services/preferencesService.ts`: tipo `BeforeInstallPromptEvent` y helpers `isAppStandalone` / `canShowInstallPromptButton`.
  - `src/App.tsx`: captura discreta de `beforeinstallprompt` / `appinstalled` y botón pill `Instalar` en el header.
  - `tests/stabilization.test.ts`: pruebas de validación de existencia y dimensiones válidas en `manifest`/archivos generados y de lógica `isAppStandalone` / `canShowInstallPromptButton`.

---

## 4. Ubicación Exacta de Modificaciones

| Archivo | Símbolo / Sección | Referencia exacta de líneas | Cambio a realizar |
| :--- | :--- | :--- | :--- |
| `public/*` | Activos estáticos PWA | Directorio nuevo en raíz | Generar `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png` y `favicon.ico` desde la imagen subida. |
| `vite.config.ts` | Configuración `VitePWA({ ... })` | Líneas `19-47` | Actualizar `includeAssets`, añadir `id: '/'`, `lang: 'es'`, colores `#0e1012` y separar íconos `any` y `maskable`. |
| `index.html` | `<head>` y `<body>` | Líneas `5-15` | Reemplazar `/vite.svg` por `/favicon.ico`, `/pwa-192x192.png`, añadir `/apple-touch-icon.png`, `theme-color: #0e1012` y fondo `#0e1012`. |
| `src/services/preferencesService.ts` | Helpers PWA | Final del archivo (`L330+`) | Exportar `BeforeInstallPromptEvent`, `isAppStandalone` y `canShowInstallPromptButton`. |
| `src/App.tsx` | Estado PWA, `useEffect` y `<header>` | `L4-L35`, `L155-L165`, `L535+`, `L980-L1000` | Capturar `beforeinstallprompt` y `appinstalled`, y mostrar píldora discreta `"Instalar"` solo cuando corresponda. |
| `tests/stabilization.test.ts` | Nuevo caso `[V7-PWAInstall]` | Final del archivo (`L1345+`) | Verificar `isAppStandalone`, `canShowInstallPromptButton` y presencia de los íconos declarados en `public/`. |
