import React from 'react';
import {
  BookOpen,
  CalendarDays,
  Home,
  Layers,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { PublicTab } from '../types/portfolio';
import { useTheme } from '../context/ThemeContext';

interface TopBarProps {
  brandName: string;
  activeTab: PublicTab;
  showReflections: boolean;
  onSelectTab: (tab: PublicTab) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  brandName,
  activeTab,
  showReflections,
  onSelectTab,
}) => {
  const { theme, toggleTheme } = useTheme();

  const navItems: {
    id: PublicTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'inicio', label: 'Inicio', icon: Home },
    { id: 'materias', label: 'Materias', icon: Layers },
    { id: 'perfil', label: 'Perfil', icon: User },
    ...(showReflections
      ? [{ id: 'reflexiones' as const, label: 'Reflexiones', icon: BookOpen }]
      : []),
    { id: 'calendario', label: 'Calendario', icon: CalendarDays },
  ];

  return (
    <>
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-zinc-50/95 dark:bg-[#0B0B0D]/95 backdrop-blur-md border-b border-zinc-200 dark:border-[#24242C]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('inicio')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 hover:text-orange-600 dark:hover:text-orange-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {brandName || 'Portafolio Docente'}
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-zinc-950 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`absolute left-0 right-0 -bottom-[17px] h-[2px] bg-orange-500 transition-opacity duration-200 ${
                      isActive ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme switcher */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] text-zinc-800 dark:text-zinc-200 hover:border-orange-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Tema claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-orange-600 shrink-0" />
                  <span>Tema oscuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Bottom Nav */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-50/98 dark:bg-[#0B0B0D]/98 backdrop-blur-md border-t border-zinc-200 dark:border-[#24242C]"
      >
        <div
          className="grid max-w-lg mx-auto"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center py-2 px-1 min-h-[54px] text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="mt-1 whitespace-nowrap truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
