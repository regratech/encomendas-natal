import { describe, expect, it } from 'vitest';
import { comecaFrase, emTitulo, PALAVRAS_DE_LIGACAO } from './titulo';

describe('emTitulo', () => {
  it('o exemplo da dona: "Todos Os Pedidos" é "Todos os Pedidos"', () => {
    expect(emTitulo('Todos Os Pedidos')).toBe('Todos os Pedidos');
    expect(emTitulo('Todos os pedidos')).toBe('Todos os Pedidos');
    expect(emTitulo('todos os pedidos')).toBe('Todos os Pedidos');
  });

  it('a primeira letra de cada palavra em maiúscula, com as palavras de ligação em minúscula', () => {
    expect(emTitulo('Lista De Compras')).toBe('Lista de Compras');
    expect(emTitulo('Preço De Compra Por Unidade (R$)')).toBe('Preço de Compra por Unidade (R$)');
    expect(emTitulo('Marcar Como Entregue')).toBe('Marcar como Entregue');
    expect(emTitulo('Horário Para Receber O Pedido')).toBe('Horário para Receber o Pedido');
    expect(emTitulo('Usuários E Acessos')).toBe('Usuários e Acessos');
    expect(emTitulo('Informe o nome da receita.')).toBe('Informe o Nome da Receita.');
    expect(emTitulo('Entrega E Retirada')).toBe('Entrega e Retirada');
    expect(emTitulo('Das 13:00 Às 15:00')).toBe('Das 13:00 às 15:00');
    expect(emTitulo('Aguardando confirmação do pagamento.')).toBe('Aguardando Confirmação do Pagamento.');
  });

  it('a lista das palavras de ligação é a que a dona passou: cada uma fica em minúscula no meio da frase', () => {
    expect([...PALAVRAS_DE_LIGACAO].sort()).toEqual(
      'a o as os um uma uns umas de do da dos das em no na nos nas por pelo pela pelos pelas para pra com sem sob sobre entre até ao aos à às e ou mas que se como quando num numa'.split(' ').sort(),
    );
    for (const palavra of PALAVRAS_DE_LIGACAO) {
      const comMaiuscula = palavra[0].toLocaleUpperCase('pt-BR') + palavra.slice(1);
      expect(emTitulo(`Pedido ${comMaiuscula} Entrega`), palavra).toBe(`Pedido ${palavra} Entrega`);
      expect(emTitulo(`pedido ${palavra} entrega`), palavra).toBe(`Pedido ${palavra} Entrega`);
      // no começo da frase, maiúscula
      expect(emTitulo(`${palavra} entrega`), palavra).toBe(`${comMaiuscula} Entrega`);
    }
  });

  it('a primeira palavra da frase é sempre maiúscula: no começo e depois de ". ", ": ", "? " e "! "', () => {
    expect(emTitulo('Sem Preço')).toBe('Sem Preço');
    expect(emTitulo('A preparar')).toBe('A Preparar');
    expect(emTitulo('Em preparação')).toBe('Em Preparação');
    expect(emTitulo('Os Preços São Uma Base. Ajuste O Valor De Cada Insumo Conforme A Sua Região.')).toBe('Os Preços São uma Base. Ajuste o Valor de Cada Insumo Conforme a Sua Região.');
    expect(emTitulo('Saldo insuficiente: a saída é maior que o saldo em estoque.')).toBe('Saldo Insuficiente: A Saída É Maior que o Saldo em Estoque.');
    expect(emTitulo('Apagar o pedido para sempre? o pedido e o comprovante somem.')).toBe('Apagar o Pedido para Sempre? O Pedido e o Comprovante Somem.');
    expect(emTitulo('Pronto! o pedido foi salvo. a entrega passa para pronto.')).toBe('Pronto! O Pedido Foi Salvo. A Entrega Passa para Pronto.');
    expect(emTitulo('A quantidade não pode ser menor que a já comprada.')).toBe('A Quantidade Não Pode Ser Menor que a Já Comprada.');
  });

  it('um parêntese e os separadores também começam frase; a vírgula, o ponto e vírgula e um número, não', () => {
    expect(emTitulo('A combinar (a combinar pelo WhatsApp)')).toBe('A Combinar (A Combinar pelo WhatsApp)');
    expect(emTitulo('Aguardando Pagamento · A Combinar (WhatsApp)')).toBe('Aguardando Pagamento · A Combinar (WhatsApp)');
    expect(emTitulo('Configurações › Os Acessos Da Equipe')).toBe('Configurações › Os Acessos da Equipe');
    expect(emTitulo('1.755 Itens, 554 Sem Preço')).toBe('1.755 Itens, 554 sem Preço');
    expect(emTitulo('Página 2 De 8')).toBe('Página 2 de 8');
    expect(emTitulo('Sem saldo; Sem preço')).toBe('Sem Saldo; sem Preço');
    // a hora ("13:00") e a extensão (".xlsx") não começam frase
    expect(emTitulo('Entrega às 13:00 e retirada até 18:30 no local')).toBe('Entrega às 13:00 e Retirada até 18:30 no Local');
    expect(comecaFrase('')).toBe(true);
    expect(comecaFrase('Salvo. ')).toBe(true);
    expect(comecaFrase('Às 13:')).toBe(false);
    expect(comecaFrase('Lista ')).toBe(false);
    expect(comecaFrase('3 ')).toBe(false);
  });

  it('unidades, siglas e extensões de arquivo ficam como são', () => {
    expect(emTitulo('Informe a unidade (g, kg, ml, L ou und).')).toBe('Informe a Unidade (g, kg, ml, L ou und).');
    expect(emTitulo('Pagamento por PIX')).toBe('Pagamento por PIX');
    expect(emTitulo('Escolha um arquivo .xlsx ou .csv.')).toBe('Escolha um Arquivo .xlsx ou .csv.');
    expect(emTitulo('CEP com 8 números')).toBe('CEP com 8 Números');
    expect(emTitulo('WhatsApp com DDD')).toBe('WhatsApp com DDD');
    expect(emTitulo('FC e PAX do produto, em R$ por kg')).toBe('FC e PAX do Produto, em R$ por kg');
    // o que já vem todo em maiúsculas é sigla e não muda, mesmo parecendo uma palavra de ligação
    expect(emTitulo('Relatório DE vendas da NFE')).toBe('Relatório DE Vendas da NFE');
  });

  it('"e-mail" vira "E-mail" e parte de palavra composta não é palavra de ligação', () => {
    expect(emTitulo('E-mail inválido')).toBe('E-mail Inválido');
    expect(emTitulo('Informe seu e-mail')).toBe('Informe Seu E-mail');
    expect(emTitulo('Informe o e-mail ou o nome de usuário')).toBe('Informe o E-mail ou o Nome de Usuário');
    expect(emTitulo('bife de contra-filé')).toBe('Bife de Contra-Filé');
  });

  it('o que está entre aspas e os dados digitados não mudam', () => {
    expect(emTitulo('Unidade desconhecida: "caixa grande" (use g, kg, ml, L ou und).')).toBe('Unidade Desconhecida: "caixa grande" (Use g, kg, ml, L ou und).');
    expect(emTitulo('Cadastre o insumo "fita de cetim" antes de registrar a entrada no estoque.')).toBe('Cadastre o Insumo "fita de cetim" Antes de Registrar a Entrada no Estoque.');
    expect(emTitulo('farinha de trigo: a unidade ml não combina com a do cadastro (kg).', ['farinha de trigo'])).toBe(
      'farinha de trigo: A Unidade ml Não Combina com a do Cadastro (kg).',
    );
    expect(emTitulo('O insumo Torta Da Casa E Do Chef foi salvo', ['Torta Da Casa E Do Chef'])).toBe('O Insumo Torta Da Casa E Do Chef Foi Salvo');
  });

  it('situações dos pedidos e textos com WhatsApp', () => {
    expect(emTitulo('A combinar (WhatsApp)')).toBe('A Combinar (WhatsApp)');
    expect(emTitulo('Pronto para retirada')).toBe('Pronto para Retirada');
    expect(emTitulo('Fora da vitrine')).toBe('Fora da Vitrine');
    expect(emTitulo('Em transporte')).toBe('Em Transporte');
  });

  it('texto que já está no padrão volta igual', () => {
    for (const texto of ['Horário para Receber o Pedido', 'Das 13:00 às 15:00', 'O Pedido Já Está Nessa Situação.', 'Todos os Pedidos', 'Sem Preço', 'Acessos da Equipe', 'A Combinar (WhatsApp)'])
      expect(emTitulo(texto)).toBe(texto);
  });
});
