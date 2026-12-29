import { FormControl, Validators } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { nombreCategoriaValidator } from '../../Validators/categoria.validators';

describe('HU-08: nombre de categoría', () => {
  it.each([null, undefined, ''])('delega el vacío %j a required', value => expect(nombreCategoriaValidator(new FormControl(value))).toBeNull());
  it.each([' ', '\t\n', 123, {}])('rechaza un nombre no válido: %j', value => expect(nombreCategoriaValidator(new FormControl(value))).toEqual({ soloEspacios: true }));
  it.each(['Viajes', '  Alimentación  ', 'x'.repeat(100)])('acepta texto válido: %s', value => {
    const control = new FormControl(value, [Validators.required, Validators.maxLength(100), nombreCategoriaValidator]); expect(control.valid).toBe(true);
  });
  it('el formulario rechaza nombres mayores a 100 caracteres', () => {
    const control = new FormControl('x'.repeat(101), [Validators.required, Validators.maxLength(100), nombreCategoriaValidator]); expect(control.hasError('maxlength')).toBe(true);
  });
});
