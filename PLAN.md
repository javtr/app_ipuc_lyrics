# Plan de Desarrollo Técnico — Logo Real en Header y Mitigación de Instalación PWA en Brave Android

## 1. Objetivo Técnico

1. **Diagnóstico del incidente en Brave Android (hallazgo raíz):**
   - **No existe ningún bug en el código de `IPUC Lyrics` ni en `manifest.webmanifest` capaz de desinstalar Brave.** Ninguna PWA ni JavaScript dentro del navegador tiene permisos sobre el `PackageManager` de Android.
   - El incidente ocurrió por una **diferencia arquitectónica entre Chrome Android y Brave Android**:
     - **Chrome Android** utiliza el servidor propietario de Google (*WebAPK Minting Server*) para crear un mini-paquete independiente (`org.chromium.webapk.*`). Al tocar *"Desinstalar"* sobre el ícono, Android desinstala solo la PWA.
     - **Brave Android** no tiene acceso a ese servidor WebAPK; instala las PWA como accesos directos fijados (`Pinned Shortcut` / `WebappActivity`) vinculados al paquete padre `com.brave.browser`. En varios launchers de Android (MIUI/HyperOS, One UI, Motorola, Poco, etc.), tocar *"Desinstalar"* o *"Información de la app → Desinstalar"* sobre ese acceso directo apunta al paquete padre y desinstala **Brave Browser completo**.
   - **Alcance real desde la aplicación web:** ninguna app web puede forzar a Brave Android a generar un WebAPK independiente, pero **sí podemos proteger al usuario desde la interfaz** detectando **Brave en Android** (`navigator.brave.isBrave()` + User-Agent Android) para mostrar una advertencia preventiva clara antes de invocar la instalación desde nuestro botón `"Instalar"` (recomendando usar Chrome si desea una app independiente o usar *"Quitar de la pantalla principal"* en vez de *"Desinstalar"* si la instala en Brave).
2. **Reemplazar el ícono y subtítulo del encabezado de la app (`header`):**
   - Sustituir el ícono genérico de libro (`<BookOpen />` en círculo verde) junto al título **"IPUC Lyrics"** en `src/App.tsx` por el ícono oficial real `/pwa-192x192.png` (con bordes redondeados `rounded-xl`, borde sutil y sombra), manteniendo `<BookOpen />` únicamente en la pestaña *"Cancionero"*.
   - Cambiar el subtítulo `"Alabanza & Medios Audiovisuales"` por **`"Himnario y Alabanza"`**.

---

## 2. Pseudocódigo y Flujo Lógico

```text
En src/services/preferencesService.ts:
  función isAndroidUserAgent(ua: string = navigator.userAgent): boolean
    retornar /android/i.test(ua)

  función detectBraveAndroid(nav = navigator): Promise<boolean>
    si !isAndroidUserAgent(nav?.userAgent) -> retornar false
    intentar:
      si typeof nav?.brave?.isBrave === 'function':
        retornar Boolean(await nav.brave.isBrave())
    capturar:
      retornar false
    retornar false

En src/App.tsx:
  1. Reemplazo del logo en <header> (L962-L964):
     En vez de:
       <div class="... rounded-full bg-[#1db954] ..."><BookOpen /></div>
     Renderizar:
       <img
         src="/pwa-192x192.png"
         alt="Logo IPUC Lyrics"
         className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-white/15 shadow-[0_0_16px_rgba(29,185,84,0.20)] shrink-0"
       />

  2. Detección y aviso preventivo en Brave Android:
     estado isBraveAndroid: boolean = false
     estado showBraveInstallWarning: boolean = false

     useEffect al montar:
       detectBraveAndroid().then(result => setIsBraveAndroid(result))

     función triggerNativeInstallPrompt():
       si !deferredInstallPrompt -> return
       await deferredInstallPrompt.prompt()
       await deferredInstallPrompt.userChoice
       setDeferredInstallPrompt(null)

     función handleInstallAppClick():
       si !deferredInstallPrompt -> return
       si isBraveAndroid:
         setShowBraveInstallWarning(true)
         return
       await triggerNativeInstallPrompt()

     Modal <ConfirmDialogModal /> (variant="warning"):
       isOpen={showBraveInstallWarning}
       title="Aviso de instalación en Brave Android"
       message="En Brave para Android las apps web se crean como acceso directo vinculado al navegador (no como app independiente como en Chrome). Si luego deseas quitar el ícono, usa 'Quitar de pantalla principal' y NO 'Desinstalar', o podrías desinstalar Brave. Si prefieres una app independiente, instálala desde Google Chrome."
       confirmLabel="Instalar de todos modos"
       cancelLabel="Cancelar"
       onCancel={() => setShowBraveInstallWarning(false)}
       onConfirm={async () => {
         setShowBraveInstallWarning(false)
         await triggerNativeInstallPrompt()
       }}
```

---

## 3. Impacto
- **`src/services/preferencesService.ts`**: agrega helpers puros `isAndroidUserAgent` y `detectBraveAndroid`.
- **`src/App.tsx`**:
  - Reemplaza el ícono del encabezado por `<img src="/pwa-192x192.png" ... />`.
  - Detecta Brave Android al montar, intercepta el clic en `"Instalar"` mostrando `<ConfirmDialogModal variant="warning" />` antes de lanzar `deferredInstallPrompt.prompt()` (e integra `showBraveInstallWarning` en `overlaySnapshotRef` / `anySubOverlayOpen` para que el botón **Atrás** también cierre el aviso).
- **`tests/stabilization.test.ts`**: agrega pruebas en `[V7-PWAInstall]` verificando `isAndroidUserAgent` y `detectBraveAndroid` (Brave Android = `true`, Chrome Android = `false`, Brave Desktop = `false`).

---

## 4. Ubicación Exacta de Modificaciones

| Archivo | Símbolo / Sección | Referencia exacta de líneas | Cambio a realizar |
| :--- | :--- | :--- | :--- |
| `src/services/preferencesService.ts` | Helpers de detección PWA | Final del archivo (`L361+`) | Exportar `isAndroidUserAgent` y `detectBraveAndroid`. |
| `src/App.tsx` | Estados, refs de overlays y `handleInstallAppClick` | `L155-L210`, `L430-L535`, `L595-L640` | Añadir `isBraveAndroid` y `showBraveInstallWarning`, detectar Brave Android en `useEffect`, dividir `triggerNativeInstallPrompt` y abrir el aviso antes de instalar en Brave Android. |
| `src/App.tsx` | Logo y subtítulo en `<header>` | `L961-L973` | Sustituir el `<div ...><BookOpen /></div>` por `<img src="/pwa-192x192.png" alt="Logo IPUC Lyrics" ... />` y cambiar `"Alabanza & Medios Audiovisuales"` por `"Himnario y Alabanza"`. |
| `src/App.tsx` | Modal de aviso Brave Android | Al final junto a `ConfirmDialogModal` (`L1540+`) | Renderizar `<ConfirmDialogModal isOpen={showBraveInstallWarning} variant="warning" ... />`. |
| `tests/stabilization.test.ts` | Caso `[V7-PWAInstall]` | `L1343-L1365` | Probar `isAndroidUserAgent` y `detectBraveAndroid` en escenarios Android/Desktop y Chrome/Brave. |
