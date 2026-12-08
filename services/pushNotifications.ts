import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { messagingPromise, vapidKey } from "./firebase";
import { getToken, deleteToken, onMessage } from "firebase/messaging";
import { supabase } from "./supabase";

export type PushPermissionResult =
    | { status: 'granted'; token: string }
    | { status: 'denied' }
    | { status: 'blocked' }
    | { status: 'unsupported' }
    | { status: 'error'; detail?: string };

export const requestPushPermission = async (
    userId: string,
    customRegistration?: ServiceWorkerRegistration
): Promise<PushPermissionResult> => {
    // 📱 SUPORTE PARA APP NATIVO ANDROID (CAPACITOR)
    if (Capacitor.isNativePlatform()) {
        try {
            console.log("📱 [Push] Plataforma Nativa detectada (Capacitor/Android)");
            let permStatus = await PushNotifications.checkPermissions();
            if (permStatus.receive === 'prompt') {
                permStatus = await PushNotifications.requestPermissions();
            }

            if (permStatus.receive !== 'granted') {
                console.warn("❌ Permissão de Notificação negada no Android Nativo.");
                return { status: 'denied' };
            }

            await PushNotifications.removeAllListeners();

            await PushNotifications.addListener('registration', async (token) => {
                console.log("✅ [Push Nativo] Token FCM obtido:", token.value);
                const { error: tokenError } = await supabase
                    .from("user_push_tokens")
                    .upsert({ user_id: userId, token: token.value }, { onConflict: "token" });

                if (tokenError) {
                    console.error("❌ Erro ao salvar token nativo no Supabase:", tokenError.message);
                } else {
                    console.log("💾 Token nativo sincronizado no Supabase para usuário:", userId);
                }

                await supabase
                    .from("profiles")
                    .update({ push_enabled: true })
                    .eq("id", userId);
            });

            await PushNotifications.addListener('registrationError', (err) => {
                console.error("❌ Erro no registro de Push Nativo:", err.error);
            });

            await PushNotifications.addListener('pushNotificationReceived', (notification) => {
                console.log("🔥 [Push Nativo Recebido em Foreground]:", notification);
            });

            await PushNotifications.register();
            return { status: 'granted', token: 'native' };
        } catch (nativeErr: any) {
            console.error("❌ Erro ao inicializar Push Nativo no Android:", nativeErr);
            return { status: 'error', detail: `Registro nativo: ${nativeErr?.message || nativeErr}` };
        }
    }

    if (!("Notification" in window)) {
        console.warn("❌ Notificações não suportadas neste navegador.");
        return { status: 'unsupported' };
    }

    if (Notification.permission === "denied") {
        console.warn("❌ Permissão já bloqueada no navegador.");
        return { status: 'blocked' };
    }

    try {
        // ... já verificado no Header, mas garantimos aqui
        let permission: NotificationPermission = Notification.permission;

        if (permission === "default") {
            permission = await Notification.requestPermission();
        }

        if (permission !== "granted") {
            return { status: 'denied' };
        }

        const messaging = await messagingPromise;
        if (!messaging) return { status: 'unsupported' };


        // --- MELHORIA SOS: PWA Controller Sync ---
        let registration = customRegistration;
        if (!registration) {
            registration = await navigator.serviceWorker.getRegistration('/');
            // Sem service worker instalado (ex.: app recém-instalado no iPhone):
            // instala agora em vez de esperar para sempre.
            if (!registration) {
                console.warn("⚠️ Nenhum service worker encontrado. Registrando agora...");
                registration = await navigator.serviceWorker.register("/sw-sos-v2.js?v=2.1");
            }
        }

        // Aguarda ativação
        let attempts = 0;
        while (!registration.active && attempts < 15) {
            await new Promise(r => setTimeout(r, 500));
            attempts++;
        }

        if (!registration.active) return { status: 'error', detail: 'Service worker não ficou ativo (recarregue o app e tente de novo).' };

        // Fallback para quando o SW está ativo mas não controla a página
        if (!navigator.serviceWorker.controller) {
            console.warn("⚠️ Página sem controller. Isso pode falhar no PWA.");
            // Não bloqueamos, mas avisamos no log
        }

        console.log("⏳ Solicitando Token FCM no escopo:", registration.scope);

        let token = "";
        try {
            token = await getToken(messaging, {
                vapidKey,
                serviceWorkerRegistration: registration
            });
        } catch (tokenErr: any) {
            console.error("❌ Erro na tentativa primária de token:", tokenErr.message);
            // Se falhou por falta de SW, tentamos o método "root" pronto
            if (tokenErr.message?.includes("service worker")) {
                const readyReg = await navigator.serviceWorker.ready;
                token = await getToken(messaging, {
                    vapidKey,
                    serviceWorkerRegistration: readyReg
                });
            } else {
                throw tokenErr; // Re-joga se for outro erro
            }
        }

        if (!token) return { status: 'error', detail: 'O Firebase não devolveu um cadastro (token vazio).' };

        // 🔄 Se o servidor apagou este cadastro (o Google avisou que ele morreu),
        // descarta o cadastro antigo guardado no aparelho e pede um novo.
        try {
            const lastToken = localStorage.getItem("push_token_last");
            if (lastToken === token) {
                const { data: existing, error: checkError } = await supabase
                    .from("user_push_tokens")
                    .select("token")
                    .eq("token", token)
                    .maybeSingle();
                if (!checkError && !existing) {
                    console.warn("♻️ Cadastro de push expirado. Gerando um novo...");
                    await deleteToken(messaging);
                    const fresh = await getToken(messaging, {
                        vapidKey,
                        serviceWorkerRegistration: registration
                    });
                    if (fresh) token = fresh;
                }
            }
            localStorage.setItem("push_token_last", token);
        } catch (refreshErr) {
            console.warn("Não foi possível verificar o cadastro de push:", refreshErr);
        }

        console.log("✅ Token obtido:", token.substring(0, 10) + "...");
        const { error: tokenError } = await supabase
            .from("user_push_tokens")
            .upsert({ user_id: userId, token: token }, { onConflict: "token" });

        if (tokenError) {
            console.error("❌ Erro ao salvar token no Supabase:", tokenError.message);
            return { status: 'error', detail: `Erro ao salvar o cadastro no banco: ${tokenError.message}` };
        } else {
            console.log("💾 Token sincronizado no Supabase para usuário:", userId);
        }

        const { error: profileError } = await supabase
            .from("profiles")
            .update({ push_enabled: true })
            .eq("id", userId);

        if (profileError) {
            console.error("❌ Erro ao atualizar push_enabled no perfil:", profileError.message);
        }

        return { status: 'granted', token };

    } catch (error: any) {
        console.error("❌ ERRO FINAL NO TOKEN:", error);
        return { status: 'error', detail: `${error?.name || 'Erro'}: ${error?.message || error}` };
    }
};

/**
 * Envia uma notificação push via Supabase Edge Function
 */
export const sendPushNotification = async (
    targetUserId: string | string[] | "all",
    title: string,
    body: string,
    data: any = {}
) => {
    try {
        // Forçamos o uso da URL correta se a variável estiver ausente
        const functionsUrl = import.meta.env.VITE_SUPABASE_FUNCTIONS_URL ||
            "https://hjrhipbzuzkxrzlffwlb.supabase.co/functions/v1";

        const bodyPayload: any = {
            title,
            body,
            data: { ...data, url: window.location.origin },
        };

        if (Array.isArray(targetUserId)) {
            bodyPayload.userIds = targetUserId;
        } else {
            bodyPayload.userId = targetUserId;
        }

        const response = await fetch(
            `${functionsUrl}/send-push-notification`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY!,
                },
                body: JSON.stringify(bodyPayload),
            }
        );
        const result = await response.json();
        console.log("✅ Servidor respondeu:", result);
        return result;
    } catch (error) {
        console.error("❌ Erro ao disparar Push Notification:", error);
        return { error };
    }
};

/**
 * Registra o listener para mensagens em foreground (app aberto)
 */
export const setupForegroundNotifications = async (onMessageReceived: (payload: any) => void) => {
    const messaging = await messagingPromise;
    if (!messaging) return;

    return onMessage(messaging, (payload) => {
        console.log("🔥 [FCM - FOREGROUND] Mensagem recebida:", payload);
        onMessageReceived(payload);
    });
};
