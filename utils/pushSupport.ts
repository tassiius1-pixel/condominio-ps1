import { Capacitor } from "@capacitor/core";

/** iPhone / iPad (inclui iPad que se identifica como Mac). */
export const isIOS = (): boolean => {
    if (typeof navigator === "undefined") return false;
    return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1);
};

/** O site foi aberto pelo ícone da Tela de Início (modo app)? */
export const isStandalone = (): boolean => {
    if (typeof window === "undefined") return false;
    return window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as any).standalone === true;
};

/**
 * No iPhone, notificações só funcionam se o site estiver instalado na
 * Tela de Início (iOS 16.4 ou mais novo). No Safari comum, não chegam.
 */
export const iosNeedsInstall = (): boolean =>
    !Capacitor.isNativePlatform() && isIOS() && !isStandalone();
