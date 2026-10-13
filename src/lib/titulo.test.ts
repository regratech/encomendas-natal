import { describe, expect, it } from 'vitest';
import { emTitulo } from './titulo';

describe('emTitulo', () => {
  it('põe a primeira letra de cada palavra em maiúscula, também nas preposições, e mantém acentos e pontuação', () => {
    expect(emTitulo('Informe o nome.')).toBe('Informe O Nome.');
    expect(emTitulo('Informe o nome da receita.')).toBe('Informe O Nome Da Receita.');
    expect(emTitulo('A quantidade não pode ser menor que a já comprada.')).toBe('A Quantidade Não Pode Ser Menor Que A Já Comprada.');
    expect(emTitulo('Saldo insuficiente: a saída é maior que o saldo em estoque.')).toBe('Saldo Insuficiente: A Saída É Maior Que O Saldo Em Estoque.');
  });

  it('unidades, siglas e extensões de arquivo ficam como são', () => {
    expect(emTitulo('Informe a unidade (g, kg, ml, L ou und).')).toBe('Informe A Unidade (g, kg, ml, L Ou und).');
    expect(emTitulo('Pagamento por PIX')).toBe('Pagamento Por PIX');
    expect(emTitulo('Escolha um arquivo .xlsx ou .csv.')).toBe('Escolha Um Arquivo .xlsx Ou .csv.');
  });

  it('o que está entre aspas e os dados digitados não mudam', () => {
    expect(emTitulo('Unidade desconhecida: "caixa grande" (use g, kg, ml, L ou und).')).toBe('Unidade Desconhecida: "caixa grande" (Use g, kg, ml, L Ou und).');
    expect(emTitulo('Cadastre o insumo "fita de cetim" antes de registrar a entrada no estoque.')).toBe('Cadastre O Insumo "fita de cetim" Antes De Registrar A Entrada No Estoque.');
    expect(emTitulo('farinha de trigo: a unidade ml não combina com a do cadastro (kg).', ['farinha de trigo'])).toBe(
      'farinha de trigo: A Unidade ml Não Combina Com A Do Cadastro (kg).',
    );
  });

  it('situações e mensagens dos pedidos: siglas (CEP, DDD, PIX) e WhatsApp ficam como são; "e-mail" vira "E-mail"', () => {
    expect(emTitulo('A preparar')).toBe('A Preparar');
    expect(emTitulo('Em preparação')).toBe('Em Preparação');
    expect(emTitulo('Aguardando confirmação do pagamento.')).toBe('Aguardando Confirmação Do Pagamento.');
    expect(emTitulo('CEP com 8 números')).toBe('CEP Com 8 Números');
    expect(emTitulo('WhatsApp com DDD')).toBe('WhatsApp Com DDD');
    expect(emTitulo('A combinar (WhatsApp)')).toBe('A Combinar (WhatsApp)');
    expect(emTitulo('E-mail inválido')).toBe('E-mail Inválido');
    expect(emTitulo('Informe seu e-mail')).toBe('Informe Seu E-mail');
  });

  it('texto que já está no padrão volta igual', () => {
    for (const texto of ['Horário Para Receber O Pedido', 'Das 13:00 Às 15:00', 'O Pedido Já Está Nessa Situação.']) expect(emTitulo(texto)).toBe(texto);
  });
});
