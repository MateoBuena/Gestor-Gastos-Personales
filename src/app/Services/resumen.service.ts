import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Periodo, ResumenPeriodoResponse } from '../Models/resumen.models';
import { leerJsonFinanciero } from '../Utils/formato-financiero';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class ResumenService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  consultar(periodo: Periodo): Observable<ResumenPeriodoResponse> {
    const params = new HttpParams()
      .set('fechaDesde', periodo.fechaDesde)
      .set('fechaHasta', periodo.fechaHasta);

    // El interceptor JWT identifica al usuario; el helper descarta respuestas de sesiones anteriores.
    // Se lee el texto financiero para conservar la precisión de los importes.
    return conSesionActual(this.auth, () =>
      this.http.get('/api/resumen', { params, responseType: 'text' }).pipe(
        map((text) => leerJsonFinanciero<ResumenPeriodoResponse>(text)),
      ),
    );
  }
}
