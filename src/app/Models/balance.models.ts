import { Decimal } from './movimiento.models';

// La fecha de corte es una fecha civil sin zona horaria. Los importes se
// representan como cadenas decimales para conservar su precisión.
export interface VerificarBalanceRequest {
  fechaCorte: string;
  saldoRealArs: Decimal;
}

// La verificación es informativa y no persiste el saldo real ni el resultado.
export interface BalanceResponse {
  fechaCorte: string;
  ingresosArs: Decimal;
  egresosArs: Decimal;
  capitalRegistradoArs: Decimal;
  saldoRealArs: Decimal;
  diferenciaArs: Decimal;
}

export type EstadoBalance = 'coinciden' | 'mas' | 'menos';
