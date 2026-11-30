import React, { Suspense, lazy } from 'react';
import {
  createRouter,
  createRoute,
  createRootRouteWithContext,
  redirect,
  createHashHistory,
  RouterProvider,
  Outlet,
  Navigate,
  useLocation,
  useNavigate,
} from '@tanstack/react-router';
import { BlakorShell } from '../../shared/components/layout/blakor-shell';
import { IOSSpinner } from '../../components/ui/ios-spinner';
import { useSession, SESSION_QUERY_KEY } from '../../modules/auth/hooks/use-session';
import type { QueryClient } from '@tanstack/react-query';
import { luzApi } from '../../shared/api/luz-api';
import { queryClient } from '../providers/query-provider';

export interface RouterContext {
  queryClient: QueryClient;
}

// Guard de ruta: exige sesión (si no, login), cambio de contraseña inicial y el permiso indicado (si no, 403).
const exigirPermiso = (permiso?: string | string[]) => async ({ context }: { context: RouterContext }) => {
  let yo;
  try {
    yo = await context.queryClient.ensureQueryData({
      queryKey: SESSION_QUERY_KEY,
      queryFn: () => luzApi.me(),
      staleTime: 1000 * 60,
    });
  } catch {
    throw redirect({ to: '/login' });
  }
  // El cambio de contraseña inicial lo cubre el layout raíz (y el login); aquí solo permisos.
  const lista = Array.isArray(permiso) ? permiso : permiso ? [permiso] : [];
  if (lista.length && !lista.some((p) => yo.permisos.includes(p))) throw redirect({ to: '/403' });
};

// Fallback loader for smooth Apple-style deferred loading
function PageLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3 text-muted-foreground animate-in fade-in duration-200">
      <IOSSpinner size="md" />
      <span className="text-xs font-medium tracking-wide">Cargando módulo...</span>
    </div>
  );
}

const withSuspense = (LazyComponent: React.LazyExoticComponent<React.ComponentType<any>>) => {
  return function SuspenseWrappedRoute(props: any) {
    return (
      <Suspense fallback={<PageLoader />}>
        <LazyComponent {...props} />
      </Suspense>
    );
  };
};

// Route-level code splitting: drops initial bundle by >80%
const DashboardPage = withSuspense(lazy(() => import('../../modules/dashboard/pages/dashboard-page').then((m) => ({ default: m.DashboardPage }))));
const UsuariosPage = withSuspense(lazy(() => import('../../modules/usuarios/pages/usuarios-page').then((m) => ({ default: m.UsuariosPage }))));
const AuthCardFullscreenPage = withSuspense(lazy(() => import('../../modules/auth/pages/auth-card-fullscreen-page').then((m) => ({ default: m.AuthCardFullscreenPage }))));
const NewPasswordPage = withSuspense(lazy(() => import('../../modules/auth/pages/new-password-page').then((m) => ({ default: m.NewPasswordPage }))));
const SitioPage = withSuspense(lazy(() => import('../../modules/sitio/pages/sitio-page').then((m) => ({ default: m.SitioPage }))));
const EmisorasPage = withSuspense(lazy(() => import('../../modules/radio/pages/emisoras-page').then((m) => ({ default: m.EmisorasPage }))));
const ServidorRadioPage = withSuspense(lazy(() => import('../../modules/radio/pages/servidor-radio-page').then((m) => ({ default: m.ServidorRadioPage }))));
// Ruta antigua (#/configuracion-radio): lleva a la nueva para no romper enlaces guardados
const RedirigirServidorRadio: React.FC = () => {
  React.useEffect(() => { window.location.replace('#/servidor-radio'); }, []);
  return null;
};
const ArchivosPage = withSuspense(lazy(() => import('../../modules/radio/pages/archivos-page').then((m) => ({ default: m.ArchivosPage }))));
const EstacionPage = withSuspense(lazy(() => import('../../modules/radio/pages/estacion-page').then((m) => ({ default: m.EstacionPage }))));
const PlaylistEditorPage = withSuspense(lazy(() => import('../../modules/radio/pages/playlist-editor-page').then((m) => ({ default: m.PlaylistEditorPage }))));
const PagosPage = withSuspense(lazy(() => import('../../modules/pagos/pages/pagos-page').then((m) => ({ default: m.PagosPage }))));
const PerfilPage = withSuspense(lazy(() => import('../../modules/perfil/pages/perfil-page').then((m) => ({ default: m.PerfilPage }))));
const InformesPage = withSuspense(lazy(() => import('../../modules/informes/pages/informes-page').then((m) => ({ default: m.InformesPage }))));
const NotificacionesPage = withSuspense(lazy(() => import('../../modules/notificaciones/pages/notificaciones-page').then((m) => ({ default: m.NotificacionesPage }))));
const SistemaPage = withSuspense(lazy(() => import('../../modules/sistema/pages/sistema-page').then((m) => ({ default: m.SistemaPage }))));
const LogsPage = withSuspense(lazy(() => import('../../modules/logs/pages/logs-page').then((m) => ({ default: m.LogsPage }))));
const AuthErrorFullscreenPage = withSuspense(lazy(() => import('../../modules/auth/pages/auth-error-fullscreen-page').then((m) => ({ default: m.AuthErrorFullscreenPage }))));

// 1. Root Route with Shell Layout
const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: function RootLayout() {
    const location = useLocation();
    const navigate = useNavigate();
    const session = useSession();

    // Current path including search params
    const searchStr = location.searchStr || '';
    const fullPath = searchStr ? `${location.pathname}?${searchStr}` : location.pathname;

    const handleNavigate = (path: string) => {
      const cleanPath = path.replace(/^#/, '');
      const [to, query] = cleanPath.split('?');
      if (query) {
        const searchParams = Object.fromEntries(new URLSearchParams(query));
        navigate({ to, search: searchParams });
      } else {
        navigate({ to });
      }
    };

    // If viewing standalone fullscreen auth or error pages, omit BlakorShell
    const isStandalonePage =
      location.pathname === '/login' ||
      location.pathname === '/new-password' ||
      location.pathname === '/403' ||
      location.pathname === '/404' ||
      location.pathname === '/500';

    if (isStandalonePage) {
      return <Outlet />;
    }

    // Sin sesión no se entra al panel: se manda al login
    if (session.isPending) {
      return <PageLoader />;
    }
    if (session.isError) {
      return <Navigate to="/login" />;
    }
    // Primer ingreso: antes de usar el panel hay que cambiar la contraseña inicial
    if (session.data?.mustChangePassword) {
      return <Navigate to="/new-password" />;
    }

    return (
      <BlakorShell currentPath={fullPath} onNavigate={handleNavigate}>
        <Outlet />
      </BlakorShell>
    );
  },
  notFoundComponent: () => <AuthErrorFullscreenPage forcedCode="404" />,
});

// 2. Define All Route Nodes
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: DashboardPage,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  component: DashboardPage,
  beforeLoad: exigirPermiso('panel:acceso'),
});

const usuariosRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/usuarios',
  component: UsuariosPage,
  beforeLoad: exigirPermiso('usuarios:gestionar'),
});

// Todo el contenido de la web pública vive en /sitio con pestañas (?tab=…).
const sitioRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sitio',
  component: SitioPage,
  beforeLoad: exigirPermiso('contenido:editar'),
});

// Rutas viejas: caen en su pestaña de /sitio (los marcadores guardados siguen sirviendo).
const redireccionSitio = (path: string, tab: string, conservarTab = false) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: ({ location }) => {
      const tabViejo = conservarTab ? new URLSearchParams(location.searchStr ?? '').get('tab') : null;
      throw redirect({ to: '/sitio', search: { tab: tabViejo ?? tab } });
    },
  });

const rutasRedireccion = [
  redireccionSitio('/contenido', 'portada', true),
  redireccionSitio('/noticias', 'noticias'),
  redireccionSitio('/agenda', 'agenda'),
  redireccionSitio('/videos', 'videos'),
  redireccionSitio('/en-vivo', 'en-vivo'),
  redireccionSitio('/donaciones', 'donativo'),
  redireccionSitio('/datos-ministerio', 'datos'),
];

// Rutas viejas de edición de contenido: ahora el editor es un modal grande dentro de /sitio.
// /noticias/abc → /sitio?tab=noticias&editar=abc · /videos/series/abc → /sitio?tab=videos&serie=abc
const redirEditar = (path: string, tab: string, extra: 'editar' | 'serie', fijo?: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: ({ params }) => {
      const p = params as { id?: string };
      throw redirect({ to: '/sitio', search: { tab, [extra]: fijo ?? p.id ?? 'nueva' } });
    },
  });

const rutasRedireccionEdicion = [
  redirEditar('/contenido/portada/nueva', 'portada', 'editar', 'nueva'),
  redirEditar('/contenido/portada/$id', 'portada', 'editar'),
  redirEditar('/contenido/areas/nueva', 'areas', 'editar', 'nueva'),
  redirEditar('/contenido/areas/$id', 'areas', 'editar'),
  redirEditar('/contenido/personas/nueva', 'personas', 'editar', 'nueva'),
  redirEditar('/contenido/personas/$id', 'personas', 'editar'),
  redirEditar('/noticias/nueva', 'noticias', 'editar', 'nueva'),
  redirEditar('/noticias/$id', 'noticias', 'editar'),
  redirEditar('/agenda/nueva', 'agenda', 'editar', 'nueva'),
  redirEditar('/agenda/$id', 'agenda', 'editar'),
  redirEditar('/videos/nuevo', 'videos', 'editar', 'nueva'),
  redirEditar('/videos/$id', 'videos', 'editar'),
  redirEditar('/videos/series/nueva', 'videos', 'serie', 'nueva'),
  redirEditar('/videos/series/$id', 'videos', 'serie'),
];

// Páginas de edición que siguen como página propia (solo radio; el contenido del sitio web usa modales).
const paginaEdicion = (nombre: string) =>
  withSuspense(lazy(() => import('../../modules/gestion/pages/edicion-pages').then((m) => ({ default: (m as unknown as Record<string, React.ComponentType>)[nombre] }))));

// Radio: admin y superadmin gestionan todo; el responsable de una emisora de tercero, solo la suya (la API lo revisa)
const RADIO_ACCESO = ['estaciones:todas', 'estacion:propia'];

const rutasGestion = [
  { path: '/emisoras', component: EmisorasPage, permiso: RADIO_ACCESO },
  { path: '/archivos', component: ArchivosPage, permiso: RADIO_ACCESO },
  { path: '/estacion/$id', component: EstacionPage, permiso: RADIO_ACCESO },
  { path: '/playlists/nueva', component: PlaylistEditorPage, permiso: RADIO_ACCESO },
  { path: '/playlists/$id', component: PlaylistEditorPage, permiso: RADIO_ACCESO },
  { path: '/servidor-radio', component: ServidorRadioPage, permiso: RADIO_ACCESO },
  { path: '/configuracion-radio', component: RedirigirServidorRadio, permiso: RADIO_ACCESO },
  { path: '/emisoras/nueva', component: paginaEdicion('RadioEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/emisoras/$id', component: paginaEdicion('RadioEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/estaciones/nueva', component: paginaEdicion('EstacionEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/estaciones/$id', component: paginaEdicion('EstacionEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/estaciones/$id/programas/nuevo', component: paginaEdicion('ProgramaEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/estaciones/$id/programas/$programaId', component: paginaEdicion('ProgramaEdicionPage'), permiso: 'estaciones:todas' },
  { path: '/pagos', component: PagosPage, permiso: 'pagos:gestionar' },
];

const rutasGestionNodos = rutasGestion.map((r) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: r.path,
    component: r.component,
    beforeLoad: exigirPermiso(r.permiso),
  }),
);

const authCardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: AuthCardFullscreenPage,
});

const perfilRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/perfil',
  component: PerfilPage,
  beforeLoad: exigirPermiso(),
});

const informesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/informes',
  component: InformesPage,
  beforeLoad: exigirPermiso('estaciones:todas'),
});

const notificacionesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notificaciones',
  component: NotificacionesPage,
  beforeLoad: exigirPermiso('contenido:editar'),
});

const sistemaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sistema',
  component: SistemaPage,
  beforeLoad: exigirPermiso('sistema:respaldos'),
});

const logsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/logs',
  component: LogsPage,
  beforeLoad: exigirPermiso('logs:ver'),
});

const newPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/new-password',
  component: NewPasswordPage,
});

const forbiddenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/403',
  component: () => <AuthErrorFullscreenPage forcedCode="403" />,
});

const direct404Route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/404',
  component: () => <AuthErrorFullscreenPage forcedCode="404" />,
});

const direct500Route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/500',
  component: () => <AuthErrorFullscreenPage forcedCode="500" />,
});

// 3. Assemble Full Route Tree
const routeTree = rootRoute.addChildren([
  indexRoute,
  dashboardRoute,
  usuariosRoute,
  sitioRoute,
  ...rutasRedireccion,
  ...rutasRedireccionEdicion,
  ...rutasGestionNodos,
  newPasswordRoute,
  perfilRoute,
  logsRoute,
  sistemaRoute,
  notificacionesRoute,
  informesRoute,
  authCardRoute,
  forbiddenRoute,
  direct404Route,
  direct500Route,
]);

// 4. Create Router with Hash History
const hashHistory = createHashHistory();

export const router = createRouter({
  routeTree,
  history: hashHistory,
  context: { queryClient },
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

// 5. Main Type-Safe TanStack Router Root Component
export const AppRouter: React.FC = () => {
  return <RouterProvider router={router} />;
};
