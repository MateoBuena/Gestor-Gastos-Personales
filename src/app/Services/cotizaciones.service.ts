import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AuthService } from './auth.service';
import { EstimacionConversionResponse, ModalidadMoneda } from '../Models/movimiento.models';
import { leerJsonFinanciero, normalizarImporte } from '../Utils/formato-financiero';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class CotizacionesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  estimar(
    importeOriginal: string,
    moneda: ModalidadMoneda,
  ): Observable<EstimacionConversionResponse> {
    // La operación se crea al suscribirse y queda vinculada a la sesión actual;
    // si esta cambia, se cancela para evitar entregar respuestas de una sesión anterior.
    return conSesionActual(this.auth, () => {
      // Normalizar como texto evita pasar el importe por Number y perder precisión.
      const importe = normalizarImporte(importeOriginal);
      if (importe === null) {
        throw new Error('El importe no es válido.');
      }

      const params = new HttpParams().set('importeOriginal', importe).set('moneda', moneda);
      // Los parámetros viajan al backend, que consulta al proveedor y realiza la conversión;
      // el cliente no consulta DolarAPI ni persiste o cachea la cotización. El interceptor
      // HTTP añade el JWT. Se lee texto para que leerJsonFinanciero conserve los decimales
      // exactos, sin la conversión a Number que haría el parser JSON habitual.
      return this.http
        .get('/api/cotizaciones', { params, responseType: 'text' })
        .pipe(map((texto) => leerJsonFinanciero<EstimacionConversionResponse>(texto)));
    });
  }
}
