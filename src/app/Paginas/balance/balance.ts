import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, skip, startWith, switchMap, tap } from 'rxjs';
import { BalanceResponse, VerificarBalanceRequest } from '../../Models/balance.models';
import { AuthService } from '../../Services/auth.service';
import { BalanceService } from '../../Services/balance.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { RevisionBalanceService } from '../../Services/revision-balance.service';
import { interpretarDiferencia, normalizarSaldoReal } from '../../Utils/balance-financiero';
import { hoyBuenosAires } from '../../Utils/fechas';
import { parametrosConsulta } from '../../Utils/filtros-movimientos';
import { formatearDecimal, formatearFechaMovimiento } from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { fechaCorteValidator, saldoRealValidator } from '../../Validators/balance.validators';

@Component({
  selector: 'app-balance',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './balance.html',
  styleUrl: './balance.css',
})
export class Balance {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(BalanceService);
  private readonly auth = inject(AuthService);
  private readonly movimientos = inject(MovimientosService);
  private readonly revision = inject(RevisionBalanceService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly solicitudes = new Subject<{ token: string; datos: VerificarBalanceRequest } | null>();
  private readonly respuesta = signal<{ token: string; datos: BalanceResponse } | null>(null);
  private tokenAnterior = this.auth.obtenerToken();

  private readonly valoresGuardados = this.revision.obtener();

  // La revisión conserva los datos ingresados, no el resultado de la comparación.
  protected readonly formulario = this.fb.nonNullable.group({
    fechaCorte: [this.valoresGuardados?.fechaCorte ?? hoyBuenosAires(), fechaCorteValidator],
    saldoRealArs: [this.valoresGuardados?.saldoRealArs ?? '', saldoRealValidator],
  });
  protected readonly f = this.formulario.controls;
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal(this.valoresGuardados
    ? 'Conservamos la fecha y el saldo. Volvé a comparar para consultar los datos actuales.' : '');
  protected readonly decimal = formatearDecimal;
  protected readonly fecha = formatearFechaMovimiento;
  protected readonly resultado = computed(() => {
    const respuesta = this.respuesta();
    if (!this.auth.usuario() || !respuesta) return null;
    return respuesta.token === this.auth.obtenerToken() ? respuesta.datos : null;
  });
  protected readonly estado = computed(() => {
    const resultado = this.resultado();
    return resultado ? interpretarDiferencia(resultado.diferenciaArs) : null;
  });
  protected readonly explicacion = computed(() => {
    switch (this.estado()) {
      case 'mas': return 'Tenés más dinero real que capital registrado al corte.';
      case 'menos': return 'Tenés menos dinero real que capital registrado al corte.';
      case 'coinciden': return 'El dinero real y el capital registrado al corte coinciden.';
      default: return '';
    }
  });

  constructor() {
    // Una edición o un movimiento nuevo invalida la comparación anterior.
    this.formulario.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.revision.actualizarSiActiva(this.formulario.getRawValue());
      this.aviso.set('');
      this.solicitudes.next(null);
    });
    toObservable(this.movimientos.cambios).pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.solicitudes.next(null);
      this.aviso.set('Los movimientos cambiaron. Volvé a comparar los saldos.');
    });

    // Cada sesión y solicitud cancela el trabajo anterior y elimina su resultado.
    const sesiones = toObservable(this.auth.usuario).pipe(
      map(usuario => usuario ? this.auth.obtenerToken() : null),
      distinctUntilChanged(),
    );
    combineLatest([this.solicitudes.pipe(startWith(null)), sesiones]).pipe(
      switchMap(([solicitud, token]) => {
        if (token !== this.tokenAnterior) {
          this.formulario.reset({ fechaCorte: hoyBuenosAires(), saldoRealArs: '' }, { emitEvent: false });
          this.aviso.set('');
          this.tokenAnterior = token;
        }
        this.respuesta.set(null);
        this.error.set('');
        this.cargando.set(false);
        if (!solicitud || !token || solicitud.token !== token) return EMPTY;
        this.cargando.set(true);
        return this.api.verificar(solicitud.datos).pipe(
          tap(datos => this.respuesta.set({ token, datos })),
          catchError(error => {
            this.error.set(error instanceof HttpErrorResponse && error.status === 400
              ? 'Revisá la fecha de corte y el saldo real ingresados.' : mensajeErrorApi(error));
            return EMPTY;
          }),
          finalize(() => this.cargando.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  // Normalizar el saldo conserva la precisión antes de enviarlo.
  protected comparar(): void {
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid || this.cargando()) return;
    const valores = this.formulario.getRawValue();
    const saldoRealArs = normalizarSaldoReal(valores.saldoRealArs);
    const token = this.auth.obtenerToken();
    if (saldoRealArs === null || !token) return;
    const datos = { fechaCorte: valores.fechaCorte, saldoRealArs };
    this.revision.actualizarSiActiva(datos);
    this.aviso.set('');
    this.solicitudes.next({ token, datos });
  }

  // El contexto queda en memoria y el corte incluye movimientos sin límite inferior de fecha.
  protected async revisarMovimientos(): Promise<void> {
    const token = this.auth.obtenerToken();
    const resultado = this.resultado();
    if (!token || !resultado) return;
    this.revision.iniciar({ fechaCorte: resultado.fechaCorte, saldoRealArs: resultado.saldoRealArs });
    this.error.set('');
    // Una navegación anterior no debe escribir errores sobre otra sesión o comparación.
    const informarError = () => {
      if (!this.destroyRef.destroyed && this.auth.obtenerToken() === token && this.resultado() === resultado) {
        this.error.set('No se pudo abrir la revisión de movimientos.');
      }
    };
    try {
      const navegacionExitosa = await this.router.navigate(['/movimientos'], {
        queryParams: parametrosConsulta({ fechaHasta: resultado.fechaCorte, pagina: 1, tamanioPagina: 20 }),
      });
      if (!navegacionExitosa) informarError();
    } catch {
      informarError();
    }
  }
}

