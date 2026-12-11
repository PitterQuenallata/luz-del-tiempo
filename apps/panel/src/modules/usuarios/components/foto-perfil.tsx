import React, { useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { luzApi } from '../../../shared/api/luz-api';
import { pillToast } from '../../../shared/components/ui/pill-toast';
import { useQueryClient } from '@tanstack/react-query';
import { urlMedia } from '../../../shared/api/luz-api';

interface FotoPerfilProps {
  id: string;
  fotoUrl: string | null;
  iniciales: string;
  tamano?: string; // clases de tamaño
  editable?: boolean;
  onUpdated?: () => void;
}

// Foto de perfil con botón para subir una nueva (JPG, PNG o WebP, máx. 12 MB; el servidor la recorta a 512x512).
export const FotoPerfil: React.FC<FotoPerfilProps> = ({ id, fotoUrl, iniciales, tamano = 'h-16 w-16', editable = false, onUpdated }) => {
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const qc = useQueryClient();

  const subir = async (archivo: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
      pillToast.error('Foto no válida', 'La imagen debe ser JPG, PNG o WebP.');
      return;
    }
    if (archivo.size > 12 * 1024 * 1024) {
      pillToast.error('Foto no válida', 'La imagen no puede pesar más de 12 MB.');
      return;
    }
    setSubiendo(true);
    try {
      await luzApi.subirFoto(id, archivo);
      await qc.invalidateQueries({ queryKey: ['usuarios'] });
      await qc.invalidateQueries({ queryKey: ['session'] });
      pillToast.success('Foto actualizada');
      onUpdated?.();
    } catch (err) {
      pillToast.error('No se pudo subir la foto', err instanceof Error ? err.message : 'Inténtalo de nuevo.');
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <div className="relative shrink-0" aria-busy={subiendo}>
      {fotoUrl ? (
        <img src={urlMedia(fotoUrl)} alt="Foto de perfil" className={`${tamano} rounded-2xl object-cover border border-border`} />
      ) : (
        <div className={`${tamano} rounded-2xl bg-primary/15 text-primary font-bold flex items-center justify-center text-sm`}>{iniciales}</div>
      )}
      {subiendo && (
        <div className="absolute inset-0 rounded-2xl bg-background/70 flex items-center justify-center" role="status" aria-label="Subiendo foto">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      )}
      {editable && (
        <>
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={subiendo}
            aria-label="Cambiar foto"
            className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-card border border-border flex items-center justify-center shadow-xs hover:text-primary cursor-pointer disabled:opacity-60"
          >
            {subiendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) subir(archivo);
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
};
