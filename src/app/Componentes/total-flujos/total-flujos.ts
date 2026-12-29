import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { Chart } from 'chart.js';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { crearConfiguracionTotalFlujos } from '../../Configuracion/total-flujos-chart.config';
import { MovimientosPaginadosResponse, TipoMovimiento } from '../../Models/movimiento.models';
import { TotalFlujos } from '../../Models/total-flujos.models';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { CategoriasService } from '../../Services/categorias.service';
import { PeriodoService } from '../../Services/periodo.service';
import { ResumenService } from '../../Services/resumen.service';
import { formatearDecimal, formatearFechaMovimiento } from '../../Utils/formato-financiero';
import { crearTotalFlujos } from '../../Utils/total-flujos';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';

@Component({ selector: 'app-total-flujos', standalone: true, templateUrl: './total-flujos.html', styleUrl: './total-flujos.css' })
export class TotalFlujosComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ResumenService);
  private readonly movimientos = inject(MovimientosService);
  private readonly categorias = inject(CategoriasService);
  private readonly periodos = inject(PeriodoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('grafico');
  private readonly recargas = new Subject<void>();
  private readonly recargasDetalle = new Subject<void>();
  private readonly datos = signal<{ token: string; total: TotalFlujos } | null>(null);
  private readonly paginaDatos = signal<{ clave: string; pagina: MovimientosPaginadosResponse } | null>(null);
  private contexto = '';

  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly errorGrafico = signal('');
  protected readonly cargandoDetalle = signal(false);
  protected readonly errorDetalle = signal('');
  protected readonly seleccion = signal<{ tipo: TipoMovimiento; pagina: number } | null>(null);
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;
  // Los datos se retiran inmediatamente si cambia el propietario de la sesión.
  protected readonly vista = computed(() => {
    const datos = this.datos();
    return this.auth.usuario() && datos?.token === this.auth.obtenerToken() ? datos : null;
  });
  protected readonly detalle = computed(() => {
    const vista = this.vista();
    const seleccion = this.seleccion();
    const pagina = this.paginaDatos();
    return vista && seleccion && pagina?.clave === this.clave(vista, seleccion) ? pagina.pagina : null;
  });

  constructor() {
    const periodos = toObservable(this.periodos.periodo).pipe(distinctUntilChanged((a, b) => a?.fechaDesde === b?.fechaDesde && a?.fechaHasta === b?.fechaHasta));
    const sesiones = toObservable(this.auth.usuario).pipe(map(usuario => usuario ? this.auth.obtenerToken() : null), distinctUntilChanged());
    combineLatest([periodos, sesiones, toObservable(this.movimientos.cambios), toObservable(this.categorias.cambios), this.recargas.pipe(startWith(null))]).pipe(
      switchMap(([periodo, token]) => {
        this.datos.set(null); this.error.set(''); this.errorGrafico.set(''); this.cargando.set(false);
        const contexto = `${token}|${periodo?.fechaDesde}|${periodo?.fechaHasta}`;
        if (contexto !== this.contexto) this.seleccion.set(null);
        else if (this.seleccion()) this.seleccion.set({ tipo: this.seleccion()!.tipo, pagina: 1 });
        this.contexto = contexto;
        if (!periodo || !token) return EMPTY;
        this.cargando.set(true);
        // Reutiliza el resumen del backend y suma exactamente los dos flujos.
        return this.api.consultar(periodo).pipe(
          map(crearTotalFlujos), tap(total => this.datos.set({ token, total })),
          catchError(error => { this.error.set(mensajeErrorApi(error)); return EMPTY; }),
          finalize(() => this.cargando.set(false)),
        );
      }), takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    // Los movimientos se consultan solo al abrir detalles, con paginación real.
    combineLatest([toObservable(this.vista), toObservable(this.seleccion), this.recargasDetalle.pipe(startWith(null))]).pipe(
      switchMap(([vista, seleccion]) => {
        this.paginaDatos.set(null); this.errorDetalle.set(''); this.cargandoDetalle.set(false);
        if (!vista || !seleccion) return EMPTY;
        this.cargandoDetalle.set(true);
        const clave = this.clave(vista, seleccion);
        return this.movimientos.consultar({ fechaDesde: vista.total.fechaDesde, fechaHasta: vista.total.fechaHasta, type: seleccion.tipo, pagina: seleccion.pagina, tamanioPagina: 10 }).pipe(
          tap(pagina => this.paginaDatos.set({ clave, pagina })),
          catchError(error => { this.errorDetalle.set(mensajeErrorApi(error)); return EMPTY; }),
          finalize(() => this.cargandoDetalle.set(false)),
        );
      }), takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    // Carga y destruye Chart.js según el canvas y la respuesta vigentes, sin SSR.
    afterRenderEffect(onCleanup => {
      const canvas = this.canvas()?.nativeElement;
      const vista = this.vista();
      if (!canvas || !vista) return;
      let vigente = true;
      let instancia: Chart<'pie', number[], string> | undefined;
      onCleanup(() => { vigente = false; instancia?.destroy(); });
      void import('chart.js/auto').then(({ default: ChartJs }) => {
        if (vigente) instancia = new ChartJs<'pie', number[], string>(canvas, crearConfiguracionTotalFlujos(vista.total, tipo => this.abrirDetalle(tipo)));
      }).catch(() => { if (vigente) this.errorGrafico.set('No se pudo dibujar el gráfico. Podés consultar los totales y los detalles.'); });
    });
  }

  private clave(vista: { token: string; total: TotalFlujos }, seleccion: { tipo: TipoMovimiento; pagina: number }): string {
    return `${vista.token}|${vista.total.fechaDesde}|${vista.total.fechaHasta}|${seleccion.tipo}|${seleccion.pagina}`;
  }

  protected abrirDetalle(tipo: TipoMovimiento): void { this.seleccion.set({ tipo, pagina: 1 }); }
  protected cerrarDetalle(): void { this.seleccion.set(null); }
  protected cambiarPagina(paso: number): void {
    const seleccion = this.seleccion(); const detalle = this.detalle();
    if (!seleccion || !detalle || this.cargandoDetalle()) return;
    const pagina = seleccion.pagina + paso;
    if (pagina >= 1 && pagina <= detalle.totalPaginas) this.seleccion.set({ ...seleccion, pagina });
  }
  protected reintentar(): void { if (!this.cargando() && this.auth.usuario()) this.recargas.next(); }
  protected reintentarDetalle(): void { if (!this.cargandoDetalle() && this.auth.usuario()) this.recargasDetalle.next(); }
}
