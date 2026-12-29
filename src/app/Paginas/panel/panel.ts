import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { CapitalTotal } from '../../Componentes/capital-total/capital-total';
import { ResumenPeriodo } from '../../Componentes/resumen-periodo/resumen-periodo';
import { EvolucionPeriodo } from '../../Componentes/evolucion-periodo/evolucion-periodo';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { PeriodoService } from '../../Services/periodo.service';
import { AuthService } from '../../Services/auth.service';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';

@Component({
  selector: 'app-panel',
  standalone: true,
  imports: [RouterLink, CapitalTotal, ResumenPeriodo, EvolucionPeriodo, TotalesCategorias],
  // HU11: el resumen y los futuros gráficos comparten el período de este panel.
  providers: [PeriodoService],
  template: `
    <main class="panel">
      <section class="tarjeta" aria-labelledby="titulo-cuenta">
        <!-- Encabezado y salida de la cuenta. -->
        <header>
          <h1 id="titulo-cuenta">Mi cuenta</h1>
          <button type="button" (click)="salir()">Cerrar sesión</button>
        </header>

        <!-- HU04/HU09: acceso al registro de movimientos de la cuenta. -->
        <nav aria-label="Operaciones de la cuenta">
          <!-- Conserva los filtros aplicados entre el panel, el listado y el registro. -->
          <a routerLink="/movimientos/nuevo" queryParamsHandling="preserve">Registrar movimiento</a>
          <a routerLink="/movimientos" queryParamsHandling="preserve">Mis movimientos</a>
          <!-- HU15: corte inicial de hoy, independiente del período del panel. -->
          <a routerLink="/balance" queryParamsHandling="preserve">Balance general</a>
          <!-- HU08: acceso a la gestión de categorías. -->
          <a routerLink="/categorias" queryParamsHandling="preserve">Mis categorías</a>
        </nav>

        <!-- HU10: capital independiente del filtro. -->
        <app-capital-total />

        <!-- HU11: los filtros del resumen no modifican el capital global. -->
        <app-resumen-periodo />

        <!-- HU12: la evolución utiliza el mismo período del resumen. -->
        <app-evolucion-periodo />

        <!-- HU13: los totales por categoría utilizan el mismo período del resumen. -->
        <app-totales-categorias />

        <!-- La identidad visible proviene de la sesión actual. -->
        @if (usuario(); as actual) {
          <p class="usuario">Sesión iniciada como {{ actual.email }}</p>
        }
        <!-- Estados de la consulta y opción de reintento. -->
        @if (cargando()) {
          <p role="status">Cargando perfil...</p>
        }
        @if (error()) {
          <div class="error" role="alert">
            <p>{{ error() }}</p>
            <button type="button" (click)="cargarPerfil()">Reintentar</button>
          </div>
        }
      </section>
    </main>
  `,
  styleUrl: './panel.css',
})
export class Panel {
  // Dependencias necesarias para consultar el perfil y cancelar la suscripción.
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  // Se usa la señal del servicio directamente, sin copiar datos privados.
  protected readonly usuario = this.auth.usuario;
  protected readonly cargando = signal(false);
  protected readonly error = signal('');

  // Se verifica el perfil al crear el panel.
  constructor() {
    this.cargarPerfil();
  }

  // Evita consultas simultáneas y cancela la suscripción al destruir el panel.
  protected cargarPerfil(): void {
    if (this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    this.auth
      .obtenerPerfil()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        // Libera el estado de carga al terminar o cancelar la consulta.
        finalize(() => this.cargando.set(false)),
      )
      .subscribe({
        next: () => {},
        // Muestra un mensaje comprensible sin exponer detalles sensibles del error.
        error: (error) => this.error.set(mensajeErrorApi(error)),
      });
  }

  // El servicio limpia la sesión al salir.
  protected salir(): void {
    this.auth.cerrarSesion();
  }
}
