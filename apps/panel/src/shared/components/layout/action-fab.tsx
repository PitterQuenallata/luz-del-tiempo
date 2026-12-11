import React from 'react';
import { Plus, Layers, LogOut, type LucideIcon } from 'lucide-react';
import { UserIcon } from '@animateicons/react/lucide';
import { useSignOut } from '../../../modules/auth/hooks/use-session';
import { navItemsVisibles } from '../../lib/navigation';
import { useSound } from '../../context/sound-context';
import { useLayout } from '../../context/layout-context';
import { cn } from '../../lib/utils';

interface ActionFabProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

interface Accion {
  id: string;
  label: string;
  icon: LucideIcon | typeof UserIcon;
  animated?: boolean;
  primary?: boolean;
  peligro?: boolean;
  activo?: boolean;
  hacer: () => void;
}

// Botón flotante: menú completo, los módulos que el usuario puede ver, su perfil y salir
export const ActionFab: React.FC<ActionFabProps> = ({ currentPath, onNavigate }) => {
  const { play } = useSound();
  const signOut = useSignOut();
  const { preset, isFabOpen, setIsFabOpen, setIsDrawerOpen } = useLayout();
  const basePath = currentPath.split('?')[0];

  if (preset !== 'action-fab') return null;

  const actions: Accion[] = [
    { id: 'menu', label: 'Menú completo', icon: Layers, primary: true, hacer: () => setIsDrawerOpen(true) },
    ...navItemsVisibles().map((item) => ({
      id: item.id,
      label: item.title,
      icon: item.icon,
      activo: basePath === item.path || (item.path === '/dashboard' && basePath === '/'),
      hacer: () => onNavigate(item.path),
    })),
    { id: 'perfil', label: 'Mi perfil', icon: UserIcon, animated: true, activo: basePath === '/perfil', hacer: () => onNavigate('/perfil') },
    { id: 'salir', label: 'Cerrar sesión', icon: LogOut, peligro: true, hacer: () => signOut.mutate() },
  ];

  const handleToggle = () => {
    play('pop');
    setIsFabOpen(!isFabOpen);
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end">
      {isFabOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => {
              play('click');
              setIsFabOpen(false);
            }}
          />
          <div className="relative mb-3 flex max-h-[calc(100vh-7rem)] flex-col items-end gap-1.5 overflow-y-auto no-scrollbar z-40 animate-in fade-in slide-in-from-bottom-4 duration-200">
            {actions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    play('click');
                    setIsFabOpen(false);
                    act.hacer();
                  }}
                  className={cn(
                    'flex items-center gap-2.5 px-3.5 py-2 rounded-2xl border shadow-lg transition-all active:scale-95 text-xs font-medium cursor-pointer group shrink-0',
                    act.primary
                      ? 'border-primary/50 bg-primary text-primary-foreground shadow-primary/20'
                      : act.activo
                        ? 'border-primary/40 bg-card/95 backdrop-blur-xl text-primary font-semibold'
                        : 'border-border/80 bg-card/95 backdrop-blur-xl hover:bg-muted/80 text-card-foreground'
                  )}
                >
                  <span className={cn(act.primary ? 'font-semibold' : act.peligro ? 'text-destructive' : act.activo ? 'text-primary' : 'text-foreground')}>
                    {act.label}
                  </span>
                  <div
                    className={cn(
                      'h-7 w-7 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110',
                      act.primary ? 'bg-black/20 text-white' : act.peligro ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'
                    )}
                  >
                    {act.animated ? <Icon size={16} /> : <Icon className="h-3.5 w-3.5" />}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={handleToggle}
        title="Menú"
        aria-label="Menú"
        className={cn(
          'relative z-40 h-12 w-12 rounded-2xl bg-primary text-primary-foreground shadow-lg flex items-center justify-center transition-all duration-200 hover:opacity-95 active:scale-95 cursor-pointer',
          isFabOpen && 'bg-zinc-800 text-white rotate-45'
        )}
      >
        <Plus className="h-6 w-6 stroke-[2.5px] transition-transform duration-300" />
      </button>
    </div>
  );
};
