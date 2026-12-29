import { EstadoCapital } from '../Models/capital.models';

/** Clasifica el decimal exacto sin convertirlo a Number. */
export function clasificarCapital(valor: string): EstadoCapital {
  // El agregado puede superar el límite de dígitos enteros de cada fila (18,2).
  const partes = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(valor);
  // Los datos inválidos producen un error, no un cero falso.
  if (!partes) throw new Error('El capital recibido no es válido.');
  const [, signo, entero, fraccion = ''] = partes;
  const centavos = BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0'));
  // El cero negativo también se clasifica como cero.
  if (centavos === 0n) return 'cero';
  return signo === '-' ? 'negativo' : 'positivo';
}
