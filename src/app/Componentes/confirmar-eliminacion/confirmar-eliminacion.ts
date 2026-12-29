import { Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';
import { formatearDecimal, formatearFechaMovimiento } from '../../Utils/formato-financiero';
import { MovimientoResponse } from '../../Models/movimiento.models';

@Component({
  selector: 'app-confirmar-eliminacion',
  standalone: true,
  templateUrl: './confirmar-eliminacion.html',
  styleUrl: './confirmar-eliminacion.css',
})
export class ConfirmarEliminacion {
  readonly movimiento = input.required<MovimientoResponse>();
  readonly eliminando = input(false);
  readonly error = input('');
  readonly confirmar = output<void>();
  readonly cancelar = output<void>();

  // El diálogo nativo se abre como modal una vez que existe en el DOM.
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  // Compartir el formato financiero evita alterar importes y fechas civiles.
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;

  constructor() {
    afterNextRender(() => this.dialogo().nativeElement.showModal());
  }

  // El componente padre administra la sesión y la solicitud HTTP de eliminación.
  protected solicitarConfirmacion(): void {
    if (!this.eliminando()) this.confirmar.emit();
  }

  protected solicitarCancelacion(): void {
    if (!this.eliminando()) this.cancelar.emit();
  }

  protected manejarEscape(event: Event): void {
    event.preventDefault();
    this.solicitarCancelacion();
  }
}
