export const FONT_SIZE_STEPS = ['sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl'] as const;

export type AppFontSize = (typeof FONT_SIZE_STEPS)[number];

export const READER_FONT_SIZE_KEY = 'app_lyrics_reader_font_size';
export const MUSICIAN_FONT_SIZE_KEY = 'app_lyrics_musician_font_size';
export const NAV_STATE_STORAGE_KEY = 'app_lyrics_nav_state';

export interface PersistedSetlistNavContext {
  setlistId: string;
  itemIndex: number;
}

export interface PersistedNavState {
  activeTab: 'catalog' | 'setlists';
  selectedSongId: string;
  isExplicitSongSelection: boolean;
  mobileView: 'list' | 'detail';
  selectedSetlistId: string | null;
  setlistNavContext: PersistedSetlistNavContext | null;
}

export function isValidFontSize(value: unknown): value is AppFontSize {
  return typeof value === 'string' && (FONT_SIZE_STEPS as readonly string[]).includes(value);
}

/**
 * Avanza o retrocede un paso dentro de la escala de tamaños de letra.
 */
export function stepFontSize(current: AppFontSize, delta: -1 | 1): AppFontSize {
  const idx = FONT_SIZE_STEPS.indexOf(current);
  const safeIdx = idx === -1 ? 1 : idx;
  const nextIdx = Math.min(FONT_SIZE_STEPS.length - 1, Math.max(0, safeIdx + delta));
  return FONT_SIZE_STEPS[nextIdx];
}

/**
 * Carga el tamaño de letra guardado en localStorage para Modo Lector o Modo Músico.
 */
export function loadSavedFontSize(storageKey: string): AppFontSize {
  if (typeof localStorage === 'undefined') return 'base';
  try {
    const raw = localStorage.getItem(storageKey);
    return isValidFontSize(raw) ? raw : 'base';
  } catch {
    return 'base';
  }
}

/**
 * Persiste en localStorage el tamaño de letra seleccionado.
 */
export function saveFontSize(storageKey: string, size: AppFontSize): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(storageKey, size);
  } catch {
    // Ignorar error de cuota en navegadores restringidos
  }
}

/**
 * Valida y sanea un objeto parcial de estado de navegación leído de almacenamiento o historial.
 */
export function sanitizeNavState(raw: unknown): Partial<PersistedNavState> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const candidate = raw as Record<string, unknown>;
  const clean: Partial<PersistedNavState> = {};

  if (candidate.activeTab === 'catalog' || candidate.activeTab === 'setlists') {
    clean.activeTab = candidate.activeTab;
  }

  if (typeof candidate.selectedSongId === 'string' && candidate.selectedSongId.trim().length > 0) {
    clean.selectedSongId = candidate.selectedSongId.trim();
  }

  if (typeof candidate.isExplicitSongSelection === 'boolean') {
    clean.isExplicitSongSelection = candidate.isExplicitSongSelection;
  }

  if (candidate.mobileView === 'list' || candidate.mobileView === 'detail') {
    clean.mobileView = candidate.mobileView;
  }

  if (candidate.selectedSetlistId === null) {
    clean.selectedSetlistId = null;
  } else if (typeof candidate.selectedSetlistId === 'string' && candidate.selectedSetlistId.trim().length > 0) {
    clean.selectedSetlistId = candidate.selectedSetlistId.trim();
  }

  if (candidate.setlistNavContext === null) {
    clean.setlistNavContext = null;
  } else if (
    candidate.setlistNavContext &&
    typeof candidate.setlistNavContext === 'object' &&
    !Array.isArray(candidate.setlistNavContext)
  ) {
    const navCtx = candidate.setlistNavContext as Record<string, unknown>;
    if (
      typeof navCtx.setlistId === 'string' &&
      navCtx.setlistId.trim().length > 0 &&
      typeof navCtx.itemIndex === 'number' &&
      Number.isInteger(navCtx.itemIndex) &&
      navCtx.itemIndex >= 0
    ) {
      clean.setlistNavContext = {
        setlistId: navCtx.setlistId.trim(),
        itemIndex: navCtx.itemIndex
      };
    }
  }

  return clean;
}

/**
 * Carga la última vista, canción o repertorio abierto para restaurar tras recargar la app.
 */
export function loadSavedNavState(): Partial<PersistedNavState> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(NAV_STATE_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeNavState(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Guarda de forma persistente el estado actual de navegación del usuario.
 */
export function saveNavState(state: PersistedNavState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(NAV_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar error de cuota en navegadores restringidos
  }
}

export type AppOverlayKey =
  | 'favoriteConfirmSong'
  | 'showBraveInstallWarning'
  | 'showIosInstallGuide'
  | 'isEditorOpen'
  | 'isProjectionMode'
  | 'correctionSong'
  | 'isSedeSelectorOpen'
  | 'isAuthModalOpen'
  | 'isBackupModalOpen';

export interface PopStateResolutionInput {
  ignoreNextPopstate: boolean;
  isExitingApp: boolean;
  showExitConfirm: boolean;
  openOverlay: AppOverlayKey | null;
  eventState: unknown;
}

export type PopStateResolution =
  | { kind: 'ignore' }
  | { kind: 'keep_exit_modal' }
  | { kind: 'close_overlay'; overlay: AppOverlayKey }
  | { kind: 'restore_nav'; nav: Partial<PersistedNavState> }
  | { kind: 'prompt_exit' };

/**
 * Indica si el navegador registró una activación real de usuario (evita intervención de Chrome Android).
 */
export function hasBrowserUserActivation(): boolean {
  if (typeof navigator === 'undefined') return true;
  const navWithActivation = navigator as Navigator & {
    userActivation?: { hasBeenActive?: boolean };
  };
  if (!navWithActivation.userActivation) return true;
  return Boolean(navWithActivation.userActivation.hasBeenActive);
}

/**
 * Ancla el par centinela [__appLyricsGuard] -> [__appLyricsNav] en window.history.
 */
export function pushHistoryGuardPair(
  currentUrl: string,
  nav: PersistedNavState,
  historyApi: Pick<History, 'replaceState' | 'pushState'> | undefined = typeof window !== 'undefined'
    ? window.history
    : undefined
): boolean {
  if (!historyApi) return false;
  try {
    historyApi.replaceState({ __appLyricsGuard: true }, '', currentUrl);
    historyApi.pushState({ __appLyricsNav: true, nav }, '', currentUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Determina la acción exacta al recibir un evento popstate (botón Atrás).
 */
export function resolvePopStateNavigation(input: PopStateResolutionInput): PopStateResolution {
  if (input.ignoreNextPopstate || input.isExitingApp) {
    return { kind: 'ignore' };
  }

  if (input.showExitConfirm) {
    return { kind: 'keep_exit_modal' };
  }

  if (input.openOverlay) {
    return { kind: 'close_overlay', overlay: input.openOverlay };
  }

  if (
    input.eventState &&
    typeof input.eventState === 'object' &&
    '__appLyricsNav' in input.eventState &&
    (input.eventState as { __appLyricsNav?: unknown }).__appLyricsNav &&
    'nav' in input.eventState &&
    (input.eventState as { nav?: unknown }).nav
  ) {
    return {
      kind: 'restore_nav',
      nav: sanitizeNavState((input.eventState as { nav?: unknown }).nav)
    };
  }

  return { kind: 'prompt_exit' };
}

export interface WebKitFullscreenDocument {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  documentElement?: {
    requestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
    webkitRequestFullscreen?: () => Promise<void> | void;
  } | null;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
}

/**
 * Retorna el elemento actualmente en pantalla completa estándar o prefijado WebKit.
 */
export function getActiveFullscreenElement(
  doc: WebKitFullscreenDocument | undefined = typeof document !== 'undefined'
    ? (document as unknown as WebKitFullscreenDocument)
    : undefined
): Element | null {
  if (!doc) return null;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Solicita pantalla completa nativa de forma síncrona (Android/Desktop) o falla seguro en iOS Safari.
 */
export function requestAppFullscreen(
  doc: WebKitFullscreenDocument | undefined = typeof document !== 'undefined'
    ? (document as unknown as WebKitFullscreenDocument)
    : undefined
): boolean {
  if (!doc) return false;
  const target = doc.documentElement;
  if (!target) return false;

  if (getActiveFullscreenElement(doc)) {
    return true;
  }

  try {
    if (typeof target.requestFullscreen === 'function') {
      try {
        Promise.resolve(target.requestFullscreen({ navigationUI: 'hide' })).catch(() => {
          try {
            Promise.resolve(target.requestFullscreen?.()).catch(() => {});
          } catch {
            // Ignorar rechazo de pantalla completa
          }
        });
      } catch {
        Promise.resolve(target.requestFullscreen()).catch(() => {});
      }
      return true;
    }

    if (typeof target.webkitRequestFullscreen === 'function') {
      Promise.resolve(target.webkitRequestFullscreen()).catch(() => {});
      return true;
    }
  } catch {
    return false;
  }

  // En iPhone Safari no existe Fullscreen API; ProjectionView usa viewport inmersivo 100dvh + viewport-fit=cover
  return false;
}

/**
 * Sale de pantalla completa nativa si está activa actualmente.
 */
export function exitAppFullscreen(
  doc: WebKitFullscreenDocument | undefined = typeof document !== 'undefined'
    ? (document as unknown as WebKitFullscreenDocument)
    : undefined
): void {
  if (!doc || !getActiveFullscreenElement(doc)) return;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      Promise.resolve(doc.exitFullscreen()).catch(() => {});
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
    }
  } catch {
    // Ignorar errores al salir de pantalla completa
  }
}

/**
 * Evalúa un gesto táctil vertical (Arriba/Abajo) para cambiar entre versos en Proyección.
 * deltaY = startY - endY: deslizar hacia arriba (>0) avanza al siguiente; hacia abajo (<0) retrocede.
 */
export function resolveProjectionSwipeDirection(
  deltaX: number,
  deltaY: number,
  threshold: number = 36
): 'next' | 'prev' | null {
  if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > threshold) {
    return deltaY > 0 ? 'next' : 'prev';
  }
  return null;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Detecta si la aplicación ya se está ejecutando instalada en modo standalone (Android/Desktop/iOS).
 */
export function isAppStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchesStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(matchesStandalone || iosStandalone);
}

/**
 * Determina si debe mostrarse el botón discreto de instalación PWA.
 */
export function canShowInstallPromptButton(
  hasPromptEvent: boolean,
  standalone: boolean,
  alreadyInstalled: boolean,
  isIos: boolean = false
): boolean {
  return Boolean((hasPromptEvent || isIos) && !standalone && !alreadyInstalled);
}

export interface NavigatorWithBrave {
  userAgent?: string;
  brave?: {
    isBrave?: () => Promise<boolean> | boolean;
  };
}

/**
 * Determina si el User-Agent corresponde a un dispositivo Android.
 */
export function isAndroidUserAgent(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';
  return /android/i.test(ua);
}

/**
 * Detecta Brave en Android para prevenir la confusión de desinstalación de accesos directos.
 */
export async function detectBraveAndroid(
  nav: NavigatorWithBrave | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as NavigatorWithBrave)
    : undefined
): Promise<boolean> {
  if (!nav || !isAndroidUserAgent(nav.userAgent || '')) {
    return false;
  }
  try {
    if (typeof nav.brave?.isBrave === 'function') {
      return Boolean(await nav.brave.isBrave());
    }
  } catch {
    return false;
  }
  return false;
}

export type IosBrowserKind = 'safari' | 'chrome' | 'other';

/**
 * Detecta iPhone, iPod, iPad e iPadOS 13+ (que reporta MacIntel con soporte táctil).
 */
export function isIosDevice(
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number
): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';
  const plat =
    platform !== undefined
      ? platform
      : typeof navigator !== 'undefined'
        ? navigator.platform
        : '';
  const touchPoints =
    maxTouchPoints !== undefined
      ? maxTouchPoints
      : typeof navigator !== 'undefined'
        ? navigator.maxTouchPoints || 0
        : 0;

  if (/iPad|iPhone|iPod/i.test(ua) && !/MSStream/i.test(ua)) {
    return true;
  }
  return (/Macintosh/i.test(ua) || plat === 'MacIntel') && touchPoints > 1;
}

/**
 * Identifica el navegador usado en iOS para adaptar la ubicación exacta del menú Compartir.
 */
export function detectIosBrowser(userAgent?: string): IosBrowserKind {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';

  if (/CriOS/i.test(ua)) return 'chrome';
  if (/FxiOS|EdgiOS|OPiOS/i.test(ua)) return 'other';
  if (/Safari/i.test(ua)) return 'safari';
  return 'other';
}
