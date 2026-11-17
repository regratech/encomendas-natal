import { describe, expect, it } from 'vitest';
import { criarVinculosNaMemoria, MENSAGEM_LOJA_JA_LIGADA, MENSAGEM_LOJA_NAO_ENCONTRADA } from './regramais';

const BIBLIOTECA = '00000000-0000-4000-8000-000000000002';

describe('vínculos do Regra+', () => {
  it('ligar e achar', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    expect(await v.lojaDoDono('d1')).toBe('b1');
    expect(await v.listar()).toEqual([{ donoId: 'd1', buffetId: 'b1' }]);
  });

  it('ligar de novo troca a loja do mesmo dono', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    await v.ligar('d1', 'b2');
    expect(await v.lojaDoDono('d1')).toBe('b2');
  });

  it('loja de outro dono é recusada', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await v.ligar('d1', 'b1');
    await expect(v.ligar('d2', 'b1')).rejects.toThrow(MENSAGEM_LOJA_JA_LIGADA);
  });

  it('loja que não existe ou a biblioteca é recusada', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1', 'b2'] });
    await expect(v.ligar('d1', BIBLIOTECA)).rejects.toThrow(MENSAGEM_LOJA_NAO_ENCONTRADA);
    await expect(v.ligar('d1', 'x')).rejects.toThrow(MENSAGEM_LOJA_NAO_ENCONTRADA);
  });

  it('desligar', async () => {
    const v = criarVinculosNaMemoria({ lojas: ['b1'] });
    await v.ligar('d1', 'b1');
    await v.desligar('d1');
    expect(await v.lojaDoDono('d1')).toBeUndefined();
  });

  it('administradora', async () => {
    const v = criarVinculosNaMemoria({ administradoras: ['u9'] });
    expect(await v.ehAdministradora('u9')).toBe(true);
    expect(await v.ehAdministradora('u1')).toBe(false);
  });
});
