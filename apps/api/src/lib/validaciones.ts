// Nombres legados y reglas que aún usa la API directamente. Las reglas de formulario están en @luz/shared.
import { normalizarNombre, nombreParaGuardar } from '@luz/shared';

export { normalizarNombre, nombreParaGuardar };

// Nombre para mostrar (en la base está en minúsculas). Acepta null/undefined.
export function nombreMostrar(valor: string | null | undefined): string | null {
  return valor ? normalizarNombre(valor) : null;
}

// Cuentas creadas antes de separar nombres: se toma el primer nombre y el resto como apellidos.
export function separarNombreLegado(name: string, firstName: string | null, lastName: string | null) {
  if (firstName && lastName) return { firstName: normalizarNombre(firstName), lastName: normalizarNombre(lastName) };
  const partes = normalizarNombre(name).split(' ').filter(Boolean);
  return {
    firstName: nombreMostrar(firstName) ?? partes[0] ?? null,
    lastName: nombreMostrar(lastName) ?? (partes.slice(1).join(' ') || null),
  };
}
