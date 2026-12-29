import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { RevisionBalanceService } from '../../Services/revision-balance.service';

describe('HU-16: revisión temporal asociada a la sesión', () => {
  let token: string | null;
  const user = signal<{ id: string } | null>(null);
  let service: RevisionBalanceService;
  const input = { fechaCorte: '2000-01-03', saldoRealArs: '108000.00' };
  beforeEach(() => {
    token = 'token-a'; user.set({ id: 'a' });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { usuario: user, obtenerToken: () => token } }] });
    service = TestBed.inject(RevisionBalanceService); TestBed.tick();
  });
  it('comienza sin revisión ni resultado almacenado', () => { expect(service.obtener()).toBeNull(); });
  it('iniciar copia solo el formulario recibido sin compartir su referencia', () => {
    const original = { ...input }; service.iniciar(original); original.saldoRealArs = '999';
    expect(service.obtener()).toEqual(input); expect(Object.keys(service.obtener()!).sort()).toEqual(['fechaCorte', 'saldoRealArs']);
  });
  it('obtener devuelve una copia que no modifica el estado interno', () => {
    service.iniciar(input); service.obtener()!.fechaCorte = '2099-01-01'; expect(service.obtener()).toEqual(input);
  });
  it('sin sesión no inicia una revisión', () => {
    token = null; user.set(null); service.iniciar(input); TestBed.tick(); expect(service.obtener()).toBeNull();
  });
  it('actualizarSiActiva no crea un contexto si nunca se inició revisión', () => {
    service.actualizarSiActiva(input); expect(service.obtener()).toBeNull();
  });
  it('actualizarSiActiva conserva una copia de los nuevos datos de la revisión', () => {
    service.iniciar(input); const update = { fechaCorte: '2000-02-01', saldoRealArs: '-0.01' };
    service.actualizarSiActiva(update); update.saldoRealArs = '999'; expect(service.obtener()).toEqual({ fechaCorte: '2000-02-01', saldoRealArs: '-0.01' });
  });
  it.each(['a', 'b'])('cambio de token del usuario %s oculta inmediatamente y elimina el contexto anterior', id => {
    service.iniciar(input); TestBed.tick(); token = 'token-b'; user.set({ id }); expect(service.obtener()).toBeNull(); TestBed.tick();
    token = 'token-a'; user.set({ id: 'a' }); TestBed.tick(); expect(service.obtener()).toBeNull();
  });
  it('cerrar sesión elimina la revisión aunque después exista otra sesión', () => {
    service.iniciar(input); TestBed.tick(); token = null; user.set(null); TestBed.tick();
    token = 'token-c'; user.set({ id: 'c' }); TestBed.tick(); expect(service.obtener()).toBeNull();
  });
  it('actualizar perfil con el mismo token conserva el contexto', () => {
    service.iniciar(input); TestBed.tick(); user.set({ id: 'a' }); TestBed.tick(); expect(service.obtener()).toEqual(input);
  });
  it('no escribe Storage y una instancia nueva no recupera la revisión', () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    try {
      service.iniciar(input); TestBed.tick(); const fresh = TestBed.runInInjectionContext(() => new RevisionBalanceService());
      expect(fresh.obtener()).toBeNull(); expect(writes).not.toHaveBeenCalled();
    } finally { writes.mockRestore(); }
  });
  it.each(['0.00', '-19999999999999999.99'])('conserva saldo exacto %s sin convertir a Number', saldoRealArs => {
    service.iniciar({ ...input, saldoRealArs }); expect(service.obtener()?.saldoRealArs).toBe(saldoRealArs);
  });
});
