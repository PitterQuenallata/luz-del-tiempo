import React, { Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import type { EditorImagenLibProps } from './editor-imagen-lib';

// El editor de Filerobot pesa mucho: su código solo se descarga cuando el usuario lo abre.
const EditorLib = lazy(() => import('./editor-imagen-lib'));

// Diálogo grande, montado en body para que no lo recorte ninguna tarjeta.
// Va por encima del modal de edición (z-50): desde el modal se abre el editor.
export const EditorImagen: React.FC<EditorImagenLibProps> = (props) =>
  createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-6xl h-[85vh] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Cargando editor…</div>}>
          <EditorLib {...props} />
        </Suspense>
      </div>
    </div>,
    document.body,
  );
