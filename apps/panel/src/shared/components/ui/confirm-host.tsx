import React, { useEffect, useState } from 'react';
import { SweetAlert } from './sweet-alert';
import { registrarAnfitrionConfirm, type Eleccion } from '../../lib/confirm';

interface Actual {
  opciones: Parameters<typeof SweetAlert>[0] extends infer P ? Omit<P, 'isOpen' | 'onClose'> : never;
  resolver: (eleccion: Eleccion) => void;
}

// Anfitrión único de las confirmaciones de la app (se monta una vez en los proveedores).
export const ConfirmHost: React.FC = () => {
  const [actual, setActual] = useState<Actual | null>(null);

  useEffect(() => {
    registrarAnfitrionConfirm(({ opciones, resolver }) => setActual({ opciones, resolver }));
    return () => registrarAnfitrionConfirm(null);
  }, []);

  // Solo cuenta la primera respuesta (al confirmar o denegar, el componente también llama a onClose)
  const responder = (eleccion: Eleccion) => {
    if (!actual) return;
    actual.resolver(eleccion);
    setActual(null);
  };

  return (
    <SweetAlert
      {...(actual?.opciones ?? { title: '' })}
      isOpen={!!actual}
      onClose={() => responder('cancelar')}
      onConfirm={() => responder('confirmar')}
      onDeny={() => responder('denegar')}
      onCancel={() => responder('cancelar')}
    />
  );
};
