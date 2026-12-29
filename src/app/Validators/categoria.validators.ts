import { ValidatorFn } from '@angular/forms';

export const nombreCategoriaValidator: ValidatorFn = (control) => {
  const valor = control.value;

  // Required se encarga de los valores vacíos.
  if (valor === null || valor === undefined || valor === '') return null;

  // Rechaza los nombres compuestos solo por espacios.
  return typeof valor === 'string' && valor.trim().length > 0
    ? null
    : { soloEspacios: true };
};
