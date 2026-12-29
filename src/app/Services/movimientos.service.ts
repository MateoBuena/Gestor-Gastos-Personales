import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { LosslessNumber, stringify } from 'lossless-json';
import { Observable, map, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { leerJsonFinanciero, normalizarImporte } from '../Utils/formato-financiero';
import { conSesionActual } from './operacion-sesion';
import {
  ActualizarMovimientoRequest,
  ConsultarMovimientosRequest,
  CrearMovimientoRequest,
  MovimientoResponse,
  MovimientosPaginadosResponse,
} from '../Models/movimiento.models';

@Injectable({ providedIn: 'root' })
export class MovimientosService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  // HU04/HU09: avisar cambios sin conservar una caché privada de movimientos.
  private readonly revision = signal(0);
  readonly cambios = this.revision.asReadonly();

  // HU05: consultar la página y los filtros con la sesión vigente.
  consultar(consulta: ConsultarMovimientosRequest): Observable<MovimientosPaginadosResponse> {
    return conSesionActual(this.auth, () => {
      let params = new HttpParams()
        .set('pagina', consulta.pagina)
        .set('tamanioPagina', consulta.tamanioPagina);
      if (consulta.fechaDesde) params = params.set('fechaDesde', consulta.fechaDesde);
      if (consulta.fechaHasta) params = params.set('fechaHasta', consulta.fechaHasta);
      if (consulta.type !== undefined) params = params.set('type', consulta.type);
      if (consulta.categoryId) params = params.set('categoryId', consulta.categoryId);

      // HU05: conservar la precisión de los importes en la respuesta.
      return this.http
        .get('/api/movimientos', { params, responseType: 'text' })
        .pipe(map((texto) => leerJsonFinanciero<MovimientosPaginadosResponse>(texto)));
    });
  }

  // HU05: obtener un movimiento identificado con la sesión vigente.
  obtenerPorId(id: string): Observable<MovimientoResponse> {
    return conSesionActual(this.auth, () =>
      this.http
        .get(`/api/movimientos/${encodeURIComponent(id)}`, { responseType: 'text' })
        .pipe(map((texto) => leerJsonFinanciero<MovimientoResponse>(texto))),
    );
  }

  // HU04: crear un movimiento con la sesión vigente.
  crear(datos: CrearMovimientoRequest): Observable<MovimientoResponse> {
    return this.enviarMovimiento('POST', '/api/movimientos', datos);
  }

  // HU06: actualizar el movimiento identificado con la sesión vigente.
  actualizar(id: string, datos: ActualizarMovimientoRequest): Observable<MovimientoResponse> {
    return this.enviarMovimiento('PUT', `/api/movimientos/${encodeURIComponent(id)}`, datos);
  }

  // HU07: eliminar con la sesión vigente, sin reintentos automáticos.
  eliminar(id: string): Observable<void> {
    return conSesionActual(this.auth, () =>
      this.http.delete<void>(`/api/movimientos/${encodeURIComponent(id)}`),
    ).pipe(
      // HU07: invalidar las vistas únicamente tras una eliminación exitosa.
      tap(() => this.revision.update((valor) => valor + 1)),
    );
  }

  // HU04/HU06: compartir la preparación exacta del movimiento.
  private enviarMovimiento(
    metodo: 'POST' | 'PUT',
    url: string,
    datos: CrearMovimientoRequest,
  ): Observable<MovimientoResponse> {
    // HU04: asociar la operación a la sesión vigente al suscribirse.
    return conSesionActual(this.auth, () => {
      const importe = normalizarImporte(datos.importeOriginal);
      if (importe === null) throw new Error('El importe no es válido.');

      // HU04: enviar el importe como número JSON exacto, sin punto flotante.
      const cuerpo = stringify({ ...datos, importeOriginal: new LosslessNumber(importe) });
      if (typeof cuerpo !== 'string') throw new Error('No se pudo preparar el movimiento.');

      // HU04/HU09: leer la respuesta financiera conservando sus decimales exactos.
      return this.http
        .request(metodo, url, {
          body: cuerpo,
          headers: { 'Content-Type': 'application/json' },
          responseType: 'text',
        })
        .pipe(map((texto) => leerJsonFinanciero<MovimientoResponse>(texto)));
    }).pipe(
      // HU09: invalidar las vistas únicamente tras una operación exitosa.
      tap(() => this.revision.update((valor) => valor + 1)),
    );
  }
}
