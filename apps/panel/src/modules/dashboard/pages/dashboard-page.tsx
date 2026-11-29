import React from 'react';
import { Link } from '@tanstack/react-router';
import { Users, UserCheck, UserX, ShieldCheck, ExternalLink } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../shared/components/ui/card';
import { Migajas } from '../../../shared/components/layout/migajas';
import { useUsuarios, useRoles } from '../../usuarios/hooks/use-usuarios';
import { useSession } from '../../auth/hooks/use-session';
import { WEB_URL } from '../../../shared/lib/web-url';

interface Acceso {
  label: string;
  to: string;
  search?: Record<string, string>;
}

// Inicio: accesos directos a las tareas frecuentes según los permisos del usuario.
export const DashboardPage: React.FC = () => {
  const { data: session } = useSession();
  const permisos = session?.permisos ?? [];
  const puedeContenido = permisos.includes('contenido:editar');
  const puedeRadio = permisos.includes('estaciones:todas') || permisos.includes('estacion:propia');
  const puedeUsuarios = permisos.includes('usuarios:gestionar');

  // Las cifras de usuarios solo existen para quien los gestiona (si no, la API responde 403)
  const { data: usuarios = [] } = useUsuarios('vigentes', puedeUsuarios);
  const roles = useRoles(puedeUsuarios).data;

  const total = usuarios.length;
  const activos = usuarios.filter((u) => u.status === 'Activo').length;
  const inactivos = total - activos;

  const kpis = [
    { label: 'Usuarios', value: total, icon: Users, hint: 'Cuentas del panel' },
    { label: 'Activos', value: activos, icon: UserCheck, hint: 'Con acceso habilitado' },
    { label: 'Desactivados', value: inactivos, icon: UserX, hint: 'Sin acceso' },
    { label: 'Roles', value: roles.length, icon: ShieldCheck, hint: 'Roles configurados' },
  ];

  const accesos: Acceso[] = [
    ...(puedeContenido
      ? [
          { label: 'Editar el sitio web', to: '/sitio' },
          { label: 'Nueva noticia', to: '/sitio', search: { tab: 'noticias', editar: 'nueva' } },
          { label: 'Nueva actividad', to: '/sitio', search: { tab: 'agenda', editar: 'nueva' } },
          { label: 'Aviso «En vivo»', to: '/sitio', search: { tab: 'en-vivo' } },
        ]
      : []),
    ...(puedeRadio
      ? [
          { label: 'Emisoras y estaciones', to: '/emisoras' },
          { label: 'Medios de la radio', to: '/archivos' },
        ]
      : []),
    ...(puedeUsuarios
      ? [
          { label: 'Usuarios', to: '/usuarios' },
          { label: 'Roles y permisos', to: '/usuarios', search: { tab: 'roles' } },
        ]
      : []),
  ];

  return (
    <div className="space-y-8 pb-16">
      <div>
        <Migajas items={[{ label: 'Principal', to: '/dashboard' }, { label: 'Inicio' }]} />
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">
          Bienvenido{session?.name ? `, ${session.name.split(' ')[0]}` : ''}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Resumen del panel de La Luz del Tiempo.</p>
      </div>

      {puedeUsuarios && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {kpis.map((k) => {
            const Icon = k.icon;
            return (
              <Card key={k.label} className="border-border">
                <CardContent className="p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground font-medium">{k.label}</span>
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="font-mono text-3xl font-bold tabular-nums">{k.value}</div>
                  <span className="text-[11px] text-muted-foreground">{k.hint}</span>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Accesos rápidos</CardTitle>
          <CardDescription className="text-xs">Las tareas frecuentes, a un clic.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3 text-sm">
          {accesos.map((a) => (
            <Link key={a.label} to={a.to} search={a.search} className="px-4 py-2 rounded-xl border border-border hover:bg-muted/60">
              {a.label}
            </Link>
          ))}
          {puedeContenido && (
            <a
              href={WEB_URL}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl border border-border hover:bg-muted/60 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ver mi web
            </a>
          )}
          {accesos.length === 0 && !puedeContenido && (
            <p className="text-xs text-muted-foreground">Tu cuenta todavía no tiene secciones asignadas. Pide acceso a un administrador.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default DashboardPage;
