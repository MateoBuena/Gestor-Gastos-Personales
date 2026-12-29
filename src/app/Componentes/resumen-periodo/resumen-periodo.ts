import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { ResumenPeriodoResponse } from '../../Models/resumen.models';
import { AuthService } from '../../Services/auth.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';
import { ResumenService } from '../../Services/resumen.service';
import { formatearDecimal } from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { mesActualBuenosAires, validarPeriodo } from '../../Validators/periodo.validators';

@Component({
  selector: 'app-resumen-periodo',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './resumen-periodo.html',
  styleUrl: './resumen-periodo.css',
})
export class ResumenPeriodo {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ResumenService);
  private readonly auth = inject(AuthService);
  private readonly movimientos = inject(MovimientosService);
  private readonly periodos = inject(PeriodoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datos = signal<{ token: string; respuesta: ResumenPeriodoResponse } | null>(null);
  private readonly recargas = new Subject<void>();

  protected readonly form = this.fb.nonNullable.group({ fechaDesde: '', fechaHasta: '' });
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly errorFormulario = signal('');
  protected readonly decimal = formatearDecimal;
  // Nunca mostrar datos asociados a una sesión anterior.
  protected readonly resumen = computed(() => {
    const datos = this.datos();
    if (!this.auth.usuario() || !datos) return null;
    return datos.token === this.auth.obtenerToken() ? datos.respuesta : null;
  });

  constructor() {
    // La URL es la fuente del período aplicado.
    const consultaUrl = this.route.queryParamMap.pipe(map((params) => {
      const actual = mesActualBuenosAires();
      const periodo = { fechaDesde: params.get('fechaDesde') ?? actual.fechaDesde, fechaHasta: params.get('fechaHasta') ?? actual.fechaHasta };
      this.form.setValue(periodo, { emitEvent: false });
      this.errorFormulario.set('');
      return { periodo, error: validarPeriodo(periodo) };
    }));
    const sesiones = toObservable(this.auth.usuario).pipe(
      map((usuario) => usuario ? this.auth.obtenerToken() : null), distinctUntilChanged(),
    );
    // Una nueva sesión, un movimiento confirmado o un reintento actualizan la consulta.
    combineLatest([consultaUrl, sesiones, toObservable(this.movimientos.cambios), this.recargas.pipe(startWith(null))]).pipe(
      // switchMap cancela la petición anterior cuando cambia cualquiera de sus fuentes.
      switchMap(([consulta, token]) => {
        // Limpiar evita mezclar los datos del rango anterior con el nuevo.
        this.datos.set(null);
        this.error.set('');
        this.cargando.set(false);
        if (consulta.error) {
          this.periodos.limpiar();
          this.errorFormulario.set(consulta.error);
          return EMPTY;
        }
        this.periodos.establecer(consulta.periodo);
        if (!token) return EMPTY;
        this.cargando.set(true);
        return this.api.consultar(consulta.periodo).pipe(
          // Asociar la respuesta al token impide mostrarla en otra sesión.
          tap((respuesta) => this.datos.set({ token, respuesta })),
          // Un fallo muestra un error, sin presentar totales falsamente en cero.
          catchError((error: unknown) => { this.error.set(mensajeErrorApi(error)); return EMPTY; }),
          finalize(() => this.cargando.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  protected aplicar(): void {
    const periodo = this.form.getRawValue();
    const error = validarPeriodo(periodo);
    this.errorFormulario.set(error ?? '');
    if (error) return;
    // Actualizar el rango en la URL conserva los demás parámetros y no modifica el capital.
    void this.router.navigate([], { relativeTo: this.route, queryParams: { fechaDesde: periodo.fechaDesde, fechaHasta: periodo.fechaHasta, pagina: 1 }, queryParamsHandling: 'merge' });
  }

  protected reintentar(): void {
    // Evitar reintentos simultáneos y consultas sin usuario.
    if (!this.cargando() && this.auth.usuario()) this.recargas.next();
  }
}


