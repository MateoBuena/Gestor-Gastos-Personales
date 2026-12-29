import { LosslessNumber, parse } from 'lossless-json';

// Conservar los decimales exactos del resumen de todos los movimientos filtrados,
// no solo de la página actual, y de los importes recibidos de la API.
export function leerJsonFinanciero<T>(texto: string): T {
  const campos = new Set([
    'importeOriginal',
    'importeArs',
    'cotizacionAplicada',
    'totalArs',
    // Preservar el capital global como decimal exacto, sin convertirlo a Number.
    'capitalTotalArs',
    'ingresosArs',
    'egresosArs',
    'resultadoArs',
    // HU15: preservar los decimales exactos de la conciliación.
    'capitalRegistradoArs',
    'saldoRealArs',
    'diferenciaArs',
    // HU13: preservar los decimales exactos de los porcentajes.
    'porcentaje',
  ]);
  return parse(texto, (clave, valor) => {
    if (valor instanceof LosslessNumber) {
      return campos.has(clave) ? valor.toString() : Number(valor.toString());
    }
    return valor;
  }) as T;
}

// HU04: validar y normalizar importes sin convertirlos a punto flotante.
export function normalizarImporte(valor: string): string | null {
  const texto = valor.trim();
  if (!/^\d{1,16}(?:[.,]\d{1,2})?$/.test(texto)) return null;
  const [entero, fraccion = ''] = texto.split(/[.,]/);
  const centavos = BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0'));
  if (centavos <= 0n) return null;
  return `${BigInt(entero)}.${fraccion.padEnd(2, '0')}`;
}

// HU09: presentar decimales y fechas sin perder precisión ni cambiar fechas civiles.
export function formatearDecimal(valor: string): string {
  const coincidencia = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(valor);
  if (!coincidencia) return '—';
  const [, signo, entero, fraccion = ''] = coincidencia;
  return `${signo}${BigInt(entero).toLocaleString('es-AR')},${fraccion.padEnd(2, '0')}`;
}

export function formatearFechaMovimiento(valor: string): string {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return coincidencia ? `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]}` : '—';
}

export function formatearInstante(valor: string | null): string {
  if (!valor) return '—';
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return '—';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(fecha);
}
