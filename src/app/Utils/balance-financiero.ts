import { EstadoBalance } from '../Models/balance.models';

const MAX_COEFICIENTE_DECIMAL = 79228162514264337593543950335n;

export function normalizarSaldoReal(valor: string): string | null {
  const coincidencia = /^([+-]?)(\d+)(?:[.,](\d{1,2}))?$/.exec(valor.trim());
  if (!coincidencia) return null;

  const centavos = BigInt(coincidencia[2]) * 100n + BigInt((coincidencia[3] ?? '').padEnd(2, '0'));
  let coeficiente = centavos;
  let escala = 2;
  // Reducir la escala conserva el valor exacto representable por decimal de .NET.
  while (escala > 0 && coeficiente % 10n === 0n) {
    coeficiente /= 10n;
    escala--;
  }
  if (coeficiente > MAX_COEFICIENTE_DECIMAL) return null;

  // Evitar el cero negativo sin convertir a números de precisión limitada.
  const prefijo = coincidencia[1] === '-' && centavos !== 0n ? '-' : '';
  return `${prefijo}${centavos / 100n}.${(centavos % 100n).toString().padStart(2, '0')}`;
}

export function interpretarDiferencia(valor: string): EstadoBalance {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(valor)) throw new Error('Diferencia inválida');
  if (/^-?0+(?:\.0{1,2})?$/.test(valor)) return 'coinciden';
  return valor.startsWith('-') ? 'menos' : 'mas';
}
