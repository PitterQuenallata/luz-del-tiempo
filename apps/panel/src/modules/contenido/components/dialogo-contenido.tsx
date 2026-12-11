import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '../../../shared/components/ui/button';

// 'pagina': el formulario se muestra como página de edición (lo normal).
// 'modal': sigue como ventana emergente (solo para lo muy pequeño, como agregar una franja).
export const ModoEdicion = createContext<'pagina' | 'modal'>('modal');

// Los avisos de campo (obligatorio, formato…) se muestran recién al intentar guardar, no mientras se escribe.
// Fuera de DialogoContenido se muestran siempre.
const MostrarErrores = createContext(true);

interface DialogoContenidoProps {
  titulo: string;
  onClose: () => void; // en página: volver a la lista
  onSubmit: (e: React.FormEvent) => void;
  puedeEnviar: boolean;
  enviando: boolean;
  textoBoton: string;
  children: React.ReactNode;
  /** Solo en ventana emergente: ancho del diálogo. 'lg' para lo pequeño, 'xxl' para editores completos. */
  ancho?: 'lg' | 'xl' | 'xxl';
}

const ANCHO_MODAL: Record<NonNullable<DialogoContenidoProps['ancho']>, string> = {
  lg: 'max-w-lg',
  xl: 'max-w-4xl',
  xxl: 'max-w-6xl',
};

// Contenedor común de los formularios de contenido.
export const DialogoContenido: React.FC<DialogoContenidoProps> = ({
  titulo, onClose, onSubmit, puedeEnviar, enviando, textoBoton, children, ancho = 'lg',
}) => {
  const modo = useContext(ModoEdicion);
  const [intentado, setIntentado] = useState(false);
  const formulario = (
    <form
      role={modo === 'modal' ? 'dialog' : undefined}
      aria-modal={modo === 'modal' ? true : undefined}
      aria-label={titulo}
      noValidate
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); setIntentado(true); onSubmit(e); }}
      className={
        modo === 'modal'
          ? `flex max-h-[90vh] w-full ${ANCHO_MODAL[ancho]} flex-col rounded-2xl border border-border bg-card text-card-foreground shadow-xl`
          : 'mx-auto w-full max-w-3xl rounded-2xl border border-border bg-card text-card-foreground shadow-xs'
      }
    >
      <div className="flex items-center justify-between gap-3 p-5 border-b border-border/60">
        <h2 className="text-sm font-semibold">{titulo}</h2>
        <button type="button" onClick={onClose} aria-label={modo === 'modal' ? 'Cerrar' : 'Volver'} className="text-muted-foreground hover:text-foreground cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className={modo === 'modal' ? 'space-y-4 overflow-y-auto p-5 text-xs' : 'space-y-5 p-5 text-xs'}>
        <MostrarErrores.Provider value={intentado}>{children}</MostrarErrores.Provider>
      </div>
      <div className={modo === 'modal' ? 'flex items-center justify-end gap-2 p-4 border-t border-border/60 bg-card rounded-b-2xl' : 'sticky bottom-24 z-10 flex items-center justify-end gap-2 p-4 border-t border-border/60 bg-card/95 backdrop-blur rounded-b-2xl'}>
        <Button type="button" variant="outline" size="sm" onClick={onClose} className="text-xs">Cancelar</Button>
        <Button type="submit" variant="default" size="sm" disabled={enviando || (intentado && !puedeEnviar)} className="text-xs">
          {enviando ? 'Guardando…' : textoBoton}
        </Button>
      </div>
    </form>
  );

  if (modo === 'pagina') return formulario;
  // Como ventana emergente va en body: ninguna tarjeta puede recortarla
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      {formulario}
    </div>,
    document.body,
  );
};

// Clases comunes de los campos de texto largo (no hay componente de textarea en la plantilla).
export const claseTextarea =
  'w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring';

// Fila tipo «editar emisora»: la imagen en una columna chica a la izquierda
// y los campos repartidos en dos columnas a la derecha (usar sm:col-span-2 para ancho completo).
export const FilaImagen: React.FC<{ imagen: React.ReactNode; children: React.ReactNode }> = ({ imagen, children }) => (
  <div className="grid items-start gap-4 sm:grid-cols-[240px_1fr]">
    {imagen}
    <div className="grid gap-3 sm:grid-cols-2">{children}</div>
  </div>
);

export const EtiquetaCampo: React.FC<{ htmlFor: string; children: React.ReactNode }> = ({ htmlFor, children }) => (
  <label htmlFor={htmlFor} className="font-medium block mb-1.5">{children}</label>
);

export const ErrorCampo: React.FC<{ texto: string | null }> = ({ texto }) => {
  const mostrar = useContext(MostrarErrores);
  return texto && mostrar ? <p className="text-[11px] text-red-400 mt-1">{texto}</p> : null;
};
