/**
 * Tokens de marca tomados de la web (apps/web/src/index.css):
 * noche = fondos y tarjetas, oro = acento, niebla = textos.
 * Tipografías: Clash Display (títulos), Satoshi (texto), Fraunces (acento).
 *
 * Hay dos paletas con los MISMOS nombres: cada nombre es un papel (fondo, tarjeta, texto…), no un color fijo.
 * Las pantallas leen la paleta activa con useColores() / useEstilos() (lib/tema.tsx).
 */
export type Paleta = {
  /** Fondo más profundo (velos detrás de hojas y avisos) */
  noche950: string;
  /** Fondo de la app */
  noche900: string;
  /** Superficie destacada (reproductor, hojas) */
  noche850: string;
  /** Tarjetas */
  noche800: string;
  /** Superficie apagada (botón deshabilitado, píldoras) */
  noche700: string;
  /** Rayas, asas y barras sin uso */
  noche600: string;
  /** Acento principal: botones y marcas */
  oro500: string;
  /** Acento como texto o ícono sobre el fondo */
  oro400: string;
  /** Acento suave como texto */
  oro200: string;
  /** Texto y fondo de los íconos sobre un botón dorado (siempre oscuro) */
  sobreOro: string;
  /** Texto principal */
  niebla100: string;
  niebla200: string;
  niebla300: string;
  /** Texto secundario */
  niebla400: string;
  borde: string;
  bordeSuave: string;
  /** Velo detrás de hojas y avisos */
  velo: string;
};

export const oscuro: Paleta = {
  noche950: '#070d1a',
  noche900: '#0b1324',
  noche850: '#0f1b38',
  noche800: '#1b2740',
  noche700: '#24324f',
  noche600: '#2f3d5c',
  oro500: '#e2a927',
  oro400: '#f0c35a',
  oro200: '#f6e3b8',
  sobreOro: '#0b1324',
  niebla100: '#dbe3f3',
  niebla200: '#c3cde0',
  niebla300: '#b9c5dc',
  niebla400: '#a9b7d2',
  borde: 'rgba(226, 169, 39, 0.22)',
  bordeSuave: 'rgba(219, 227, 243, 0.10)',
  velo: 'rgba(3, 7, 15, 0.6)',
};

/** Claro: papel cálido, tarjetas blancas, texto azul noche y el dorado más oscuro para que se lea sobre blanco. */
export const claro: Paleta = {
  noche950: '#e8e4da',
  noche900: '#f6f3ec',
  noche850: '#ffffff',
  noche800: '#ffffff',
  noche700: '#ebe6db',
  noche600: '#d6d0c2',
  oro500: '#e2a927',
  oro400: '#9a6a00',
  oro200: '#7a5300',
  sobreOro: '#0b1324',
  niebla100: '#0b1324',
  niebla200: '#26324a',
  niebla300: '#3b4760',
  niebla400: '#5a6680',
  borde: 'rgba(154, 106, 0, 0.28)',
  bordeSuave: 'rgba(11, 19, 36, 0.10)',
  velo: 'rgba(11, 19, 36, 0.35)',
};

export const fuentes = {
  titulo: 'ClashDisplay-Semibold',
  tituloFuerte: 'ClashDisplay-Bold',
  cuerpo: 'Satoshi-Regular',
  cuerpoMedio: 'Satoshi-Medium',
  cuerpoFuerte: 'Satoshi-Bold',
  acento: 'Fraunces_600SemiBold',
} as const;

export const radios = { tarjeta: 18, boton: 999 } as const;
