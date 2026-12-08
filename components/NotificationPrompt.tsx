import React, { useState, useEffect } from 'react';
import { BellIcon, XIcon } from './Icons';
import { requestPushPermission } from '../services/pushNotifications';
import { useAuth } from '../hooks/useAuth';
import { iosNeedsInstall } from '../utils/pushSupport';

const IOS_HINT_KEY = 'ios-install-hint-dismissed-at';

const NotificationPrompt: React.FC = () => {
    const { currentUser } = useAuth();
    const [showPrompt, setShowPrompt] = useState(false);
    const [loading, setLoading] = useState(false);
    const [showIosHint, setShowIosHint] = useState(false);

    useEffect(() => {
        if (!currentUser) return;

        // iPhone no Safari: só recebe notificações se instalar na Tela de Início
        if (iosNeedsInstall()) {
            const dismissedAt = Number(localStorage.getItem(IOS_HINT_KEY) || 0);
            // Volta a mostrar 7 dias depois de fechado
            if (Date.now() - dismissedAt > 7 * 24 * 60 * 60 * 1000) setShowIosHint(true);
            return;
        }

        // Verifica se a permissão já foi dada ou negada
        if ("Notification" in window) {
            if (Notification.permission === 'default') {
                setShowPrompt(true);
            }
        }
    }, [currentUser]);

    const handleEnable = async () => {
        if (!currentUser) return;
        setLoading(true);
        try {
            const result = await requestPushPermission(currentUser.id);
            if (result.status === 'granted') {
                setShowPrompt(false);
            }
        } catch (error) {
            console.error("Erro ao solicitar permissão:", error);
        } finally {
            setLoading(false);
        }
    };

    if (showIosHint) {
        return (
            <div className="mb-4 animate-fade-in">
                <div className="bg-indigo-600 rounded-3xl shadow-xl p-4 border border-indigo-500 text-white">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <div className="bg-white/20 p-2 rounded-2xl shrink-0">
                                <BellIcon className="h-6 w-6" />
                            </div>
                            <div>
                                <h4 className="font-black text-sm uppercase tracking-tight">Receba avisos no seu iPhone</h4>
                                <p className="text-indigo-100 text-xs font-medium mt-1">
                                    Para receber notificações (reservas, lista de espera, comunicados), instale o app:
                                </p>
                                <ol className="text-xs text-white mt-2 space-y-1 list-decimal list-inside font-medium">
                                    <li>Abra este site no <strong>Safari</strong>.</li>
                                    <li>Toque no botão <strong>Compartilhar</strong> (quadrado com seta ⬆️).</li>
                                    <li>Escolha <strong>"Adicionar à Tela de Início"</strong>.</li>
                                    <li>Abra o app pelo novo ícone e toque em <strong>Ativar notificações</strong>.</li>
                                </ol>
                            </div>
                        </div>
                        <button
                            onClick={() => {
                                localStorage.setItem(IOS_HINT_KEY, String(Date.now()));
                                setShowIosHint(false);
                            }}
                            className="text-indigo-200 p-1 hover:text-white transition-colors shrink-0"
                        >
                            <XIcon className="h-5 w-5" />
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (!showPrompt) return null;

    return (
        <div className="mb-4 animate-fade-in">
            <div className="bg-indigo-600 rounded-3xl shadow-xl p-4 flex items-center justify-between gap-4 border border-indigo-500">
                <div className="flex items-center gap-3">
                    <div className="bg-white/20 p-2 rounded-2xl text-white">
                        <BellIcon className="h-6 w-6" />
                    </div>
                    <div>
                        <h4 className="text-white font-black text-sm uppercase tracking-tight">Ativar Notificações</h4>
                        <p className="text-indigo-100 text-xs font-medium">Não perca os comunicados, boletos e avisos importantes.</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleEnable}
                        disabled={loading}
                        className="bg-white text-indigo-600 px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider hover:bg-indigo-50 active:scale-95 transition-all disabled:opacity-50"
                    >
                        {loading ? 'Ativando...' : 'Ativar'}
                    </button>
                    <button
                        onClick={() => setShowPrompt(false)}
                        className="text-indigo-200 p-2 hover:text-white transition-colors"
                    >
                        <XIcon className="h-5 w-5" />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default NotificationPrompt;
