import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { TotalesCategoriasResponse } from '../Models/informe-categorias.models';
import { TipoMovimiento } from '../Models/movimiento.models';
import { Periodo } from '../Models/resumen.models';
import { leerJsonFinanciero } from '../Utils/formato-financiero';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class InformeCategoriasService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  consultar(periodo: Periodo, tipo: TipoMovimiento): Observable<TotalesCategoriasResponse> {
    const params = new HttpParams()
      .set('fechaDesde', periodo.fechaDesde)
      .set('fechaHasta', periodo.fechaHasta)
      .set('type', tipo);

    // El JWT identifica al propietario, que no es una entrada del cliente.
    // El texto financiero conserva los decimales exactos de la respuesta.
    return conSesionActual(this.auth, () =>
      this.http.get('/api/informes/categorias', { params, responseType: 'text' }).pipe(
        map((texto) => leerJsonFinanciero<TotalesCategoriasResponse>(texto)),
      ),
    );
  }
}
