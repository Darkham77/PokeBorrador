export interface AppLoadingState {
  active: boolean;
  msg: string;
  sub: string;
  isGlobal: boolean;
  icon: string;
}

export interface ResolveLoadingParams {
  loadingStoreActive: boolean;
  loadingStoreCurrent?: {
    message?: string;
    subMessage?: string;
    isGlobal?: boolean;
    icon?: string;
  } | null;
  authLoading: boolean;
  hasUser: boolean;
  isLoginPage: boolean;
  isStandaloneDevPage: boolean;
  isDataLoaded: boolean;
  isEngineReady: boolean;
  isOverlayLoading?: boolean;
  overlayMessage?: string;
}

export function resolveAppLoadingInfo(params: ResolveLoadingParams): AppLoadingState {
  if (params.loadingStoreActive) {
    const cur = params.loadingStoreCurrent;
    return {
      active: true,
      msg: cur?.message || 'Cargando...',
      sub: cur?.subMessage || '',
      isGlobal: cur?.isGlobal || false,
      icon: cur?.icon || '📶'
    };
  }

  if (params.authLoading) {
    return {
      active: true,
      msg: 'Iniciando sesión...',
      sub: 'Conectando con el servidor',
      isGlobal: false,
      icon: '📶'
    };
  }

  if (
    params.hasUser &&
    !params.isLoginPage &&
    !params.isStandaloneDevPage &&
    (!params.isDataLoaded || !params.isEngineReady)
  ) {
    return {
      active: true,
      msg: !params.isDataLoaded ? 'Cargando datos...' : 'Iniciando motor...',
      sub: 'Preparando entorno de juego',
      isGlobal: false,
      icon: !params.isDataLoaded ? '📂' : '⚙️'
    };
  }

  if (params.isOverlayLoading) {
    return {
      active: true,
      msg: params.overlayMessage || 'Procesando...',
      sub: 'Por favor, no cierres la ventana',
      isGlobal: true,
      icon: '⏳'
    };
  }

  return { active: false, msg: '', sub: '', isGlobal: false, icon: '📶' };
}

export interface ShouldShowLoadingOverlayParams {
  updateModalType: string | null;
  isStandaloneDevPage: boolean;
  isUpdateAvailable: boolean;
  hasUser: boolean;
  isLoginPage: boolean;
  loadingActive: boolean;
  gameReady: boolean;
  isGateOpen: boolean;
  isBootComplete?: boolean;
}

export function shouldShowLoadingOverlay(params: ShouldShowLoadingOverlayParams): boolean {
  if (params.updateModalType === 'db_outdated' || params.updateModalType === 'server_outdated') {
    return false;
  }
  if (params.isStandaloneDevPage) {
    return false;
  }
  if (params.isUpdateAvailable && params.hasUser) {
    return true;
  }
  if (params.isLoginPage) {
    return params.loadingActive;
  }
  if (params.hasUser) {
    const bootPending = params.isBootComplete === false;
    return !params.gameReady || !params.isGateOpen || bootPending;
  }
  return !params.isGateOpen;
}

export function resolveLoadingStatusText(activeTaskId: string | null | undefined): string {
  switch (activeTaskId) {
    case 'world-data':
      return 'SINCRONIZANDO MUNDO...';
    case 'world-continent':
      return 'PREPARANDO MAPA...';
    case 'world-canvas-prewarm':
      return 'OPTIMIZANDO ZOOM...';
    default:
      return 'CONECTANDO...';
  }
}

export function resolveUpdateOverlayMessage(isGameReady: boolean): string {
  return isGameReady
    ? '¡Hay una nueva versión disponible! Para evitar la corrupción de datos en tu partida guardada, debes cerrar tu sesión e instalar la actualización de forma segura desde la pantalla de inicio.'
    : '¡Hay una nueva versión disponible! Es necesario cerrar tu sesión para poder instalarla y mantener la compatibilidad con el servidor.';
}
