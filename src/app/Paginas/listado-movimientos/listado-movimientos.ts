import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  combineLatest,
  finalize,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { AuthService } from '../../Services/auth.service';
import { Categoria } from '../../Models/categoria.models';
import { CategoriasService } from '../../Services/categorias.service';
import {
  formatearDecimal,
  formatearFechaMovimiento,
  formatearInstante,
} from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { conSesionActual } from '../../Services/operacion-sesion';
import { ConfirmarEliminacion } from '../../Componentes/confirmar-eliminacion/confirmar-eliminacion';
import {
  categoriaConsultaValidator,
  fechaConsultaValidator,
  intervaloConsultaValidator,
} from '../../Validators/consulta-movimientos.validators';
import { leerConsultaUrl, parametrosConsulta } from '../../Utils/filtros-movimientos';
import {
  ConsultarMovimientosRequest,
  ModalidadMoneda,
  MovimientoResponse,
  MovimientosPaginadosResponse,
  TipoMovimiento,
} from '../../Models/movimiento.models';
import { MovimientosService } from '../../Services/movimientos.service';
import { RevisionBalanceService } from '../../Services/revision-balance.service';

@Component({
  selector: 'app-listado-movimientos',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ConfirmarEliminacion],
  templateUrl: './listado-movimientos.html',
  styleUrl: './listado-movimientos.css',
})
export class ListadoMovimientos {
  // La identidad inicial delimita los datos privados de esta vista.
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(MovimientosService);
  private readonly revisionBalance = inject(RevisionBalanceService);
  private readonly categoriasService = inject(CategoriasService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly usuarioInicial = this.auth.usuario()?.id;
  private readonly recargas = new Subject<void>();

  // Los filtros editados se mantienen separados de la consulta aplicada.
  protected readonly formulario = this.fb.nonNullable.group(
    {
      fechaDesde: ['', fechaConsultaValidator],
      fechaHasta: ['', fechaConsultaValidator],
      type: this.fb.nonNullable.control<TipoMovimiento | ''>(''),
      categoryId: ['', categoriaConsultaValidator],
      tamanioPagina: [20, [Validators.required, Validators.min(1), Validators.max(100)]],
    },
    { validators: intervaloConsultaValidator },
  );
  protected readonly f = this.formulario.controls;
  protected readonly consultaActual = signal<ConsultarMovimientosRequest | null>(null);
  protected readonly revisionBalanceActiva = computed(() => this.revisionBalance.obtener() !== null);
  protected readonly resultado = signal<MovimientosPaginadosResponse | null>(null);
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  // El diálogo conserva el movimiento ante errores para permitir una decisión informada.
  protected readonly movimientoAEliminar = signal<MovimientoResponse | null>(null);
  protected readonly eliminando = signal(false);
  protected readonly errorEliminacion = signal('');
  protected readonly avisoEliminacion = signal('');
  protected readonly cambiosSinAplicar = signal(false);
  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly cargandoCategorias = signal(false);
  protected readonly errorCategorias = signal('');
  protected readonly tipoFiltro = signal<TipoMovimiento | ''>('');
  protected readonly categoriasVisibles = computed(() =>
    this.categorias().filter((c) => !this.tipoFiltro() || c.type === this.tipoFiltro()),
  );
  protected readonly archivadas = computed(
    () =>
      new Set(
        this.categorias()
          .filter((c) => c.isArchived)
          .map((c) => c.id),
      ),
  );
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;
  protected readonly instante = formatearInstante;
  protected readonly tamanios: readonly number[] = [10, 20, 50, 100];

  protected get categoriaNoDisponible(): boolean {
    const id = this.f.categoryId.value;
    return !!id && !this.categoriasVisibles().some((c) => c.id === id);
  }

  constructor() {
    // Cambiar el tipo descarta una categoría que podría ser incompatible.
    this.f.type.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((tipo) => {
      this.tipoFiltro.set(tipo);
      this.f.categoryId.setValue('', { emitEvent: false });
    });
    this.formulario.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cambiosSinAplicar.set(true));
    this.observarConsulta();
    this.cargarCategorias();
    // Al cambiar de usuario se eliminan los datos y se abandona la vista.
    effect(() => {
      if (this.auth.usuario()?.id !== this.usuarioInicial) {
        this.resultado.set(null);
        this.consultaActual.set(null);
        this.categorias.set([]);
        this.error.set('');
        this.errorCategorias.set('');
        this.movimientoAEliminar.set(null);
        this.errorEliminacion.set('');
        this.avisoEliminacion.set('');
        this.cambiosSinAplicar.set(false);
        this.tipoFiltro.set('');
        this.formulario.reset(this.valoresIniciales(), { emitEvent: false });
        this.formulario.disable({ emitEvent: false });
        void this.router.navigate(['/panel'], { replaceUrl: true });
      }
    });
  }

  // La URL determina la consulta y cancela cualquier petición anterior.
  private observarConsulta(): void {
    combineLatest([this.route.queryParamMap, this.recargas.pipe(startWith(null))])
      .pipe(
        switchMap(([params]) => {
          this.resultado.set(null);
          this.error.set('');
          this.cargando.set(false);
          this.consultaActual.set(null);
          let consulta: ConsultarMovimientosRequest;
          try {
            consulta = leerConsultaUrl(params);
          } catch {
            this.formulario.reset(this.valoresIniciales(), { emitEvent: false });
            this.tipoFiltro.set('');
            this.cambiosSinAplicar.set(false);
            this.error.set('Los filtros de la dirección no son válidos.');
            return EMPTY;
          }
          this.consultaActual.set(consulta);
          this.formulario.reset(
            {
              fechaDesde: consulta.fechaDesde ?? '',
              fechaHasta: consulta.fechaHasta ?? '',
              type: consulta.type ?? '',
              categoryId: consulta.categoryId ?? '',
              tamanioPagina: consulta.tamanioPagina,
            },
            { emitEvent: false },
          );
          this.tipoFiltro.set(consulta.type ?? '');
          this.cambiosSinAplicar.set(false);
          this.cargando.set(true);
          return this.api.consultar(consulta).pipe(
            tap((datos) => {
              const paginaValida = Math.max(1, Math.min(consulta.pagina, datos.totalPaginas));
              if (paginaValida !== consulta.pagina && !this.cambiosSinAplicar()) {
                this.navegar({ ...consulta, pagina: paginaValida }, true);
                return;
              }
              this.resultado.set(datos);
            }),
            catchError((error) => {
              this.error.set(
                error instanceof HttpErrorResponse && error.status === 400
                  ? 'Los filtros de consulta no son válidos.'
                  : mensajeErrorApi(error),
              );
              return EMPTY;
            }),
            finalize(() => this.cargando.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  // Las categorías incluyen archivadas para consultar movimientos históricos.
  protected cargarCategorias(): void {
    if (this.cargandoCategorias()) return;
    this.cargandoCategorias.set(true);
    this.errorCategorias.set('');
    conSesionActual(this.auth, () => this.categoriasService.obtenerTodas())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.cargandoCategorias.set(false)),
      )
      .subscribe({
        next: (categorias) => this.categorias.set(categorias),
        error: (error) => this.errorCategorias.set(mensajeErrorApi(error)),
      });
  }

  // Aplicar o limpiar filtros crea una consulta desde la primera página.
  protected aplicarFiltros(): void {
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) return;
    const valores = this.formulario.getRawValue();
    this.navegar({
      fechaDesde: valores.fechaDesde || undefined,
      fechaHasta: valores.fechaHasta || undefined,
      type: valores.type || undefined,
      categoryId: valores.categoryId || undefined,
      pagina: 1,
      tamanioPagina: valores.tamanioPagina,
    });
  }
  protected limpiarFiltros(): void {
    this.navegar({ pagina: 1, tamanioPagina: 20 });
  }
  protected cambiarPagina(pagina: number): void {
    const consulta = this.consultaActual();
    const datos = this.resultado();
    if (
      !consulta ||
      !datos ||
      this.cargando() ||
      this.cambiosSinAplicar() ||
      !Number.isInteger(pagina) ||
      pagina < 1 ||
      pagina > datos.totalPaginas
    )
      return;
    this.navegar({ ...consulta, pagina });
  }
  protected reintentar(): void {
    if (!this.cargando() && !this.cambiosSinAplicar() && this.consultaActual())
      this.recargas.next();
  }

  // La confirmación identifica el movimiento mediante texto, sin interpretar HTML.
  protected etiquetaEliminar(movimiento: MovimientoResponse): string {
    return `Eliminar ${movimiento.type === 1 ? 'ingreso' : 'egreso'} del ${this.fecha(movimiento.fecha)}, categoría ${movimiento.categoryName}, por ${this.decimal(movimiento.importeArs)} ARS`;
  }
  protected solicitarEliminacion(movimiento: MovimientoResponse): void {
    // Abrir el diálogo no envía la eliminación.
    if (this.eliminando() || this.cargando() || this.cambiosSinAplicar()) return;
    this.errorEliminacion.set('');
    this.avisoEliminacion.set('');
    this.movimientoAEliminar.set(movimiento);
  }
  protected cancelarEliminacion(): void {
    // Cancelar conserva la fila en el listado.
    if (this.eliminando()) return;
    this.movimientoAEliminar.set(null);
    this.errorEliminacion.set('');
  }
  protected confirmarEliminacion(): void {
    const movimiento = this.movimientoAEliminar();
    // Se bloquean envíos duplicados y operaciones tras un cambio de sesión.
    if (!movimiento || this.eliminando() || this.auth.usuario()?.id !== this.usuarioInicial) return;
    this.eliminando.set(true);
    this.errorEliminacion.set('');
    this.api
      .eliminar(movimiento.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.eliminando.set(false)),
      )
      .subscribe({
        next: () => {
          // La recarga conserva los filtros y ajusta la página si es necesario.
          this.movimientoAEliminar.set(null);
          this.avisoEliminacion.set('Movimiento eliminado correctamente.');
          this.recargas.next();
        },
        // Ante errores se conserva la fila; un fallo de red deja el resultado incierto.
        error: (error) =>
          this.errorEliminacion.set(
            error instanceof HttpErrorResponse && error.status === 404
              ? 'El movimiento ya no está disponible. Cancelá y actualizá el listado.'
              : error instanceof HttpErrorResponse && error.status === 0
                ? 'No se pudo confirmar la eliminación. Cancelá y actualizá el listado antes de reintentar.'
                : mensajeErrorApi(error),
          ),
      });
  }

  // La recarga explícita también funciona cuando la URL ya coincide.
  private navegar(consulta: ConsultarMovimientosRequest, replace = false): void {
    const url = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: parametrosConsulta(consulta),
    });
    if (this.router.serializeUrl(url) === this.router.url) this.recargas.next();
    else void this.router.navigateByUrl(url, { replaceUrl: replace });
  }
  protected nombreMoneda(moneda: ModalidadMoneda): string {
    return { 1: 'ARS', 2: 'USD — oficial', 3: 'USD — blue' }[moneda];
  }
  private valoresIniciales() {
    return { fechaDesde: '', fechaHasta: '', type: '' as const, categoryId: '', tamanioPagina: 20 };
  }
}
