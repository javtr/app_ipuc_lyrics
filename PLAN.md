# Plan de Desarrollo Técnico — Soporte del Botón "Instalar" y Guía Visual para iOS (Safari y Chrome)

## 1. Objetivo Técnico

1. **Causa raíz del problema en iOS:**
   - Apple (motor WebKit, obligatorio para **todos** los navegadores en iOS: Safari, Chrome, Brave, Edge, Firefox) **no implementa ni dispara el evento `beforeinstallprompt`**, ni expone una API JavaScript para instalar PWAs con un clic.
   - Actualmente `canShowInstallPromptButton` exige `Boolean(deferredInstallPrompt)` para mostrar la píldora **`Instalar`**. Como `deferredInstallPrompt` siempre permanece en `null` en iOS, el botón nunca se renderiza ni en Safari ni en Chrome de iPhone/iPad.
2. **Solución técnica estándar para iOS:**
   - Detectar dispositivos **iOS / iPadOS** (`isIosDevice`, incluyendo iPadOS 13+ que reporta `MacIntel` con `maxTouchPoints > 1`) y el navegador activo (`detectIosBrowser`: `'safari' | 'chrome' | 'other'`).
   - Mostrar el mismo botón discreto **`Instalar`** en la barra superior de `App.tsx` cuando el usuario esté en iOS y **no** haya abierto la app instalada (`!isAppStandalone()`).
   - Al pulsar **`Instalar`** en iOS, abrir un modal guía limpio estilo Dark Glass (`IosInstallGuideModal`) con instrucciones paso a paso adaptadas al navegador exacto:
     - **Safari iOS:** tocar el botón **Compartir** (barra inferior, ícono cuadrado con flecha arriba) → **"Agregar a inicio"** → **"Agregar"**.
     - **Chrome iOS (16.4+):** tocar el botón **Compartir** (arriba a la derecha en la barra de direcciones) → **"Agregar a la pantalla principal"** → **"Agregar"**.
     - **Otros navegadores iOS:** indicar abrir el menú **Compartir** → **"Agregar a inicio"** (o abrir en Safari si su navegador no incluye esa opción).
   - Al abrir la app ya instalada desde la pantalla de inicio de iPhone/iPad (`navigator.standalone === true` o `display-mode: standalone`), `isAppStandalone()` devuelve `true` y el botón **`Instalar`** se oculta automáticamente.

---

## 2. Pseudocódigo y Flujo Lógico

```text
En src/services/preferencesService.ts:
  tipo IosBrowserKind = 'safari' | 'chrome' | 'other'

  función isIosDevice(userAgent, platform, maxTouchPoints): boolean
    ua = userAgent ?? navigator.userAgent ?? ''
    plat = platform ?? navigator.platform ?? ''
    touchPoints = maxTouchPoints ?? navigator.maxTouchPoints ?? 0
    si /iPad|iPhone|iPod/i.test(ua) && !/MSStream/i.test(ua) -> retornar true
    si (/Macintosh/i.test(ua) || plat === 'MacIntel') && touchPoints > 1 -> retornar true
    retornar false

  función detectIosBrowser(userAgent): IosBrowserKind
    ua = userAgent ?? navigator.userAgent ?? ''
    si /CriOS/i.test(ua) -> retornar 'chrome'
    si /FxiOS|EdgiOS|OPiOS/i.test(ua) -> retornar 'other'
    si /Safari/i.test(ua) -> retornar 'safari'
    retornar 'other'

  función canShowInstallPromptButton(hasPromptEvent, standalone, alreadyInstalled, isIos = false): boolean
    retornar Boolean((hasPromptEvent || isIos) && !standalone && !alreadyInstalled)

  Agregar 'showIosInstallGuide' a AppOverlayKey

Nuevo componente src/components/IosInstallGuideModal.tsx:
  Props: { isOpen: boolean; browser: IosBrowserKind; onClose: () => void }
  - Renderizar con createPortal(..., document.body) igual que ConfirmDialogModal
  - Cerrar con Escape o clic en backdrop
  - Mostrar logo real (/pwa-192x192.png), título "Instalar IPUC Lyrics en iOS"
  - Pasos numerados (1, 2, 3) con íconos lucide-react (<Share />, <PlusSquare />, <Check />):
    - Paso 1 adaptado según browser:
      - 'safari': "Toca el botón Compartir en la barra inferior de Safari."
      - 'chrome': "Toca el botón Compartir arriba a la derecha (junto a la barra de dirección de Chrome)."
      - 'other': "Toca el botón Compartir de tu navegador (o abre esta página en Safari)."
    - Paso 2: "Desliza hacia abajo y selecciona 'Agregar a inicio'."
    - Paso 3: "Pulsa 'Agregar' arriba a la derecha. ¡Listo! Quedará como app en tu pantalla."
  - Botón CTA verde Spotify "Entendido" -> onClose()

En src/App.tsx:
  estado isIosClient = useMemo(() => isIosDevice(), [])
  estado iosBrowser = useMemo(() => detectIosBrowser(), [])
  estado showIosInstallGuide = useState(false)

  showInstallButton = canShowInstallPromptButton(
    Boolean(deferredInstallPrompt),
    isAppStandalone(),
    isAppInstalled,
    isIosClient
  )

  En handleInstallAppClick():
    si deferredInstallPrompt existe:
      si isBraveAndroid -> setShowBraveInstallWarning(true); return
      await triggerNativeInstallPrompt()
      return
    si isIosClient:
      setShowIosInstallGuide(true)

  Registrar showIosInstallGuide en overlaySnapshotRef, handlePopState y anySubOverlayOpen
  Renderizar <IosInstallGuideModal isOpen={showIosInstallGuide} browser={iosBrowser} onClose={() => setShowIosInstallGuide(false)} />
```

---

## 3. Impacto
- **Archivo nuevo:**
  - `src/components/IosInstallGuideModal.tsx`: modal compacto Dark Glass vía React Portal con guía visual de instalación para Safari iOS y Chrome iOS.
- **Archivos modificados:**
  - `src/services/preferencesService.ts`: agrega `IosBrowserKind`, `isIosDevice`, `detectIosBrowser`, amplía `canShowInstallPromptButton` con `isIos = false` y añade `'showIosInstallGuide'` a `AppOverlayKey`.
  - `src/App.tsx`: habilita el botón **`Instalar`** también en iOS cuando no está en modo `standalone`, dispara `IosInstallGuideModal` al tocarlo y lo integra al gestor de overlays/historial.
  - `tests/stabilization.test.ts`: amplía `[V7-PWAInstall]` probando `isIosDevice` (iPhone, iPadOS 13+ desktop UA, Android, Desktop), `detectIosBrowser` (`safari`, `chrome`, `other`), `canShowInstallPromptButton(..., isIos)` y renderizado de `IosInstallGuideModal` para Safari y Chrome iOS.

---

## 4. Ubicación Exacta de Modificaciones

| Archivo | Símbolo / Sección | Referencia exacta de líneas | Cambio a realizar |
| :--- | :--- | :--- | :--- |
| `src/services/preferencesService.ts` | `AppOverlayKey`, `canShowInstallPromptButton` y helpers iOS | `L146-L155`, `L359-L366`, final del archivo (`L407+`) | Añadir `'showIosInstallGuide'` a `AppOverlayKey`, parámetro opcional `isIos = false` en `canShowInstallPromptButton`, y exportar `IosBrowserKind`, `isIosDevice`, `detectIosBrowser`. |
| `src/components/IosInstallGuideModal.tsx` | Nuevo componente | Archivo nuevo | Crear modal portalizado Dark Glass con pasos visuales diferenciados para Safari iOS y Chrome iOS. |
| `src/App.tsx` | Imports, estados, `handleInstallAppClick`, overlays y JSX final | `L23-L38`, `L165-L220`, `L450-L550`, `L658-L675`, `L1580+` | Integrar `isIosDevice`, `detectIosBrowser`, `showIosInstallGuide` y `<IosInstallGuideModal />`. |
| `tests/stabilization.test.ts` | Caso `[V7-PWAInstall]` | `L50-L70`, `L1363-L1400` | Probar detección iOS/iPadOS, Safari vs Chrome iOS, visibilidad del botón en iOS y render de `IosInstallGuideModal`. |
