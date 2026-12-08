import React, {
  createContext,
  useState,
  useEffect,
  ReactNode,
  useContext,
} from "react";

import { supabase } from "../services/supabase";
import { User } from "../types";

interface AuthContextType {
  currentUser: User | null;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  register: (data: Omit<User, "id">) => Promise<{ success: boolean; message?: string }>;
  loadingAuth: boolean;
}

const CPF_TAKEN_MSG =
  "Este CPF já está cadastrado no app. Você já tem uma conta: volte e faça login com seu usuário e senha. Se não lembrar o usuário, fale com a administração.";
const USERNAME_TAKEN_MSG =
  "Este nome de usuário já está em uso. Escolha outro ou, se a conta for sua, faça login.";

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // BUSCA PERFIL DO USUÁRIO NO SUPABASE
  const fetchUserProfile = async (uid: string) => {
    console.log("🔍 [AuthContext] fetchUserProfile iniciando para UID:", uid);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", uid)
        .single();

      if (error) {
        console.error("❌ [AuthContext] Erro ao buscar perfil no Supabase:", error);
        setCurrentUser(null);
        return;
      }

      if (data) {
        console.log("🔍 [AuthContext] Perfil encontrado no banco:", data);
        
        // Se o usuário não estiver aprovado, fazemos o signout automático no banco
        if (!data.is_approved) {
          console.warn("⚠️ [AuthContext] Usuário pendente de aprovação detectado no fetchUserProfile. Deslogando...");
          await supabase.auth.signOut();
          setCurrentUser(null);
          return;
        }

        const formattedUser: User = {
          id: data.id,
          name: data.name,
          username: data.username,
          cpf: data.cpf,
          houseNumber: Number(data.house_number),
          role: data.role.toLowerCase() as any, // Mapeia 'ADMIN'/'MORADOR' para 'admin'/'morador'
          email: data.email,
          phone: data.phone || "",
          isApproved: !!data.is_approved
        };
        console.log("🔍 [AuthContext] formattedUser gerado:", formattedUser);
        setCurrentUser(formattedUser);
      } else {
        console.warn("⚠️ [AuthContext] Perfil retornado vazio (null) para UID:", uid);
        setCurrentUser(null);
      }
    } catch (error) {
      console.error("❌ [AuthContext] Erro fatal ao buscar perfil:", error);
      setCurrentUser(null);
    }
  };

  // LISTENER DE AUTH DO SUPABASE
  useEffect(() => {
    console.log("🔌 [AuthContext] Inicializando listener do Auth...");
    // Busca sessão inicial
    supabase.auth.getSession().then(({ data: { session } }) => {
      console.log("🔌 [AuthContext] getSession resolvido. Sessão:", session?.user?.id ? "Sim" : "Não");
      if (session?.user) {
        fetchUserProfile(session.user.id).finally(() => setLoadingAuth(false));
      } else {
        setCurrentUser(null);
        setLoadingAuth(false);
      }
    });

    // Escuta mudanças de sessão
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log(`🔌 [AuthContext] onAuthStateChange disparado! Evento: ${event}, User UID: ${session?.user?.id || 'Nenhum'}`);
      setTimeout(async () => {
        if (session?.user) {
          await fetchUserProfile(session.user.id);
        } else {
          console.log("🔌 [AuthContext] Sem usuário na sessão, definindo currentUser para null.");
          setCurrentUser(null);
        }
        setLoadingAuth(false);
      }, 0);
    });

    return () => {
      console.log("🔌 [AuthContext] Desinscrevendo listener do Auth...");
      subscription.unsubscribe();
    };
  }, []);

  // TRANSFORMA username → email válido para o Supabase (para evitar domínio inválido)
  const usernameToEmail = (username: string) =>
    `${username.toLowerCase().replace(/\s+/g, "")}.ps1@gmail.com`;

  // LOGIN -------------------------------------------------------
  const login = async (username: string, password: string): Promise<boolean> => {
    console.log(`⏳ [AuthContext] Iniciando login para usuário '${username}'...`);
    try {
      const email = usernameToEmail(username);
      console.log(`⏳ [AuthContext] Email gerado: ${email}`);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        console.error("❌ [AuthContext] signInWithPassword retornou erro:", error.message);
        throw error;
      }

      // 1) Busca o perfil correspondente no banco para validar se está aprovado
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("is_approved")
        .eq("id", data.user.id)
        .single();

      if (profileError) {
        console.error("❌ [AuthContext] Erro ao buscar perfil na validação:", profileError);
        await supabase.auth.signOut();
        throw new Error("Erro ao carregar os dados de perfil.");
      }

      if (profile && !profile.is_approved) {
        console.warn(`⚠️ [AuthContext] Usuário '${username}' (UID: ${data.user.id}) tentou logar mas não está aprovado.`);
        await supabase.auth.signOut();
        throw new Error("Sua conta ainda não foi aprovada pelo síndico. Por favor, aguarde a liberação.");
      }

      console.log("✅ [AuthContext] signInWithPassword resolvido com sucesso!");
      return true;
    } catch (err) {
      console.error("❌ [AuthContext] Erro capturado no login:", err);
      throw err; // Lança o erro para que o formulário pegue no catch
    }
  };

  // LOGOUT --------------------------------------------------------
  const logout = async () => {
    try {
      console.log("🔌 [AuthContext] Efetuando logout no Supabase...");
      await supabase.auth.signOut();
    } catch (err) {
      console.error("❌ [AuthContext] Erro ao sair Supabase:", err);
    } finally {
      // Sempre define o usuário atual como null para garantir que a interface atualize e limpa a URL se necessário
      setCurrentUser(null);
      if (typeof window !== "undefined" && window.location.search) {
        window.history.replaceState({}, "", window.location.pathname);
      }
      console.log("🔌 [AuthContext] Logout concluído e estado local do usuário limpo.");
    }
  };

  // REGISTRO ------------------------------------------------------
  const register = async (
    data: Omit<User, "id">
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const email = usernameToEmail(data.username);
      const cleanCpf = data.cpf.replace(/\D/g, "");

      // 0) Verifica antes se o CPF ou o usuário já existem (mensagem clara para o morador)
      const { data: check, error: checkError } = await supabase.rpc(
        "check_signup_availability",
        { p_cpf: cleanCpf, p_username: data.username }
      );
      if (!checkError && check) {
        if (check.cpf_taken) {
          return { success: false, message: CPF_TAKEN_MSG };
        }
        if (check.username_taken) {
          return { success: false, message: USERNAME_TAKEN_MSG };
        }
      }

      // 1) Cria no Supabase Auth (O Trigger handle_new_user cria o perfil no banco automaticamente)
      const { error } = await supabase.auth.signUp({
        email,
        password: data.password || cleanCpf,
        options: {
          data: {
            name: data.name,
            username: data.username,
            cpf: cleanCpf,
            houseNumber: String(data.houseNumber),
            phone: data.phone || "",
            role: data.role.toUpperCase(),
            is_approved: false, // Criado como pendente de aprovação
          },
        },
      });

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      console.error("Erro ao registrar no Supabase:", err);

      let msg = "Erro ao cadastrar usuário.";
      const errMsg = err?.message?.toLowerCase() || '';

      if (errMsg.includes("already registered") || errMsg.includes("already exists") || errMsg.includes("profiles_username_key")) {
        msg = USERNAME_TAKEN_MSG;
      } else if (errMsg.includes("profiles_cpf_key") || (errMsg.includes("duplicate key") && errMsg.includes("cpf"))) {
        msg = CPF_TAKEN_MSG;
      } else if (errMsg.includes("database error saving new user")) {
        msg = "Não foi possível concluir o cadastro. Provavelmente este CPF ou nome de usuário já está cadastrado. Tente fazer login com sua conta existente ou fale com a administração.";
      } else if (errMsg.includes("weak password") || errMsg.includes("should be at least")) {
        msg = "A senha é muito fraca. Use pelo menos 6 caracteres.";
      } else if (err.message) {
        msg = err.message;
      }

      return { success: false, message: msg };
    }
  };

  return (
    <AuthContext.Provider value={{ currentUser, login, logout, register, loadingAuth }}>
      {children}
    </AuthContext.Provider>
  );
};

// Hook
export const useAuthContext = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthContext deve estar dentro de AuthProvider");
  return ctx;
};
