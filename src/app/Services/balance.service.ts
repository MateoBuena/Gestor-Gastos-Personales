import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { LosslessNumber, stringify } from 'lossless-json';
import { Observable, map } from 'rxjs';
import { BalanceResponse, VerificarBalanceRequest } from '../Models/balance.models';
import { normalizarSaldoReal } from '../Utils/balance-financiero';
import { leerJsonFinanciero } from '../Utils/formato-financiero';
import { AuthService } from './auth.service';
import { conSesionActual } from './operacion-sesion';

@Injectable({ providedIn: 'root' })
export class BalanceService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  verificar(datos: VerificarBalanceRequest): Observable<BalanceResponse> {
    // La operación queda asociada a la sesión vigente; HTTP añade el JWT.
    return conSesionActual(this.auth, () => {
      const saldo = normalizarSaldoReal(datos.saldoRealArs);
      if (saldo === null) throw new Error('El saldo real no es válido.');

      // El saldo viaja en JSON preciso, sin incluirlo en la URL ni almacenarlo.
      const cuerpo = stringify({ fechaCorte: datos.fechaCorte, saldoRealArs: new LosslessNumber(saldo) });
      if (typeof cuerpo !== 'string') throw new Error('No se pudo preparar el balance.');

      return this.http.post('/api/balance/verificar', cuerpo, {
        headers: { 'Content-Type': 'application/json' },
        responseType: 'text',
      }).pipe(map((texto) => leerJsonFinanciero<BalanceResponse>(texto)));
    });
  }
}
