import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, startWith, switchMap, tap } from 'rxjs';
import { CapitalResponse } from '../../Models/capital.models';
import { AuthService } from '../../Services/auth.service';
import { CapitalService } from '../../Services/capital.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { clasificarCapital } from '../../Utils/estado-capital';
import { formatearDecimal } from '../../Utils/formato-financiero';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';

@Component({
  selector: 'app-capital-total',
  standalone: true,
  templateUrl: './capital-total.html',
  styleUrl: './capital-total.css',
})
export class CapitalTotal {
  private readonly api = inject(CapitalService);
  private readonly movimientos = inject(MovimientosService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datos = signal<CapitalResponse | null>(null);
  private readonly propietarioDatos = signal<string | null>(null);
  private readonly recargas = new Subject<void>();

  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly decimal = formatearDecimal;
  // Oculta inmediatamente los datos si cambia su propietario.
  protected readonly capital = computed(() => {
    const id = this.auth.usuario()?.id;
    return id && id === this.propietarioDatos() ? this.datos() : null;
  });
  // El estado visual se deriva del decimal exacto recibido.
  protected readonly estado = computed(() => {
    const capital = this.capital();
    return capital ? clasificarCapital(capital.capitalTotalArs) : null;
  });
  protected readonly descripcion = computed(() => {
    switch (this.estado()) {
      case 'positivo': return 'Tenés capital disponible.';
      case 'cero': return 'No hay capital disponible. Tu capital es cero.';
      case 'negativo': return 'No hay capital disponible. Tu capital es negativo.';
      default: return '';
    }
  });

  constructor() {
    // El token permanece en memoria; el propietario no se toma de la URL.
    // Actualizar el perfil con el mismo token no inicia otra consulta.
    const sesiones = toObservable(this.auth.usuario).pipe(
      map(usuario => usuario ? this.auth.obtenerToken() : null),
      distinctUntilChanged(),
    );
    const cambios = toObservable(this.movimientos.cambios);

    // switchMap cancela solicitudes anteriores al cambiar sesión o datos.
    // El capital total no depende del período ni del router.
    combineLatest([sesiones, cambios, this.recargas.pipe(startWith(null))]).pipe(
      switchMap(([token]) => {
        this.datos.set(null);
        this.propietarioDatos.set(null);
        this.error.set('');
        this.cargando.set(false);
        const id = this.auth.usuario()?.id;
        if (!token || !id) return EMPTY;
        this.cargando.set(true);
        return this.api.obtener().pipe(
          // La respuesta queda asociada al propietario de esta solicitud.
          tap(respuesta => {
            this.propietarioDatos.set(id);
            this.datos.set(respuesta);
          }),
          // Un error no se presenta como capital cero.
          catchError(error => {
            this.error.set(mensajeErrorApi(error));
            return EMPTY;
          }),
          finalize(() => this.cargando.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  // Permite un reintento explícito cuando no hay una carga activa.
  protected actualizar(): void {
    if (this.cargando() || !this.auth.usuario()) return;
    this.recargas.next();
  }
}
