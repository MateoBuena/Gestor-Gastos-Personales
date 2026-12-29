import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { Chart } from 'chart.js';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { crearConfiguracionEvolucion } from '../../Configuracion/evolucion-chart.config';
import { EvolucionResponse } from '../../Models/evolucion.models';
import { AuthService } from '../../Services/auth.service';
import { EvolucionService } from '../../Services/evolucion.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';
import { formatearDecimal, formatearFechaMovimiento } from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';

@Component({
  selector: 'app-evolucion-periodo',
  standalone: true,
  templateUrl: './evolucion-periodo.html',
  styleUrl: './evolucion-periodo.css',
})
export class EvolucionPeriodo {
  private readonly api = inject(EvolucionService);
  private readonly auth = inject(AuthService);
  private readonly periodos = inject(PeriodoService);
  private readonly movimientos = inject(MovimientosService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('grafico');
  private readonly recargas = new Subject<void>();
  private readonly datos = signal<{ token: string; respuesta: EvolucionResponse } | null>(null);

  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly errorGrafico = signal('');
  protected readonly mostrarTabla = signal(false);
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;
  // Los datos solo se muestran mientras pertenezcan a la sesión actual.
  protected readonly evolucion = computed(() => {
    const datos = this.datos();
    return this.auth.usuario() && datos && datos.token === this.auth.obtenerToken() ? datos.respuesta : null;
  });

  constructor() {
    // Evita consultas repetidas cuando el período o la sesión no cambiaron.
    const periodos = toObservable(this.periodos.periodo).pipe(
      distinctUntilChanged((a, b) => a?.fechaDesde === b?.fechaDesde && a?.fechaHasta === b?.fechaHasta),
    );
    const sesiones = toObservable(this.auth.usuario).pipe(
      map(usuario => usuario ? this.auth.obtenerToken() : null),
      distinctUntilChanged(),
    );
    // Una nueva entrada cancela la consulta anterior y limpia su estado.
    combineLatest([periodos, sesiones, toObservable(this.movimientos.cambios), this.recargas.pipe(startWith(null))]).pipe(
      switchMap(([periodo, token]) => {
        this.datos.set(null);
        this.error.set('');
        this.errorGrafico.set('');
        this.cargando.set(false);
        if (!periodo || !token) return EMPTY;
        this.cargando.set(true);
        return this.api.consultar(periodo).pipe(
          tap(respuesta => this.datos.set({ token, respuesta })),
          catchError((error: unknown) => { this.error.set(mensajeErrorApi(error)); return EMPTY; }),
          finalize(() => this.cargando.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    // Chart.js se carga solo en el navegador; cada gráfico se destruye al cambiar los datos.
    afterRenderEffect(onCleanup => {
      const canvas = this.canvas()?.nativeElement;
      const respuesta = this.evolucion();
      if (!canvas || !respuesta) return;
      let vigente = true;
      let instancia: Chart<'line', number[], string> | undefined;
      onCleanup(() => { vigente = false; instancia?.destroy(); });
      void import('chart.js/auto').then(({ default: ChartJs }) => {
        if (vigente) instancia = new ChartJs<'line', number[], string>(canvas, crearConfiguracionEvolucion(respuesta.puntos));
      }).catch(() => {
        if (vigente) this.errorGrafico.set('No se pudo mostrar el gráfico.');
      });
    });
  }

  // El reintento explícito respeta la carga y la sesión vigentes.
  protected reintentar(): void {
    if (!this.cargando() && this.auth.usuario()) this.recargas.next();
  }

  // La tabla ofrece una forma alternativa de consultar los valores.
  protected alternarTabla(): void {
    this.mostrarTabla.update(valor => !valor);
  }
}
