import { Injectable, signal } from '@angular/core';
import { Periodo } from '../Models/resumen.models';
import { validarPeriodo } from '../Validators/periodo.validators';

// El panel provee esta instancia para compartir el rango con futuros gráficos.
@Injectable()
export class PeriodoService {
  private seleccionado = signal<Periodo | null>(null);
  readonly periodo = this.seleccionado.asReadonly();

  establecer(periodo: Periodo): void {
    const error = validarPeriodo(periodo);
    if (error) throw new Error(error);
    this.seleccionado.set({ ...periodo });
  }

  limpiar(): void {
    this.seleccionado.set(null);
  }
}
