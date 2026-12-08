import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../services/supabase';
import { requestPushPermission, sendPushNotification } from '../services/pushNotifications';
import { isIOS, isStandalone } from '../utils/pushSupport';
import { XIcon } from './Icons';

type StepStatus = 'ok' | 'warn' | 'fail' | 'info';
interface Step { label: string; status: StepStatus; detail: string; }

const icon: Record<StepStatus, string> = { ok: '✅', warn: '⚠️', fail: '❌', info: 'ℹ️' };

const getIosVersion = (): number | null => {
    const m = navigator.userAgent.match(/OS (\d+)_(\d+)/);
    return m ? parseFloat(`${m[1]}.${m[2]}`) : null;
};

interface Props {
    userId: string;
    onClose: () => void;
}

/**
 * Tela que testa, passo a passo, se ESTE aparelho consegue receber notificações
 * e mostra na tela onde o processo falha.
 */
const NotificationDiagnostics: React.FC<Props> = ({ userId, onClose }) => {
    const [steps, setSteps] = useState<Step[]>([]);
    const [running, setRunning] = useState(false);
    const [done, setDone] = useState(false);

    const run = async () => {
        setRunning(true);
        setDone(false);
        const out: Step[] = [];
        const push = (s: Step) => { out.push(s); setSteps([...out]); };

        // 1) Aparelho
        const native = Capacitor.isNativePlatform();
        const ios = isIOS();
        const standalone = isStandalone();
        const iosVersion = ios ? getIosVersion() : null;
        push({
            label: 'Aparelho',
            status: 'info',
            detail: native ? 'App Android (Play Store)'
                : ios ? `iPhone/iPad${iosVersion ? ` (iOS ${iosVersion})` : ''} — ${standalone ? 'aberto pelo ícone da Tela de Início' : 'aberto no navegador'}`
                    : /Android/i.test(navigator.userAgent) ? `Android — ${standalone ? 'app instalado' : 'navegador'}` : 'Computador / outro',
        });

        if (ios && !standalone) {
            push({ label: 'Instalação', status: 'fail', detail: 'No iPhone, as notificações só funcionam com o app instalado na Tela de Início e aberto pelo ícone.' });
            setRunning(false); setDone(true); return;
        }
        if (ios && iosVersion !== null && iosVersion < 16.4) {
            push({ label: 'Versão do iOS', status: 'fail', detail: 'É preciso iOS 16.4 ou mais novo. Atualize em Ajustes → Geral → Atualização de Software.' });
            setRunning(false); setDone(true); return;
        }

        // 2) Permissão + cadastro do aparelho
        if (!native) {
            const perm = 'Notification' in window ? Notification.permission : 'indisponível';
            push({
                label: 'Permissão (antes do teste)',
                status: perm === 'granted' ? 'ok' : perm === 'denied' ? 'fail' : 'warn',
                detail: perm === 'granted' ? 'Notificações permitidas.'
                    : perm === 'denied' ? 'Notificações BLOQUEADAS. No iPhone: Ajustes → Notificações → (app do condomínio) → Permitir. No Android: configurações do site/app.'
                        : perm === 'default' ? 'Ainda não perguntado — o app vai pedir agora.' : 'Este navegador não suporta notificações.',
            });
            const regs = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
            push({
                label: 'Serviço de fundo (service worker)',
                status: regs.length ? 'ok' : 'warn',
                detail: regs.length ? regs.map(r => (r.active?.scriptURL || r.installing?.scriptURL || '?').split('/').pop()).join(', ') : 'Nenhum instalado ainda — o app vai instalar agora.',
            });
        }

        const result = await Promise.race([
            requestPushPermission(userId),
            new Promise<any>(resolve => setTimeout(() => resolve({ status: 'error', detail: 'Tempo esgotado (20s) ao cadastrar o aparelho.' }), 20000)),
        ]);
        push({
            label: 'Cadastro deste aparelho',
            status: result.status === 'granted' ? 'ok' : 'fail',
            detail: result.status === 'granted' ? 'Aparelho cadastrado para receber notificações.'
                : result.status === 'denied' ? 'Permissão negada. Permita as notificações nos ajustes do celular.'
                    : result.status === 'blocked' ? 'Notificações bloqueadas nos ajustes do celular/navegador.'
                        : result.status === 'unsupported' ? 'Este navegador não suporta notificações.'
                            : `Falhou: ${result.detail || 'erro desconhecido'}`,
        });

        // 3) Confere no banco
        const { count, error: countError } = await supabase
            .from('user_push_tokens')
            .select('token', { count: 'exact', head: true })
            .eq('user_id', userId);
        push({
            label: 'Cadastros salvos na sua conta',
            status: countError ? 'warn' : count ? 'ok' : 'fail',
            detail: countError ? `Não foi possível conferir: ${countError.message}` : `${count || 0} aparelho(s).`,
        });

        // 4) Envia um teste para mim
        if (result.status === 'granted') {
            const res: any = await sendPushNotification(userId, 'Teste de notificação ✅', 'Se você está vendo isto, as notificações funcionam neste aparelho!');
            const results: any[] = res?.results || [];
            const delivered = results.filter(r => r.status === 200).length;
            push({
                label: 'Envio de teste',
                status: delivered > 0 ? 'ok' : 'fail',
                detail: res?.error ? `Erro no servidor: ${res.error}`
                    : results.length === 0 ? (res?.message || 'Nenhum aparelho para enviar.')
                        : `Entregue ao Google para ${delivered} de ${results.length} aparelho(s).` +
                        (delivered > 0 ? ' A notificação deve aparecer em alguns segundos (bloqueie a tela para ver).' :
                            ` Resposta: ${results.map(r => r.response?.error?.message || r.error || r.status).join(' | ')}`),
            });
        }

        setRunning(false);
        setDone(true);
    };

    return (
        <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center p-4 bg-black/50" onClick={onClose}>
            <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-5 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-3">
                    <h3 className="text-base font-black text-gray-900">Testar notificações</h3>
                    <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-700"><XIcon className="w-5 h-5" /></button>
                </div>
                <p className="text-xs text-gray-500 mb-4">
                    Verifica se este aparelho consegue receber notificações e envia um teste para você.
                </p>

                {steps.length > 0 && (
                    <ul className="space-y-2 mb-4">
                        {steps.map((s, i) => (
                            <li key={i} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                                <p className="text-xs font-bold text-gray-800">{icon[s.status]} {s.label}</p>
                                <p className="text-[11px] text-gray-600 mt-0.5 break-words">{s.detail}</p>
                            </li>
                        ))}
                    </ul>
                )}

                <button
                    onClick={run}
                    disabled={running}
                    className="w-full py-3 rounded-2xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 active:scale-95 transition-all disabled:opacity-50"
                >
                    {running ? 'Testando...' : done ? 'Testar de novo' : 'Iniciar teste'}
                </button>
                {done && (
                    <p className="text-[10px] text-gray-400 text-center mt-2">
                        Se algo deu ❌, tire um print desta tela e envie para a administração.
                    </p>
                )}
            </div>
        </div>
    );
};

export default NotificationDiagnostics;
