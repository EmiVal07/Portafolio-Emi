import React, { useState } from 'react';
import { ArrowLeft, Lock, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { useTheme } from '../../context/ThemeContext';
import { ADMIN_EMAIL } from '../../types/portfolio';

interface AdminAuthGateProps {
  onGoPublic: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({ onGoPublic }) => {
  const { user, signInWithGoogle, signOutAccount } = usePortfolio();
  const { theme, toggleTheme } = useTheme();
  const [rememberSession, setRememberSession] = useState(true);

  const isWrongAccount = Boolean(user && user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase());

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0B0D] flex flex-col justify-between p-6">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onGoPublic}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a la página pública</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] text-zinc-800 dark:text-zinc-200 hover:border-orange-500/60 cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Tema claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-orange-600" />
              <span>Tema oscuro</span>
            </>
          )}
        </button>
      </div>

      <div className="max-w-md w-full mx-auto my-12 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-8 space-y-6">
        <div className="w-11 h-11 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-600 dark:text-orange-400">
          {isWrongAccount ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Acceso Privado · /admin
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white">
            Panel de Administración
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {isWrongAccount
              ? `Iniciaste sesión como ${user?.email}, pero este panel está reservado exclusivamente para la cuenta administradora autorizada.`
              : 'Inicia sesión con tu cuenta de Google para gestionar materias, subir trabajos, editar la página pública en vivo y administrar alertas de entrega.'}
          </p>
        </div>

        {isWrongAccount ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={signOutAccount}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Cambiar de cuenta de Google</span>
            </button>
            <button
              type="button"
              onClick={onGoPublic}
              className="w-full px-5 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-[#1D1D23] hover:bg-zinc-200 dark:hover:bg-[#27272F] rounded-xl transition-colors cursor-pointer"
            >
              Ir al portafolio público
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberSession}
                onChange={(e) => setRememberSession(e.target.checked)}
                className="accent-orange-600 w-4 h-4 rounded"
              />
              <span>Guardar inicio de sesión en este navegador</span>
            </label>
            <button
              type="button"
              onClick={() => signInWithGoogle(rememberSession)}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-xl transition-colors cursor-pointer min-h-[46px]"
            >
              <span>Iniciar sesión con Google</span>
            </button>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 text-center">
              Cuenta administradora vinculada: <span className="font-mono">{ADMIN_EMAIL}</span>
            </p>
          </div>
        )}
      </div>

      <div className="text-center text-xs text-zinc-500 dark:text-zinc-500">
        Protegido con autenticación de Google y reglas de seguridad en Firestore
      </div>
    </div>
  );
};
