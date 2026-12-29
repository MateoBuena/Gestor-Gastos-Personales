import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { Chart } from 'chart.js';
import { Router } from '@angular/router';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { crearConfiguracionCategorias } from '../../Configuracion/categorias-chart.config';
import { TotalCategoriaResponse, TotalesCategoriasResponse } from '../../Models/informe-categorias.models';
import { TipoMovimiento } from '../../Models/movimiento.models';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';
import { InformeCategoriasService } from '../../Services/informe-categorias.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';
import { parametrosConsulta } from '../../Utils/filtros-movimientos';
import { formatearDecimal, formatearFechaMovimiento } from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { TotalFlujosComponent } from '../total-flujos/total-flujos';

@Component({
  selector: 'app-totales-categorias',
  standalone: true,
  imports: [TotalFlujosComponent],
  templateUrl: './totales-categorias.html',
  styleUrl: './totales-categorias.css',
})
export class TotalesCategorias {
  private readonly router = inject(Router);
  private readonly api = inject(InformeCategoriasService);
  private readonly auth = inject(AuthService);
  private readonly periodos = inject(PeriodoService);
  private readonly movimientos = inject(MovimientosService);
  private readonly categorias = inject(CategoriasService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('grafico');
  private readonly recargas = new Subject<void>();
  private readonly datos = signal<{ token: string; respuesta: TotalesCategoriasResponse } | null>(null);

  protected readonly tipo = signal<TipoMovimiento | 'total'>(2);
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly errorGrafico = signal('');
  protected readonly errorNavegacion = signal('');
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;
  protected readonly nombreTipo = computed(() => this.tipo() === 1 ? 'Ingresos' : 'Egresos');
  // Nunca mostramos datos que pertenecen a otra sesión.
  protected readonly informe = computed(() => {
    const datos = this.datos();
    return this.auth.usuario() && datos && datos.token === this.auth.obtenerToken() ? datos.respuesta : null;
  });
  // El servidor devuelve un arreglo vacío para cero; revisamos el decimal sin convertirlo a Number.
  protected readonly tieneDatos = computed(() => {
    const informe = this.informe();
    return !!informe && informe.categorias.length > 0 && /[1-9]/.test(informe.totalArs);
  });

  constructor() {
    const periodos = toObservable(this.periodos.periodo).pipe(
      distinctUntilChanged((a, b) => a?.fechaDesde === b?.fechaDesde && a?.fechaHasta === b?.fechaHasta),
    );
    const sesiones = toObservable(this.auth.usuario).pipe(
      map(usuario => usuario ? this.auth.obtenerToken() : null),
      distinctUntilChanged(),
    );
    // Cada cambio cancela la consulta anterior y solicita datos actuales.
    combineLatest([periodos, toObservable(this.tipo), sesiones, toObservable(this.movimientos.cambios),
      toObservable(this.categorias.cambios), this.recargas.pipe(startWith(null))]).pipe(
      switchMap(([periodo, tipo, token]) => {
        // Limpiamos la respuesta anterior al cambiar los parámetros o la sesión.
        this.datos.set(null);
        this.error.set('');
        this.errorGrafico.set('');
        this.errorNavegacion.set('');
        this.cargando.set(false);
        // Total tiene su propio componente y reutiliza el resumen, sin categoría ficticia.
        if (!periodo || !token || tipo === 'total') return EMPTY;
        this.cargando.set(true);
        return this.api.consultar(periodo, tipo).pipe(
          tap(respuesta => this.datos.set({ token, respuesta })),
          // Un error se informa por separado, nunca se interpreta como un total cero.
          catchError((error: unknown) => { this.error.set(mensajeErrorApi(error)); return EMPTY; }),
          finalize(() => this.cargando.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    // El gráfico se crea solamente en el navegador y se destruye al cambiar los datos.
    afterRenderEffect(onCleanup => {
      const canvas = this.canvas()?.nativeElement;
      const informe = this.informe();
      const tieneDatos = this.tieneDatos();
      if (!canvas || !informe || !tieneDatos) return;
      let vigente = true;
      let instancia: Chart<'pie', number[], string> | undefined;
      onCleanup(() => { vigente = false; instancia?.destroy(); });
      void import('chart.js/auto').then(({ default: ChartJs }) => {
        if (vigente) instancia = new ChartJs<'pie', number[], string>(canvas, crearConfiguracionCategorias(informe.categorias, id => this.abrirCategoria(id, informe)));
      }).catch(() => {
        if (vigente) this.errorGrafico.set('No se pudo mostrar el gráfico. Podés consultar los datos en la tabla.');
      });
    });
  }

  // La respuesta de origen evita navegar con categorías de un informe anterior.
  protected abrirCategoria(categoryId: string, origen: TotalesCategoriasResponse): void {
    const actual = this.informe();
    if (!actual || actual !== origen || this.cargando() || !actual.categorias.some(categoria => categoria.categoryId === categoryId)) return;
    this.errorNavegacion.set('');
    const informarError = () => {
      if (this.informe() === origen) this.errorNavegacion.set('No se pudo abrir los movimientos de la categoría.');
    };
    void this.router.navigate(['/movimientos'], {
      queryParams: parametrosConsulta({ fechaDesde: actual.fechaDesde, fechaHasta: actual.fechaHasta,
        type: actual.type, categoryId, pagina: 1, tamanioPagina: 20 }),
    }).then(ok => { if (!ok) informarError(); }).catch(informarError);
  }

  protected etiquetaCategoria(categoria: TotalCategoriaResponse): string {
    return `Ver movimientos de la categoría ${categoria.categoryName}${categoria.isArchived ? ' (archivada)' : ''}`;
  }
  // Solo aceptamos los valores del selector que corresponden a tipos válidos.
  protected cambiarTipo(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    if (valor === 'total') { this.tipo.set('total'); return; }
    if (valor === '1' || valor === '2') this.tipo.set(Number(valor) as TipoMovimiento);
  }

  // El reintento requiere una sesión activa y evita duplicar una carga en curso.
  protected reintentar(): void {
    if (!this.cargando() && this.auth.usuario()) this.recargas.next();
  }
}



