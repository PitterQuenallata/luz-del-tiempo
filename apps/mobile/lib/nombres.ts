// Mientras se escribe un nombre: inicial mayúscula en cada palabra (mismo largo, no recorta espacios).
export function capitalizarAlEscribir(texto: string): string {
  return texto
    .toLocaleLowerCase('es')
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toLocaleUpperCase('es'));
}
