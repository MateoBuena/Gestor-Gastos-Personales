import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { interpretarDiferencia, normalizarSaldoReal } from '../../Utils/balance-financiero';
import { fechaCorteValidator, saldoRealValidator } from '../../Validators/balance.validators';

describe('HU-15: saldo real y diferencia con decimales exactos', () => {
  it.each([
    ['0', '0.00'], ['-0.00', '0.00'], ['+001,2', '1.20'], ['-1,23', '-1.23'],
    ['19999999999999999.99', '19999999999999999.99'],
    ['79228162514264337593543950335', '79228162514264337593543950335.00'],
    ['7922816251426433759354395033.5', '7922816251426433759354395033.50'],
    ['792281625142643375935439503.35', '792281625142643375935439503.35'], [' 123,45 ', '123.45'],
  ])('normaliza %s como %s sin usar Number ni limitarlo al máximo de una fila', (value, expected) => {
    expect(normalizarSaldoReal(value)).toBe(expected);
  });
  it.each(['', '1.001', '1e3', '1,000.00', 'NaN', '79228162514264337593543950336', '792281625142643375935439503.36'])('rechaza formato o magnitud inválida: %s', value => {
    expect(normalizarSaldoReal(value)).toBeNull();
  });
  it.each([
    ['0', 'coinciden'], ['-0.00', 'coinciden'], ['0.01', 'mas'], ['-0.01', 'menos'],
    ['19999999999999999.99', 'mas'], ['-19999999999999999.99', 'menos'],
  ])('interpreta diferencia %s como %s sin perder el signo', (value, expected) => {
    expect(interpretarDiferencia(value)).toBe(expected);
  });
  it.each(['inválido', '0.001', '1e3'])('diferencia inválida %s no se clasifica como coincidencia', value => {
    expect(() => interpretarDiferencia(value)).toThrow('Diferencia inválida');
  });
  it.each([['2000-02-29', true], ['2000-02-30', false], ['', false], ['2099-01-01', true]])('valida la fecha civil %s', (value, valid) => {
    expect(fechaCorteValidator(new FormControl(value)) === null).toBe(valid);
  });
  it.each([['0', true], ['-1.23', true], ['1.001', false], ['', false]])('valida el saldo %s', (value, valid) => {
    expect(saldoRealValidator(new FormControl(value)) === null).toBe(valid);
  });
});
