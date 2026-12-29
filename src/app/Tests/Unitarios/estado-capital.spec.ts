import { describe, expect, it } from 'vitest';
import { clasificarCapital } from '../../Utils/estado-capital';
import { formatearDecimal, leerJsonFinanciero } from '../../Utils/formato-financiero';

describe('HU-10: estado y precisión del capital', () => {
  it.each([
    ['0', 'cero'], ['0.00', 'cero'], ['-0.00', 'cero'], ['+00.0', 'cero'],
    ['0.01', 'positivo'], ['+123.4', 'positivo'], ['19999999999999999.98', 'positivo'],
    ['-0.01', 'negativo'], ['-123.45', 'negativo'], ['-19999999999999999.98', 'negativo'],
  ])('clasifica %s como %s sin perder centavos', (value, state) => {
    expect(clasificarCapital(value)).toBe(state);
  });

  it.each(['', ' ', '1,23', '1e3', 'NaN', 'Infinity', '1.234', '--1', '1.', 'texto'])('rechaza %s en lugar de clasificarlo como cero', value => {
    expect(() => clasificarCapital(value)).toThrow('El capital recibido no es válido.');
  });

  it.each([
    ['19999999999999999.98', '19.999.999.999.999.999,98'],
    ['-19999999999999999.98', '-19.999.999.999.999.999,98'],
  ])('lee y presenta exactamente el agregado %s, mayor al límite de cada movimiento', (value, formatted) => {
    const result = leerJsonFinanciero<{ capitalTotalArs: string }>(`{"capitalTotalArs":${value}}`);
    expect(result.capitalTotalArs).toBe(value);
    expect(formatearDecimal(result.capitalTotalArs)).toBe(formatted);
  });
});
