import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  EMPTY,
  combineLatest,
  skip,
  takeUntil,
  Subject,
  catchError,
  finalize,
  merge,
  startWith,
  switchMap,
  tap,
  timer,
} from 'rxjs';
import { AuthService } from '../../Services/auth.service';
import { Categoria } from '../../Models/categoria.models';
import { CategoriasService } from '../../Services/categorias.service';
import { CotizacionesService } from '../../Services/cotizaciones.service';
import {
  fechaMovimientoValidator,
  importeMovimientoValidator,
} from '../../Validators/movimiento.validators';
import {
  formatearDecimal,
  formatearFechaMovimiento,
  formatearInstante,
  normalizarImporte,
} from '../../Utils/formato-financiero';
import { hoyBuenosAires } from '../../Utils/fechas';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { conSesionActual } from '../../Services/operacion-sesion';
import {
  EstimacionConversionResponse,
  ModalidadMoneda,
  MovimientoResponse,
  TipoMovimiento,
} from '../../Models/movimiento.models';
import { MovimientosService } from '../../Services/movimientos.service';
import { RevisionBalanceService } from '../../Services/revision-balance.service';

@Component({
  selector: 'app-registro-movimiento',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registro-movimiento.html',
  styleUrl: './registro-movimiento.css',
})
export class RegistroMovimiento {
  // Las dependencias y la identidad delimitan los datos privados de esta vista.
  private readonly fb = inject(FormBuilder);
  private readonly movimientos = inject(MovimientosService);
  private readonly revisionBalance = inject(RevisionBalanceService);
  private readonly categoriasService = inject(CategoriasService);
  private readonly cotizaciones = inject(CotizacionesService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private movimientoId: string | null = null;
  private readonly reintentoCargaSubject = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);
  private readonly usuarioInicial = this.auth.usuario()?.id;
  private readonly reintentoEstimacion = new Subject<void>();

  // El formulario conserva los importes como texto para evitar pérdida de precisión.
  protected readonly formulario = this.fb.nonNullable.group({
    type: this.fb.nonNullable.control<TipoMovimiento>(2, Validators.required),
    importeOriginal: ['', [Validators.required, importeMovimientoValidator]],
    moneda: this.fb.nonNullable.control<ModalidadMoneda>(1, Validators.required),
    categoryId: ['', Validators.required],
    fecha: [hoyBuenosAires(), [Validators.required, fechaMovimientoValidator]],
    descripcion: ['', Validators.maxLength(500)],
  });
  protected readonly f = this.formulario.controls;
  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly esEdicion = signal(false);
  protected readonly original = signal<MovimientoResponse | null>(null);
  protected readonly cargandoMovimiento = signal(false);
  protected readonly errorCarga = signal('');
  protected readonly conflicto = signal(false);
  protected readonly tipo = signal<TipoMovimiento>(2);
  protected readonly cargandoCategorias = signal(false);
  protected readonly errorCategorias = signal('');
  protected readonly enviando = signal(false);
  protected readonly errorGeneral = signal('');
  protected readonly guardado = signal<MovimientoResponse | null>(null);
  // La revisión activa permite volver al balance desde el formulario.
  protected readonly revisionBalanceActiva = computed(() => this.revisionBalance.obtener() !== null);
  // HU09: la estimación es provisional y se reemplaza al cambiar los datos.
  protected readonly estimacion = signal<EstimacionConversionResponse | null>(null);
  protected readonly cargandoCotizacion = signal(false);
  protected readonly errorCotizacion = signal('');
  // Solo se ofrecen categorías activas compatibles con el tipo elegido.
  protected readonly categoriasActivas = computed(() =>
    this.categorias().filter(
      (c) => c.type === this.tipo() && (!c.isArchived || c.id === this.original()?.categoryId),
    ),
  );
  protected readonly monedas = [
    { valor: 1, nombre: 'ARS' },
    { valor: 2, nombre: 'USD — oficial' },
    { valor: 3, nombre: 'USD — blue' },
  ];
  protected readonly decimal = formatearDecimal;
  protected readonly fechaMovimiento = formatearFechaMovimiento;
  protected readonly instante = formatearInstante;

  protected get fechaMaxima(): string {
    return hoyBuenosAires();
  }
  protected get importeActual(): string | null {
    return normalizarImporte(this.f.importeOriginal.value);
  }
  // En edición se conserva la conversión original si moneda e importe no cambiaron.
  protected get requiereNuevaConversion(): boolean {
    const original = this.original();
    return (
      !original ||
      this.f.moneda.value !== original.moneda ||
      this.importeActual !== normalizarImporte(original.importeOriginal)
    );
  }
  protected get puedeGuardar(): boolean {
    return (
      !this.enviando() &&
      !this.cargandoMovimiento() &&
      !this.errorCarga() &&
      !this.conflicto() &&
      (!this.esEdicion() || this.original() !== null) &&
      !this.cargandoCategorias() &&
      !this.errorCategorias() &&
      this.formulario.valid &&
      this.categoriasActivas().some((c) => c.id === this.f.categoryId.value) &&
      (this.f.moneda.value === 1 ||
        (this.esEdicion() && this.original() !== null && !this.requiereNuevaConversion) ||
        (!this.cargandoCotizacion() && !this.errorCotizacion() && this.estimacion() !== null))
    );
  }

  constructor() {
    // Cambiar de tipo obliga a elegir una categoría compatible.
    this.f.type.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((tipo) => {
      this.tipo.set(tipo);
      this.f.categoryId.reset('');
    });
    this.formulario.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.guardado.set(null);
      this.errorGeneral.set('');
    });
    this.observarEstimacion();
    this.observarMovimiento();
    this.cargarCategorias();
    // Al cambiar de usuario se borran los datos y se abandona la vista.
    effect(() => {
      if (this.auth.usuario()?.id !== this.usuarioInicial) {
        this.categorias.set([]);
        this.original.set(null);
        this.guardado.set(null);
        this.estimacion.set(null);
        this.errorGeneral.set('');
        this.errorCategorias.set('');
        this.errorCotizacion.set('');
        this.formulario.reset(this.valoresIniciales(), { emitEvent: false });
        this.formulario.disable({ emitEvent: false });
        void this.router.navigate(['/panel'], { replaceUrl: true });
      }
    });
  }

  // La carga se limita a la sesión actual y permite reintentar errores.
  protected cargarCategorias(): void {
    if (this.cargandoCategorias() || this.enviando()) return;
    this.cargandoCategorias.set(true);
    this.errorCategorias.set('');
    conSesionActual(this.auth, () => this.categoriasService.obtenerTodas())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.cargandoCategorias.set(false)),
      )
      .subscribe({
        next: (categorias) => {
          this.categorias.set(categorias);
          if (!this.categoriasActivas().some((c) => c.id === this.f.categoryId.value))
            this.f.categoryId.reset('');
        },
        error: (error) => this.errorCategorias.set(mensajeErrorApi(error)),
      });
  }

  // Cada ruta cancela la carga anterior y prepara el formulario correspondiente.
  private observarMovimiento(): void {
    combineLatest([this.route.paramMap, this.reintentoCargaSubject.pipe(startWith(null))])
      .pipe(
        switchMap(([params]) => {
          const id = params.get('id');
          this.movimientoId = id;
          this.esEdicion.set(!!id);
          this.cargandoMovimiento.set(true);
          this.original.set(null);
          this.guardado.set(null);
          this.conflicto.set(false);
          this.errorCarga.set('');
          this.errorGeneral.set('');
          this.formulario.reset(this.valoresIniciales(), { emitEvent: false });
          this.formulario.disable({ emitEvent: false });
          this.reintentoEstimacion.next();
          if (!id) {
            this.tipo.set(2);
            this.cargandoMovimiento.set(false);
            if (!this.enviando()) this.formulario.enable({ emitEvent: false });
            return EMPTY;
          }
          return this.movimientos.obtenerPorId(id).pipe(
            tap((respuesta) => this.precargar(respuesta)),
            catchError((error) => {
              this.errorCarga.set(
                error instanceof HttpErrorResponse && error.status === 404
                  ? 'El movimiento no está disponible.'
                  : mensajeErrorApi(error),
              );
              return EMPTY;
            }),
            finalize(() => {
              if (
                this.movimientoId !== id ||
                this.destroyRef.destroyed ||
                this.auth.usuario()?.id !== this.usuarioInicial
              )
                return;
              this.cargandoMovimiento.set(false);
              if (this.original() && !this.errorCarga() && !this.enviando())
                this.formulario.enable({ emitEvent: false });
              this.reintentoEstimacion.next();
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  // La respuesta confirmada es la base para comparar los próximos cambios.
  private precargar(respuesta: MovimientoResponse): void {
    this.original.set(respuesta);
    this.tipo.set(respuesta.type);
    this.formulario.reset(
      {
        type: respuesta.type,
        importeOriginal: normalizarImporte(respuesta.importeOriginal) ?? respuesta.importeOriginal,
        moneda: respuesta.moneda,
        categoryId: respuesta.categoryId,
        fecha: respuesta.fecha,
        descripcion: respuesta.descripcion ?? '',
      },
      { emitEvent: false },
    );
  }

  protected reintentarCarga(): void {
    if (!this.enviando()) this.reintentoCargaSubject.next();
  }

  // El usuario puede volver a consultar una cotización fallida.
  protected reintentarCotizacion(): void {
    if (!this.enviando()) this.reintentoEstimacion.next();
  }

  // La vista previa es independiente del guardado y nunca confirma una cotización.
  private observarEstimacion(): void {
    // El cambio o reintento cancela inmediatamente la consulta anterior, antes de esperar 350 ms.
    merge(this.f.importeOriginal.valueChanges, this.f.moneda.valueChanges, this.reintentoEstimacion)
      .pipe(
        startWith(null),
        switchMap(() => {
          // Invalidar la vista anterior evita mostrar o guardar con datos obsoletos.
          this.estimacion.set(null);
          this.errorCotizacion.set('');
          this.cargandoCotizacion.set(false);
          const importe = this.importeActual;
          const moneda = this.f.moneda.value;
          // ARS y una edición sin cambios de conversión no necesitan consultar al proveedor.
          if (
            !importe ||
            moneda === 1 ||
            !this.requiereNuevaConversion ||
            this.cargandoMovimiento() ||
            this.errorCarga() ||
            this.enviando()
          )
            return EMPTY;
          this.cargandoCotizacion.set(true);
          return timer(350).pipe(
            switchMap(() => this.cotizaciones.estimar(importe, moneda)),
            tap((respuesta) => {
              if (
                !respuesta.esEstimacion ||
                respuesta.moneda !== moneda ||
                normalizarImporte(respuesta.importeOriginal) !== importe ||
                respuesta.cotizacionAplicada == null
              )
                throw new Error('Estimación inválida');
              this.estimacion.set(respuesta);
            }),
            // El flujo permanece activo tras errores; el botón de reintento vuelve a emitir.
            catchError((error) => {
              this.errorCotizacion.set(
                error instanceof HttpErrorResponse && error.status === 400
                  ? 'El importe convertido supera el límite permitido.'
                  : error instanceof HttpErrorResponse && error.status === 503
                    ? 'No se pudo obtener la cotización. Reintentá o elegí ARS.'
                    : mensajeErrorApi(error),
              );
              return EMPTY;
            }),
            finalize(() => this.cargandoCotizacion.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  // El servidor confirma los datos definitivos; la estimación solo habilita el envío.
  protected guardar(): void {
    // Se vuelve a validar la fecha y se captura el formulario antes de bloquearlo.
    if (this.enviando()) return;
    this.f.fecha.updateValueAndValidity({ emitEvent: false });
    this.formulario.markAllAsTouched();
    if (!this.puedeGuardar) return;
    const valores = this.formulario.getRawValue();
    const importeOriginal = normalizarImporte(valores.importeOriginal);
    if (importeOriginal === null) return;
    const datos = { ...valores, importeOriginal, descripcion: valores.descripcion.trim() || null };
    this.guardado.set(null);
    this.errorGeneral.set('');
    this.enviando.set(true);
    this.formulario.disable({ emitEvent: false });
    const id = this.movimientoId;
    (id ? this.movimientos.actualizar(id, datos) : this.movimientos.crear(datos))
      .pipe(
        takeUntil(this.route.paramMap.pipe(skip(1))),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.enviando.set(false);
          if (
            !this.cargandoMovimiento() &&
            !this.errorCarga() &&
            (!this.esEdicion() || this.original() !== null) &&
            !this.destroyRef.destroyed &&
            this.auth.usuario()?.id === this.usuarioInicial
          )
            this.formulario.enable({ emitEvent: false });
        }),
      )
      .subscribe({
        next: (respuesta) => {
          if (this.movimientoId !== id) return;
          if (id) this.precargar(respuesta);
          else {
            this.formulario.reset(this.valoresIniciales(), { emitEvent: false });
            this.tipo.set(2);
          }
          this.conflicto.set(false);
          this.estimacion.set(null);
          this.errorCotizacion.set('');
          this.guardado.set(respuesta);
        },
        error: (error) => {
          if (this.movimientoId !== id) return;
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.conflicto.set(true);
            this.errorGeneral.set('El movimiento cambió. Volvé a cargarlo antes de guardar.');
          } else if (error instanceof HttpErrorResponse && error.status === 404) {
            this.errorGeneral.set('El movimiento no está disponible.');
          } else if (error instanceof HttpErrorResponse && error.status === 503) {
            this.estimacion.set(null);
            this.errorCotizacion.set('Volvé a consultar la cotización.');
            this.errorGeneral.set('No se guardó el movimiento.');
          } else if (error instanceof HttpErrorResponse && error.status === 400) {
            this.errorGeneral.set('Revisá los campos y la categoría seleccionada.');
          } else if (error instanceof HttpErrorResponse && error.status === 0) {
            this.errorGeneral.set(
              'No se pudo confirmar si el movimiento se guardó. Revisá tus movimientos antes de volver a intentar.',
            );
          } else this.errorGeneral.set(mensajeErrorApi(error));
        },
      });
  }

  // Los valores iniciales se calculan de nuevo para respetar el día actual.
  private valoresIniciales() {
    return {
      type: 2 as TipoMovimiento,
      importeOriginal: '',
      moneda: 1 as ModalidadMoneda,
      categoryId: '',
      fecha: hoyBuenosAires(),
      descripcion: '',
    };
  }
}
