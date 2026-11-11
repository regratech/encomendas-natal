/**
 * As novidades do sistema (desenho `2026-11-09-central-de-avisos`, item 1): as melhorias e as funcionalidades novas,
 * escritas por nós a cada publicação, com o texto aprovado pela dona, e mostradas na aba "Novidades do Regra 3" da caixa
 * de entrada do Regra 3 (de onde o ADM do Regra 3 pode compartilhar com os buffets). A mais nova primeiro.
 *
 * `id`: fixo (a marca de "Compartilhado" fica guardada por ele); `data`: o dia da publicação (AAAA-MM-DD).
 */
export interface NovidadeDoSistema {
  id: string;
  data: string;
  titulo: string;
  texto: string;
}

export const NOVIDADES_DO_SISTEMA: readonly NovidadeDoSistema[] = [
  {
    id: '2026-11-09-central-de-novidades',
    data: '2026-11-09',
    // TEXTO PARA A DONA APROVAR antes de publicar (título e texto)
    titulo: 'Central de novidades na caixa de entrada',
    texto:
      'A caixa de entrada passa a exibir as novidades do Festa salva: quando houver uma receita ou um produto novo, você pode copiá-lo para a sua loja diretamente, com um clique.',
  },
];
