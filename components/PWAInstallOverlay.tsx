import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import {
    DownloadIcon,
    ShareIcon,
    PlusSquareIcon,
    XIcon,
    SmartphoneIcon,
    ChevronRightIcon
} from './Icons';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.portoseguro1.app';

/** Versão do iOS (ex.: 16.3) ou null se não for iPhone/iPad. */
const getIosVersion = (): number | null => {
    const m = navigator.userAgent.match(/OS (\d+)_(\d+)/);
    return m ? parseFloat(`${m[1]}.${m[2]}`) : null;
};

/** Link aberto dentro de outro app (WhatsApp, Instagram, Facebook...). */
const isInAppBrowser = (): boolean =>
    /WhatsApp|Instagram|FBAN|FBAV|Line\/|Telegram/i.test(navigator.userAgent);

const PWAInstallOverlay: React.FC = () => {
    const [show, setShow] = useState(false);
    const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other');
    const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
    const iosVersion = typeof navigator !== 'undefined' ? getIosVersion() : null;
    const iosTooOld = platform === 'ios' && iosVersion !== null && iosVersion < 16.4;
    const inAppBrowser = typeof navigator !== 'undefined' && isInAppBrowser();

    useEffect(() => {
        // Check for debug flag in URL
        const params = new URLSearchParams(window.location.search);
        const forceShow = params.get('debug_install') === 'true';

        // 1. Detect if already installed (standalone mode) or running inside Capacitor (native)
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches
            || (window.navigator as any).standalone
            || document.referrer.includes('android-app://')
            || Capacitor.isNativePlatform();

        if (isStandalone && !forceShow) return;

        // Captura o pedido de instalação do Chrome (Android) — atalho alternativo
        const handleBeforeInstallPrompt = (e: any) => {
            e.preventDefault();
            setDeferredPrompt(e);
        };
        window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

        // 2. Detect Platform
        const userAgent = window.navigator.userAgent.toLowerCase();
        const isIos = /iphone|ipad|ipod/.test(userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS detection
        const isAndroid = /android/.test(userAgent);

        if (isIos) setPlatform('ios');
        else if (isAndroid) setPlatform('android');

        // 3. Show on mobile or if forced
        if (isIos || isAndroid || forceShow) {
            if (forceShow && !isIos && !isAndroid) setPlatform('ios'); // Default to iOS visual for desktop debug

            const timer = setTimeout(() => {
                setShow(true);
                console.log("PWA Overlay: Active on platform", isIos ? 'ios' : (isAndroid ? 'android' : 'forced'));
            }, forceShow ? 100 : 1500);
            return () => {
                clearTimeout(timer);
                window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
            };
        }

        return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    }, []);

    const handleAndroidInstall = async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            setShow(false);
        }
        setDeferredPrompt(null);
    };

    if (!show) return null;

    return (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-end sm:justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
            <div className="w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl overflow-hidden transform transition-all animate-slide-up border border-white/20">
                {/* Close button - discreet */}
                <button
                    onClick={() => setShow(false)}
                    className="absolute top-6 right-6 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors"
                >
                    <XIcon className="w-5 h-5" />
                </button>

                <div className="p-6 pt-8">
                    <div className="flex justify-center mb-6">
                        <div className="relative">
                            <div className="absolute -inset-6 bg-indigo-500/10 rounded-full blur-2xl animate-pulse"></div>
                            <div className="bg-white p-2 rounded-[2rem] shadow-xl relative border border-gray-100">
                                <img
                                    src="/condo-logo-new.png"
                                    alt="Logo Condomínio"
                                    className="w-24 h-24 object-contain"
                                />
                                <div className="absolute -bottom-2 -right-2 bg-indigo-600 p-2 rounded-2xl shadow-lg border-2 border-white">
                                    <DownloadIcon className="w-4 h-4 text-white" />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="text-center space-y-2">
                        <h2 className="text-xl font-black text-gray-900 tracking-tight leading-tight">
                            Instale o App do Condomínio
                        </h2>
                        <p className="text-sm text-gray-500 font-medium leading-tight px-2">
                            Pelo navegador você <strong className="text-gray-700">não recebe as notificações</strong> de reservas, lista de espera e comunicados. Instale o app para não perder nada.
                        </p>
                    </div>

                    <div className="mt-6 space-y-3">
                        {platform === 'ios' && inAppBrowser && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[11px] text-amber-900 font-semibold leading-snug">
                                ⚠️ Você abriu o link dentro de outro app (ex.: WhatsApp). Toque nos <strong>3 pontinhos</strong> ou no ícone da bússola e escolha <strong>"Abrir no Safari"</strong> antes de seguir os passos.
                            </div>
                        )}
                        {iosTooOld && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[11px] text-amber-900 font-semibold leading-snug">
                                ⚠️ Seu iPhone está com o iOS {iosVersion}. As notificações só funcionam a partir do iOS 16.4. Atualize em <strong>Ajustes → Geral → Atualização de Software</strong>.
                            </div>
                        )}
                        {platform === 'ios' ? (
                            <div className="bg-gray-50 rounded-[2rem] p-5 border border-gray-100 shadow-inner">
                                <p className="text-[11px] font-black text-indigo-500 mb-4 text-center uppercase tracking-widest bg-white/50 py-1.5 rounded-full border border-indigo-100/50">
                                    Passo a passo no seu celular 🧭
                                </p>
                                <div className="space-y-4">
                                    <div className="flex items-start gap-3">
                                        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs mt-0.5 shadow-md">1</div>
                                        <div className="space-y-0.5">
                                            <p className="text-xs text-gray-900 font-extrabold">Abrir o Menu</p>
                                            <p className="text-[10px] text-gray-500 leading-tight">No <strong>Chrome</strong>, toque nos <strong>3 pontinhos</strong>. No <strong>Safari</strong>, toque na <strong>setinha</strong> <ShareIcon className="w-3 h-3 inline text-blue-500" />.</p>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-3">
                                        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs mt-0.5 shadow-md">2</div>
                                        <div className="space-y-0.5">
                                            <p className="text-xs text-gray-900 font-extrabold">Compartilhar e Mais</p>
                                            <p className="text-[10px] text-gray-500 leading-tight">Clique em <strong>Compartilhar</strong>, role até o fim e se necessário clique em <strong>'Mais...'</strong>.</p>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-3">
                                        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs mt-0.5 shadow-md">3</div>
                                        <div className="space-y-0.5">
                                            <p className="text-xs text-gray-900 font-extrabold">Adicionar à Tela de Início</p>
                                            <p className="text-[10px] text-gray-500 leading-tight">Toque em <strong>Adicionar à Tela de Início</strong> <PlusSquareIcon className="w-3 h-3 inline text-gray-700" /> e confirme clicando em 'Adicionar'.</p>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-3">
                                        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs mt-0.5 shadow-md">4</div>
                                        <div className="space-y-0.5">
                                            <p className="text-xs text-gray-900 font-extrabold">Abra pelo novo ícone</p>
                                            <p className="text-[10px] text-gray-500 leading-tight">Feche o navegador, abra o app pelo <strong>ícone na tela do celular</strong>, faça login e toque em <strong>Permitir</strong> quando ele pedir para enviar notificações.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <>
                            <a
                                href={PLAY_STORE_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full group relative flex items-center justify-between bg-indigo-600 text-white p-4 rounded-3xl font-bold shadow-xl shadow-indigo-200 hover:bg-indigo-700 transition-all active:scale-95 overflow-hidden"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-white/20 rounded-xl">
                                        <DownloadIcon className="w-5 h-5" />
                                    </div>
                                    <span className="text-base">Baixar na Play Store</span>
                                </div>
                                <ChevronRightIcon className="w-5 h-5 opacity-50 group-hover:opacity-100 transition-all transform group-hover:translate-x-1" />
                            </a>
                            <p className="text-[10px] text-gray-500 text-center leading-tight px-2">
                                Depois de instalar, abra o app, faça login e toque em <strong>Permitir</strong> quando ele pedir para enviar notificações.
                            </p>
                            {deferredPrompt && (
                            <button
                                onClick={handleAndroidInstall}
                                className="w-full group relative flex items-center justify-between bg-white text-indigo-700 border border-indigo-200 p-3 rounded-3xl font-bold hover:bg-indigo-50 transition-all active:scale-95 overflow-hidden"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-indigo-50 rounded-xl">
                                        <DownloadIcon className="w-4 h-4" />
                                    </div>
                                    <span className="text-sm">Ou instalar atalho sem a Play Store</span>
                                </div>
                                <ChevronRightIcon className="w-5 h-5 opacity-50 group-hover:opacity-100 transition-all transform group-hover:translate-x-1" />
                            </button>
                            )}
                            </>
                        )}

                        <button
                            onClick={() => setShow(false)}
                            className="w-full py-2 text-[11px] font-black text-gray-400 hover:text-gray-600 transition-colors uppercase tracking-[0.2em]"
                        >
                            Continuar pelo navegador
                            <span className="block normal-case tracking-normal font-semibold text-[10px] mt-0.5">(sem notificações)</span>
                        </button>
                    </div>
                </div>

                <div className="bg-indigo-50/30 p-3 border-t border-indigo-50 flex items-center justify-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse"></div>
                    <p className="text-[9px] font-bold text-indigo-400 uppercase tracking-widest">
                        Sistema de Gestão Condominial
                    </p>
                </div>
            </div>
        </div>
    );
};

export default PWAInstallOverlay;
