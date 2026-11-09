import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { ENDERECO_VAZIO } from '@/dominio/contas';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { criarRepositoriosLocais, ErroDeAcesso, type Repositorios } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
/** O app inteiro do servidor, em memória: as chamadas das telas vão direto para ele. */
function remotos(): Repositorios {
  const app = criarApp(criarArmazenamento());
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return criarRepositoriosRemotos('/api', buscar);
}
const BUFFET = { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: 'Fundos', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
const TEXTO_DO_BUFFET = 'Rua do Buffet, 100, Fundos\nCentro · São Paulo/SP · CEP 01001-000';

describe.each([
  ['no navegador', () => criarRepositoriosLocais(memoria())],
  ['pelo servidor local', remotos],
])('fornecedores (%s)', (_onde, criar) => {
  it('começa sem nenhum; garantir cadastra o nome novo e devolve o mesmo fornecedor para o nome já cadastrado', async () => {
    const r = criar();
    expect(await r.fornecedores.listar()).toEqual([]);
    const papelaria = await r.fornecedores.garantir('  Papelaria   São José ');
    expect(papelaria.nome).toBe('Papelaria São José');
    expect(papelaria.id).toBeTruthy();
    // maiúsculas, acentos e espaços não fazem outro fornecedor
    expect(await r.fornecedores.garantir('papelaria sao jose')).toEqual(papelaria);
    expect(await r.fornecedores.garantir('PAPELARIA  SÃO JOSÉ')).toEqual(papelaria);
    const outro = await r.fornecedores.garantir('Casa das Caixas');
    expect(outro.id).not.toBe(papelaria.id);
    expect(await r.fornecedores.listar()).toEqual([papelaria, outro]);
  });

  it('nome vazio é recusado e nada é gravado', async () => {
    const r = criar();
    await expect(r.fornecedores.garantir('   ')).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(await r.fornecedores.listar()).toEqual([]);
  });

  it('a embalagem guarda o fornecedor pelo id; as antigas, sem fornecedor, continuam como estão', async () => {
    const r = criar();
    const { id } = await r.fornecedores.garantir('Casa das Caixas');
    await r.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, fornecedorId: id });
    const lidas = await r.embalagens.listar();
    expect(lidas.find((e) => e.id === 'caixa')?.fornecedorId).toBe(id);
    expect(lidas.find((e) => e.id === 'embalagem-da-planilha')).not.toHaveProperty('fornecedorId');
  });
});

describe.each([
  ['no navegador', () => criarRepositoriosLocais(memoria())],
  ['pelo servidor local', remotos],
])('endereço de retirada em campos (%s)', (_onde, criar) => {
  /** A configuração sem o nome oficial (09/11/2026: o servidor o põe na leitura; aqui, o do Regra 3). */
  const semNomeOficial = <T extends { nomeOficial?: string }>({ nomeOficial: _oficial, ...resto }: T) => resto;
  it('começa vazio (sem retirada no local)', async () => {
    expect(semNomeOficial(await criar().configuracao.obter())).toEqual({ chavePix: '', whatsapp: '', enderecoRetirada: '', retirada: ENDERECO_VAZIO });
  });

  it('grava os campos e devolve também o texto pronto para mostrar', async () => {
    const r = criar();
    await r.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '', retirada: BUFFET });
    expect(semNomeOficial(await r.configuracao.obter())).toEqual({ chavePix: 'pix@buffet.com', whatsapp: '', retirada: BUFFET, enderecoRetirada: TEXTO_DO_BUFFET });
    // editar um campo muda o texto
    await r.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '', retirada: { ...BUFFET, numero: '200', complemento: '' } });
    expect((await r.configuracao.obter()).enderecoRetirada).toBe('Rua do Buffet, 200\nCentro · São Paulo/SP · CEP 01001-000');
  });

  it('todos os campos vazios desligam a retirada, mesmo com um texto antigo junto', async () => {
    const r = criar();
    await r.configuracao.salvar({ chavePix: '', whatsapp: '', enderecoRetirada: 'Rua Antiga, 5', retirada: ENDERECO_VAZIO });
    expect((await r.configuracao.obter()).enderecoRetirada).toBe('');
  });

  it('o texto único de antes não se perde: continua igual para quem mostra e vem no campo Endereço para editar', async () => {
    const r = criar();
    await r.configuracao.salvar({ chavePix: '', whatsapp: '', enderecoRetirada: 'Rua Antiga, 5 - Centro\nSantos' });
    const lida = await r.configuracao.obter();
    expect(lida.enderecoRetirada).toBe('Rua Antiga, 5 - Centro\nSantos');
    expect(lida.retirada).toEqual({ ...ENDERECO_VAZIO, logradouro: 'Rua Antiga, 5 - Centro, Santos' });
  });
});

describe('endereço de retirada: dados guardados antes dos campos', () => {
  it('o texto guardado em Configurações vem no campo Endereço', async () => {
    const m = memoria();
    m.setItem('encomendas:configuracao', JSON.stringify({ chavePix: 'k', whatsapp: '', enderecoRetirada: ' Rua do Buffet, 1 ' }));
    const lida = await criarRepositoriosLocais(m).configuracao.obter();
    expect(lida.enderecoRetirada).toBe('Rua do Buffet, 1');
    expect(lida.retirada).toEqual({ ...ENDERECO_VAZIO, logradouro: 'Rua do Buffet, 1' });
    // ler não regrava nada
    expect(JSON.parse(m.getItem('encomendas:configuracao')!)).toEqual({ chavePix: 'k', whatsapp: '', enderecoRetirada: ' Rua do Buffet, 1 ' });
  });

  it('o da antiga Agenda também vem no campo Endereço', async () => {
    const m = memoria();
    m.setItem('encomendas:agenda', JSON.stringify({ enderecoRetirada: 'Rua B, 2', datas: [] }));
    const lida = await criarRepositoriosLocais(m).configuracao.obter();
    expect(lida.enderecoRetirada).toBe('Rua B, 2');
    expect(lida.retirada.logradouro).toBe('Rua B, 2');
  });

  it('depois de gravar os campos, vale o que está neles (o texto antigo sai)', async () => {
    const m = memoria();
    m.setItem('encomendas:configuracao', JSON.stringify({ chavePix: 'k', whatsapp: '', enderecoRetirada: 'Rua do Buffet, 1' }));
    const r = criarRepositoriosLocais(m);
    const lida = await r.configuracao.obter();
    await r.configuracao.salvar({ ...lida, retirada: { ...lida.retirada, logradouro: 'Rua do Buffet', numero: '1', cidade: 'Santos', uf: 'SP' } });
    expect((await criarRepositoriosLocais(m).configuracao.obter()).enderecoRetirada).toBe('Rua do Buffet, 1\nSantos/SP');
    expect(JSON.parse(m.getItem('encomendas:configuracao')!).enderecoRetirada).toBe('Rua do Buffet, 1\nSantos/SP');
  });
});
