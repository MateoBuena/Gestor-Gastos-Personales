import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { EvolucionResponse } from '../Models/evolucion.models';
import { Periodo } from '../Models/resumen.models';
import { leerJsonFinanciero } from '../Utils/formato-financiero';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class EvolucionService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  consultar(periodo: Periodo): Observable<EvolucionResponse> {
    const params = new HttpParams()
      .set('fechaDesde', periodo.fechaDesde)
      .set('fechaHasta', periodo.fechaHasta);

    // El interceptor JWT identifica al usuario; el helper descarta respuestas de sesiones anteriores.
    // Se lee el texto financiero para conservar la precisión decimal de los importes.
    return conSesionActual(this.auth, () =>
      this.http.get('/api/evolucion', { params, responseType: 'text' }).pipe(
        map((text) => leerJsonFinanciero<EvolucionResponse>(text)),
      ),
    );
  }
}
