import type { SweetAlertOptions } from '../components/ui/sweet-alert';

// Confirmaciones con SweetAlert (componente de la plantilla). Devuelve una promesa: true si confirma.
export type Eleccion = 'confirmar' | 'denegar' | 'cancelar';
type Solicitud = { opciones: Omit<SweetAlertOptions, 'onConfirm' | 'onCancel' | 'onDeny'>; resolver: (eleccion: Eleccion) => void };
type Anfitrion = (solicitud: Solicitud) => void;

let anfitrion: Anfitrion | null = null;

export const registrarAnfitrionConfirm = (fn: Anfitrion | null) => {
  anfitrion = fn;
};

export function confirmar(opciones: Omit<SweetAlertOptions, 'onConfirm' | 'onCancel' | 'onDeny'>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!anfitrion) return resolve(window.confirm(opciones.title));
    anfitrion({ opciones: { showCancelButton: true, confirmText: 'Confirmar', cancelText: 'Cancelar', ...opciones }, resolver: (e) => resolve(e === 'confirmar') });
  });
}

/** Tres salidas: confirmar, la segunda acción (botón rojo `denyText`) o cancelar (incluye cerrar con X o Escape). */
export function elegir(opciones: Omit<SweetAlertOptions, 'onConfirm' | 'onCancel' | 'onDeny' | 'showDenyButton'> & { denyText: string }): Promise<Eleccion> {
  return new Promise((resolve) => {
    if (!anfitrion) return resolve(window.confirm(opciones.title) ? 'confirmar' : 'cancelar');
    anfitrion({ opciones: { showCancelButton: true, showDenyButton: true, cancelText: 'Cancelar', ...opciones }, resolver: resolve });
  });
}
