import { FormControl } from '@angular/forms';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fechaMovimientoValidator, importeMovimientoValidator } from '../../Validators/movimiento.validators';
import { formatearDecimal, formatearFechaMovimiento, leerJsonFinanciero, normalizarImporte } from '../../Utils/formato-financiero';
import { hoyBuenosAires } from '../../Utils/fechas';

describe('HU-04: importes exactos y fechas civiles', () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ['1', '1.00'], [' 001,50 ', '1.50'], ['0.01', '0.01'], ['9999999999999999,99', '9999999999999999.99'],
    ['0', null], ['-1', null], ['0.001', null], ['1.000,50', null], ['1e3', null], ['10000000000000000', null], ['', null],
  ])('normaliza %s sin perder precisión', (value, expected) => expect(normalizarImporte(value)).toBe(expected));

  it.each([['', null], ['1,25', null], ['0', { importe: true }], ['1.001', { importe: true }]])('el validador de importe procesa %s', (value, expected) => {
    expect(importeMovimientoValidator(new FormControl(value))).toEqual(expected);
  });
  it('hoy corresponde a Buenos Aires aunque UTC ya esté en el día siguiente', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-16T01:30:00Z'));
    expect(hoyBuenosAires()).toBe('2026-12-15');
    expect(fechaMovimientoValidator(new FormControl('2026-12-15'))).toBeNull();
    expect(fechaMovimientoValidator(new FormControl('2026-12-16'))).toEqual({ futura: true });
  });
  it.each(['2000-01-01', '2024-02-29'])('acepta la fecha pasada %s', value => expect(fechaMovimientoValidator(new FormControl(value))).toBeNull());
  it.each(['2999-01-01', '2026-02-30', '2025-02-29', '0000-01-01', '16/12/2026'])('rechaza la fecha %s', value => expect(fechaMovimientoValidator(new FormControl(value))).not.toBeNull());
  it('la fecha vacía se deja a Validators.required', () => expect(fechaMovimientoValidator(new FormControl(''))).toBeNull());
  it('conserva los números financieros al leer y presentar JSON', () => {
    const data = leerJsonFinanciero<{ importeOriginal: string; importeArs: string; type: number }>('{"importeOriginal":9999999999999999.99,"importeArs":9999999999999999.99,"type":1}');
    expect(data.importeOriginal).toBe('9999999999999999.99');
    expect(data.importeArs).toBe('9999999999999999.99'); expect(data.type).toBe(1);
    expect(formatearDecimal(data.importeArs)).toBe('9.999.999.999.999.999,99');
    expect(formatearFechaMovimiento('2000-01-01')).toBe('01/01/2000');
  });
});
