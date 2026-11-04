import { describe, expect, it } from 'vitest';
import {
  configuracaoPublica,
  errosDoContatoPublico,
  errosDoModoDaVitrine,
  itensDoRodape,
  lerContatoPublico,
  MENSAGENS_DO_CONTATO,
  modoDaVitrineDe,
} from './vitrine-publica';

describe('rodapé da loja: os contatos públicos', () => {
  it('limpa o que a dona digitou: o @ e os links viram o perfil, o site ganha o https://, o telefone ganha a máscara', () => {
    const { contato, erros } = lerContatoPublico({
      telefone: '11987654321',
      email: '  Contato@MeuBuffet.com.br ',
      endereco: 'Rua das Flores,   123\nSão Paulo',
      instagram: '@regra3',
      facebook: 'https://www.facebook.com/regra3buffet/',
      tiktok: 'https://www.tiktok.com/@regra3?lang=pt',
      site: 'meubuffet.com.br/',
    });
    expect(erros).toEqual({});
    expect(contato).toEqual({
      telefone: '(11) 98765-4321',
      email: 'contato@meubuffet.com.br',
      endereco: 'Rua das Flores, 123\nSão Paulo',
      instagram: 'regra3',
      facebook: 'regra3buffet',
      tiktok: 'regra3',
      site: 'https://meubuffet.com.br',
    });
  });

  it.each([
    ['regra3', 'regra3'],
    ['@regra3', 'regra3'],
    ['instagram.com/regra3', 'regra3'],
    ['https://www.instagram.com/regra3/?hl=pt', 'regra3'],
    ['@meu.buffet_sp', 'meu.buffet_sp'],
  ])('Instagram "%s" vira o perfil "%s"', (digitado, perfil) => {
    expect(lerContatoPublico({ instagram: digitado }).contato.instagram).toBe(perfil);
  });

  it('recusa formatos errados com a mensagem de cada campo; vazio não é erro', () => {
    const { contato, erros } = lerContatoPublico({
      telefone: '1234',
      email: 'sem-arroba.com',
      instagram: 'https://www.facebook.com/regra3',
      facebook: 'https://example.com/regra3',
      tiktok: 'tiktok.com/regra3',
      site: 'javascript:alert(1)',
      endereco: '',
    });
    expect(contato).toEqual({});
    expect(erros).toEqual({
      telefone: MENSAGENS_DO_CONTATO.telefone,
      email: MENSAGENS_DO_CONTATO.email,
      instagram: MENSAGENS_DO_CONTATO.instagram,
      facebook: MENSAGENS_DO_CONTATO.facebook,
      tiktok: MENSAGENS_DO_CONTATO.tiktok,
      site: MENSAGENS_DO_CONTATO.site,
    });
    expect(lerContatoPublico({ site: 'buffet' }).erros.site).toBe(MENSAGENS_DO_CONTATO.site);
    expect(lerContatoPublico({ endereco: 'x'.repeat(301) }).erros.endereco).toBe(MENSAGENS_DO_CONTATO.endereco);
  });

  it('o link longo do Facebook (profile.php?id=) fica inteiro', () => {
    expect(lerContatoPublico({ facebook: 'https://facebook.com/profile.php?id=1000123' }).contato.facebook).toBe('https://www.facebook.com/profile.php?id=1000123');
  });

  it('o servidor recusa campos desconhecidos e valores inválidos', () => {
    expect(errosDoContatoPublico(undefined)).toEqual([]);
    expect(errosDoContatoPublico({ instagram: '@regra3' })).toEqual([]);
    expect(errosDoContatoPublico({ chavePix: 'x' })).toEqual(['Contatos da loja inválidos.']);
    expect(errosDoContatoPublico('texto')).toEqual(['Contatos da loja inválidos.']);
    expect(errosDoContatoPublico({ email: 'ruim' })).toEqual([MENSAGENS_DO_CONTATO.email]);
  });

  it('os itens do rodapé: só os preenchidos, na ordem, com os links montados (redes e site em outra aba)', () => {
    const itens = itensDoRodape({ instagram: 'regra3', site: 'https://meubuffet.com.br', telefone: '(11) 3333-4444', email: 'oi@buffet.com' }, '11987654321');
    expect(itens.map((i) => i.tipo)).toEqual(['whatsapp', 'telefone', 'email', 'instagram', 'site']);
    expect(itens.find((i) => i.tipo === 'instagram')).toMatchObject({ texto: '@regra3', href: 'https://www.instagram.com/regra3/', externo: true });
    expect(itens.find((i) => i.tipo === 'telefone')).toMatchObject({ href: 'tel:+551133334444' });
    expect(itens.find((i) => i.tipo === 'telefone')!.externo).toBeUndefined();
    expect(itens.find((i) => i.tipo === 'email')).toMatchObject({ href: 'mailto:oi@buffet.com' });
    expect(itens.find((i) => i.tipo === 'site')).toMatchObject({ texto: 'meubuffet.com.br', href: 'https://meubuffet.com.br', externo: true });
    expect(itens.find((i) => i.tipo === 'whatsapp')).toMatchObject({ texto: '(11) 98765-4321', externo: true });
    expect(itensDoRodape({ tiktok: 'regra3', facebook: 'regra3' })).toMatchObject([
      { tipo: 'facebook', href: 'https://www.facebook.com/regra3' },
      { tipo: 'tiktok', texto: '@regra3', href: 'https://www.tiktok.com/@regra3' },
    ]);
    expect(itensDoRodape(undefined, '')).toEqual([]);
    // sem endereço no contato público, vale o de retirada (em uma linha, com o mesmo link do mapa); com ele, o do contato
    expect(itensDoRodape({}, '', 'Rua A, 1\n  Centro\n')).toMatchObject([{ tipo: 'endereco', texto: 'Rua A, 1, Centro', href: 'https://www.google.com/maps/search/?api=1&query=Rua%20A%2C%201%2C%20Centro', externo: true }]);
    expect(itensDoRodape({ endereco: 'Rua B, 2' }, '', 'Rua A, 1')).toMatchObject([{ tipo: 'endereco', texto: 'Rua B, 2' }]);
    expect(itensDoRodape({}, '', '  ')).toEqual([]);
    // um valor guardado estragado não vira link
    expect(itensDoRodape({ site: 'javascript:alert(1)' } as never)).toEqual([]);
  });
});

describe('modo da loja: lista ou cartões', () => {
  it('sem nada guardado (ou com algo estranho), a lista de sempre nos dois', () => {
    expect(modoDaVitrineDe(undefined)).toEqual({ computador: 'lista', celular: 'lista' });
    expect(modoDaVitrineDe({ computador: 'cartoes', celular: 'mosaico' })).toEqual({ computador: 'cartoes', celular: 'lista' });
  });

  it('o servidor só grava lista ou cartões para as duas telas', () => {
    expect(errosDoModoDaVitrine(undefined)).toEqual([]);
    expect(errosDoModoDaVitrine({ computador: 'cartoes', celular: 'lista' })).toEqual([]);
    expect(errosDoModoDaVitrine({ computador: 'cartoes' })).toHaveLength(1);
    expect(errosDoModoDaVitrine({ computador: 'cartoes', celular: 'lista', outro: 1 })).toHaveLength(1);
    expect(errosDoModoDaVitrine('cartoes')).toHaveLength(1);
  });
});

describe('a configuração pública', () => {
  it('só sai o que é público: os campos conhecidos, os contatos válidos e o modo; nada interno', () => {
    const guardada = {
      chavePix: 'pix@buffet.com',
      whatsapp: '(11) 98765-4321',
      nomeDoBuffet: 'Regra 3',
      enderecoRetirada: 'Rua A, 1',
      retirada: { logradouro: 'Rua A' },
      horarioDeRetirada: { dias: [] },
      contatoPublico: { instagram: 'regra3', site: 'javascript:alert(1)', segredo: 'x' },
      modoDaVitrine: { computador: 'cartoes', celular: 'lista' },
      tokenDoMapa: 'segredo',
      contatoDoResponsavel: { telefones: ['(11) 90000-0000'] },
    };
    const publica = configuracaoPublica(guardada);
    expect(Object.keys(publica).sort()).toEqual(
      ['chavePix', 'contatoPublico', 'enderecoRetirada', 'horarioDeRetirada', 'modoDaVitrine', 'nomeDoBuffet', 'retirada', 'whatsapp'].sort(),
    );
    expect(publica.contatoPublico).toEqual({ instagram: 'regra3' });
    expect(JSON.stringify(publica)).not.toMatch(/segredo|90000/);
  });
});
