import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import { emFrase } from '@/lib/titulo';

/** As telas da prévia local (`/preview.html?tela=...`), cada uma em quadros do tamanho do computador e do celular. */
interface Quadro {
  titulo: string;
  rota: string;
  largura: number;
  altura: number;
}

const COMPUTADOR = 1280;
const CELULAR = 390;

const banner = (previa: string): Quadro[] => [
  { titulo: 'Computador', rota: `/?previa=${previa}`, largura: COMPUTADOR, altura: 720 },
  { titulo: 'Celular', rota: `/?previa=${previa}`, largura: CELULAR, altura: 720 },
];

/** As páginas das Configurações (10/11/2026): no computador largo, no computador de 1024 px (com o menu aberto) e no celular. */
const PAGINAS_DAS_CONFIGURACOES = [
  { id: 'informacoes-do-buffet', nome: 'Informações da loja', altura: 1900, alturaNoCelular: 2600 },
  { id: 'retirada', nome: 'Retirada', altura: 1500, alturaNoCelular: 2200 },
  { id: 'frete', nome: 'Frete', altura: 1500, alturaNoCelular: 2200 },
  { id: 'cupons-de-desconto', nome: 'Cupons de desconto', altura: 1100, alturaNoCelular: 1500 },
  { id: 'acessos-da-equipe', nome: 'Acessos da equipe', altura: 900, alturaNoCelular: 1200 },
];
function telasDasConfiguracoes(aba: string, altura: number, alturaNoCelular: number): Quadro[] {
  const rota = `/adm/configuracoes?aba=${aba}&previa=configuracoes&logo=largo`;
  return [
    { titulo: 'Computador (1280 px)', rota, largura: COMPUTADOR, altura },
    { titulo: 'Computador pequeno (1024 px)', rota, largura: 1024, altura },
    { titulo: 'Celular', rota, largura: CELULAR, altura: alturaNoCelular },
  ];
}

const LOGOS = [
  { id: 'largo', nome: 'Logo largo' },
  { id: 'quadrado', nome: 'Logo quadrado' },
  { id: 'alto', nome: 'Logo alto' },
];

/** Modelos festa salva (11/11/2026): o menu e a página com o nome e o ícone novos, e as janelas só de leitura (um produto e uma receita que a loja ainda não copiou). */
const MODELOS = '/adm/nossos-modelos?previa=modelos';
const clicar = (nome: string) => '&clicar=' + encodeURIComponent(emFrase(nome));
const PRODUTO_DE_EXEMPLO = PRODUTOS_DA_PLANILHA[1].nome;
const RECEITA_DE_EXEMPLO = RECEITAS[1].titulo;
const RECEITAS_NA_PREVIA = '/adm/nossos-modelos?aba=receitas&previa=modelos' + clicar(RECEITA_DE_EXEMPLO);

const EVENTOS_NO_REGRA3 = '/adm/nossos-modelos?aba=eventos&previa=modelos-regra3';
const EVENTOS_NA_LOJA = '/adm/nossos-modelos?aba=eventos&previa=modelos';
const AVISO_NA_LOJA = '/adm/caixa-de-entrada?previa=avisos&clicar=' + encodeURIComponent('Fotos novas para o Natal');

/** A Administração geral (11/11/2026): cada tela no computador e no celular. */
const geral = (rota: string, altura: number, alturaNoCelular: number, previa = 'geral'): Quadro[] => {
  const comPrevia = `${rota}${rota.includes('?') ? '&' : '?'}previa=${previa}`;
  return [
    { titulo: 'Computador', rota: comPrevia, largura: COMPUTADOR, altura },
    { titulo: 'Celular', rota: comPrevia, largura: CELULAR, altura: alturaNoCelular },
  ];
};

/** As cores da Administração geral (o ocre do sistema, escolhido pela dona em 11/11/2026), com o indicador novo dentro das lojas. */
const coresDaGeral = (): Quadro[] => {
  const q = (titulo: string, rota: string, largura: number, altura: number, previa = 'geral'): Quadro => ({ titulo, rota: `${rota}${rota.includes('?') ? '&' : '?'}previa=${previa}`, largura, altura });
  return [
    q('Início no computador', '/adm/geral', COMPUTADOR, 900),
    q('Início no celular', '/adm/geral', CELULAR, 900),
    q('Loja de testes no computador', '/adm/configuracoes', COMPUTADOR, 800),
    q('Loja de testes no celular', '/adm/pedidos', CELULAR, 800),
    q('Dentro de outra loja no computador', '/adm/produtos', COMPUTADOR, 800, 'outra-loja'),
    q('Dentro de outra loja no computador de 1024 px', '/adm/produtos', 1024, 800, 'outra-loja'),
    q('Dentro de outra loja no celular', '/adm/produtos', CELULAR, 800, 'outra-loja'),
  ];
};
/** A vitrine viva no ADM (11/11/2026): a aba "Na vitrine", a janela das categorias e a escolha do ícone das Tortas (os textos dos botões, como estão na tela). */
// padrão-dos-textos: manter
const ICONES_NA_JANELA = `/adm/produtos?previa=vitrine-viva&clicar=${encodeURIComponent('Na vitrine|Categorias|Ícone da categoria Tortas')}`;

/** O desenho da vitrine da dona (12/11/2026): o topo, a barra das categorias, os títulos e os produtos novos. */
const modeloDaDona = (previa: string): Quadro[] => [
  { titulo: 'Computador', rota: `/?previa=${previa}`, largura: COMPUTADOR, altura: 1500 },
  { titulo: 'Celular', rota: `/?previa=${previa}`, largura: CELULAR, altura: 1600 },
];

/** As avaliações (12/11/2026): a nota na capa e a janela, o "Avaliar pedido" da cliente e a página do ADM. */
const AVALIACOES = (rota: string, extra = '') => `${rota}${rota.includes('?') ? '&' : '?'}previa=avaliacoes${extra}`;
const ABRIR = (texto: string) => `&clicar=${encodeURIComponent(texto)}`;
const avaliacoes = (rota: string, altura: number, alturaNoCelular: number, extra = ''): Quadro[] => [
  { titulo: 'Computador', rota: AVALIACOES(rota, extra), largura: COMPUTADOR, altura },
  { titulo: 'Celular', rota: AVALIACOES(rota, extra), largura: CELULAR, altura: alturaNoCelular },
];

/** Os ajustes da vitrine de 13/11/2026: o traço do tamanho do nome da categoria e o fim da barra das categorias. */
const CATEGORIA_ESCOLHIDA = (categoria: string) => `/?previa=vitrine-modelo&clicar=${encodeURIComponent(categoria)}`;
/** As avaliações opcionais (13/11/2026): ligadas sem nenhuma ainda, e a chave em Configurações › Informações da loja. */
const SEM_AVALIACOES = (rota: string) => `${rota}?previa=avaliacoes-vazias`;
const CHAVE_DAS_AVALIACOES = (previa: string) => `/adm/configuracoes?previa=${previa}`;

/** As embalagens (13/11/2026): a janela maior com "Excluir", os produtos dela e a escolha no produto, na loja e na biblioteca. */
const NA_LOJA = (rota: string, cliques: string) => `${rota}?previa=embalagens&embalagens=1&clicar=${encodeURIComponent(cliques)}`;
const NA_BIBLIOTECA = (rota: string, cliques: string) => `${rota}?previa=geral&embalagens=1&clicar=${encodeURIComponent(cliques)}`;
const quadrosDe = (rota: string, altura: number, alturaNoCelular: number, antes = ''): Quadro[] => [
  { titulo: `${antes}computador`, rota, largura: COMPUTADOR, altura },
  { titulo: `${antes}celular`, rota, largura: CELULAR, altura: alturaNoCelular },
];
const PRODUTO_COM_CAIXA = PRODUTO_DE_EXEMPLO;

export const TELAS: Record<string, { titulo: string; quadros: Quadro[] }> = {
  'embalagem-janela-loja': { titulo: 'Embalagem: a janela maior (loja)', quadros: quadrosDe(NA_LOJA('/adm/embalagens', 'Editar'), 1000, 900) },
  'embalagem-janela-biblioteca': { titulo: 'Embalagem: a janela maior com "Excluir" (em "Modelos festa salva")', quadros: quadrosDe(NA_BIBLIOTECA('/adm/geral/modelos/embalagens', 'Editar'), 1000, 900) },
  'embalagem-excluir': { titulo: 'Embalagem: "Excluir" dentro da janela (a confirmação)', quadros: quadrosDe(NA_BIBLIOTECA('/adm/geral/modelos/embalagens', 'Editar|Excluir'), 1000, 900) },
  'embalagem-produtos': {
    titulo: 'Embalagem: os produtos que usam esta embalagem (a busca e a embalagem de hoje)',
    quadros: [
      ...quadrosDe(NA_LOJA('/adm/embalagens', 'Editar'), 1700, 2600, 'Loja no '),
      ...quadrosDe(NA_BIBLIOTECA('/adm/geral/modelos/embalagens', 'Editar'), 1700, 2600, 'Biblioteca no '),
    ],
  },
  'produto-escolher-embalagem': {
    titulo: 'Produto: escolher a embalagem (a lista aberta)',
    quadros: [
      // padrão-dos-textos: manter (os textos dos botões, como estão na tela)
      ...quadrosDe(NA_LOJA('/adm/produtos', 'Novo produto|Escolher embalagem'), 900, 900, 'Novo produto no '),
      ...quadrosDe(NA_LOJA('/adm/produtos', `${PRODUTO_COM_CAIXA}|Trocar`), 900, 900, 'Produto da planilha no '),
      ...quadrosDe(NA_BIBLIOTECA('/adm/geral/modelos/produtos', `${PRODUTO_COM_CAIXA}|Trocar`), 900, 900, 'Biblioteca no '),
    ],
  },
  'produto-embalagem-escolhida': {
    titulo: 'Produto: a embalagem escolhida (imagem, "Trocar" e "Remover")',
    quadros: [
      // padrão-dos-textos: manter (os textos dos botões, como estão na tela)
      ...quadrosDe(NA_LOJA('/adm/produtos', 'Novo produto|Escolher embalagem|Caixa kraft com visor'), 1500, 1900, 'Novo produto no '),
      ...quadrosDe(NA_LOJA('/adm/produtos', PRODUTO_COM_CAIXA), 1500, 1900, 'Produto da planilha no '),
    ],
  },
  'geral-topo-no-meio': {
    titulo: 'Administração geral: o menu no meio do topo',
    quadros: [1440, COMPUTADOR, 1024, 768, CELULAR, 320].map((largura) => ({ titulo: `${largura} px`, rota: '/adm/geral?previa=geral', largura, altura: 260 })),
  },
  'categorias-traco': {
    titulo: 'Vitrine: o traço da categoria escolhida do tamanho do nome',
    quadros: [
      { titulo: 'Computador: uma categoria de nome longo', rota: CATEGORIA_ESCOLHIDA('Pratos Principais'), largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Celular: uma categoria de nome longo', rota: CATEGORIA_ESCOLHIDA('Acompanhamentos'), largura: CELULAR, altura: 1100 },
    ],
  },
  'categorias-fim-da-barra': {
    titulo: 'Vitrine: a última categoria inteira no fim da barra',
    quadros: [
      { titulo: 'Celular: a última escolhida (a barra no fim)', rota: CATEGORIA_ESCOLHIDA('Sobremesas'), largura: CELULAR, altura: 600 },
      { titulo: 'Celular estreito (320 px)', rota: CATEGORIA_ESCOLHIDA('Sobremesas'), largura: 320, altura: 600 },
      { titulo: 'Computador pequeno (768 px)', rota: CATEGORIA_ESCOLHIDA('Sobremesas'), largura: 768, altura: 600 },
    ],
  },
  'avaliacoes-sem-nenhuma': {
    titulo: 'Avaliações ligadas e sem nenhuma: as estrelas perto do nome',
    quadros: [
      { titulo: 'Computador', rota: SEM_AVALIACOES('/'), largura: COMPUTADOR, altura: 800 },
      { titulo: 'Celular', rota: SEM_AVALIACOES('/'), largura: CELULAR, altura: 900 },
    ],
  },
  'avaliacoes-pagina-vazia': {
    titulo: 'Avaliações ligadas e sem nenhuma: a página',
    quadros: [
      { titulo: 'Computador', rota: SEM_AVALIACOES('/avaliacoes'), largura: COMPUTADOR, altura: 700 },
      { titulo: 'Celular', rota: SEM_AVALIACOES('/avaliacoes'), largura: CELULAR, altura: 800 },
    ],
  },
  'avaliacoes-chave-adm': {
    titulo: 'Avaliações: a chave nas configurações (desligadas e ligadas)',
    quadros: [
      { titulo: 'Computador: desligadas (o padrão)', rota: CHAVE_DAS_AVALIACOES('avaliacoes-desligadas'), largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Computador: ligadas', rota: CHAVE_DAS_AVALIACOES('avaliacoes'), largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Celular: desligadas', rota: CHAVE_DAS_AVALIACOES('avaliacoes-desligadas'), largura: CELULAR, altura: 1400 },
      { titulo: 'Vitrine com elas desligadas (sem estrelas)', rota: '/?previa=avaliacoes-desligadas', largura: CELULAR, altura: 800 },
    ],
  },
  'avaliacoes-vitrine': { titulo: 'Avaliações: a nota perto do nome da loja', quadros: avaliacoes('/', 800, 900) },
  'avaliacoes-pagina': { titulo: 'Avaliações: a página da vitrine (a aba só com as avaliações)', quadros: avaliacoes('/avaliacoes', 1500, 2200) },
  // padrão-dos-textos: manter (o nome da página)
  'avaliacoes-meus-pedidos': { titulo: 'Avaliações: "Avaliar pedido" em Meus pedidos', quadros: avaliacoes('/meus-pedidos', 900, 1300) },
  'avaliacoes-formulario': { titulo: 'Avaliações: "Como foi o seu pedido?"', quadros: avaliacoes('/meus-pedidos/pedido-para-avaliar', 800, 800, ABRIR('Avaliar pedido')) },
  'avaliacoes-feita': { titulo: 'Avaliações: o pedido já avaliado (com a resposta da loja)', quadros: avaliacoes('/meus-pedidos/a5', 900, 1300) },
  'avaliacoes-adm': { titulo: 'Avaliações no ADM: responder, esconder e mostrar', quadros: avaliacoes('/adm/avaliacoes', 1100, 1500) },
  'avaliacoes-adm-responder': { titulo: 'Avaliações no ADM: responder', quadros: avaliacoes('/adm/avaliacoes', 1100, 1500, ABRIR('Responder')) },
  'vitrine-modelo': { titulo: 'Vitrine no desenho da dona: modo cartões', quadros: modeloDaDona('vitrine-modelo') },
  'vitrine-modelo-lista': { titulo: 'Vitrine no desenho da dona: modo lista', quadros: modeloDaDona('vitrine-modelo-lista') },
  'cores-da-geral': { titulo: 'Cores da administração geral (o ocre do sistema) e o indicador dentro das lojas', quadros: coresDaGeral() },
  'geral-inicio': { titulo: 'Administração geral: início', quadros: geral('/adm/geral', 900, 1700) },
  // o menu na mesma linha do logo (13/11/2026): em cada largura, do computador ao celular
  'geral-topo': {
    titulo: 'Administração geral: o menu na linha do logo, em cada largura',
    quadros: [
      { titulo: 'Computador (1280 px)', rota: '/adm/geral?previa=geral', largura: COMPUTADOR, altura: 500 },
      { titulo: 'Computador pequeno (1024 px)', rota: '/adm/geral?previa=geral', largura: 1024, altura: 500 },
      { titulo: 'Tablet (768 px)', rota: '/adm/geral?previa=geral', largura: 768, altura: 500 },
      { titulo: 'Celular', rota: '/adm/geral?previa=geral', largura: CELULAR, altura: 500 },
    ],
  },
  'geral-lojas': { titulo: 'Administração geral: lojas', quadros: geral('/adm/geral/lojas', 900, 1300) },
  // Avisos e Novidades numa aba só (13/11/2026): as duas partes; o endereço antigo das Novidades leva à parte dela
  'geral-avisos': { titulo: 'Administração geral: avisos (o novo aviso e os enviados)', quadros: geral('/adm/geral/avisos', 1400, 1900) },
  'geral-novidades': { titulo: 'Administração geral: avisos (as novidades, pelo endereço antigo)', quadros: geral('/adm/geral/novidades', 800, 1000) },
  'geral-modelos': { titulo: 'Administração geral: a lista das cinco partes dos modelos', quadros: geral('/adm/geral/modelos', 900, 1500) },
  // a biblioteca dos modelos (12/11/2026): uma página de cada tipo, em modo biblioteca
  'geral-modelos-produtos': { titulo: 'Modelos festa salva: produtos (publicado ou rascunho)', quadros: geral('/adm/geral/modelos/produtos', 1300, 1900) },
  'geral-modelos-insumos': { titulo: 'Modelos festa salva: insumos (a quantidade da compra)', quadros: geral('/adm/geral/modelos/insumos', 1100, 1500) },
  'geral-modelos-insumo-novo': {
    titulo: 'Modelos festa salva: novo insumo com a quantidade da compra',
    quadros: geral(`/adm/geral/modelos/insumos?clicar=${encodeURIComponent('Novo insumo')}`, 900, 1100),
  },
  'geral-modelos-embalagens': { titulo: 'Modelos festa salva: embalagens (o link do fornecedor)', quadros: geral(`/adm/geral/modelos/embalagens?clicar=${encodeURIComponent('Editar')}`, 1100, 1400) },
  'geral-modelos-receitas': { titulo: 'Modelos festa salva: receitas (oferecer)', quadros: geral('/adm/geral/modelos/receitas', 1300, 1900) },
  'geral-modelos-eventos': {
    titulo: 'Modelos festa salva: eventos (novo e editar, o título no meio do ícone)',
    quadros: [
      ...geral('/adm/geral/modelos/eventos', 1100, 1500),
      ...geral(`/adm/geral/modelos/eventos?clicar=${encodeURIComponent('Novo evento')}`, 1100, 1500).map((q) => ({ ...q, titulo: `${q.titulo}: novo evento` })),
      ...geral('/adm/geral/modelos/eventos?clicar=Editar', 1100, 1500).map((q) => ({ ...q, titulo: `${q.titulo}: editar` })),
    ],
  },

  'loja-de-testes': { titulo: 'Loja de testes (a administradora da plataforma)', quadros: geral('/adm/pedidos', 800, 900) },
  'loja-de-testes-modelos': { titulo: 'Loja de testes: os modelos como as lojas veem', quadros: geral('/adm/nossos-modelos', 1000, 1300) },
  'loja-de-testes-caixa': { titulo: 'Loja de testes: caixa de entrada', quadros: geral('/adm/caixa-de-entrada', 600, 800) },
  'outra-loja': { titulo: 'Dentro de outra loja', quadros: geral('/adm/pedidos', 800, 900, 'outra-loja') },
  // "Voltar à administração geral" por último no topo da loja (13/11/2026)
  'topo-da-loja': {
    titulo: 'Topo da loja: "Voltar à administração geral" depois de todos os ícones',
    quadros: [
      { titulo: 'Loja Regra 3 (1280 px)', rota: '/adm/pedidos?previa=geral', largura: COMPUTADOR, altura: 300 },
      { titulo: 'Outra loja (1280 px)', rota: '/adm/pedidos?previa=outra-loja', largura: COMPUTADOR, altura: 300 },
      { titulo: 'Outra loja (1024 px)', rota: '/adm/pedidos?previa=outra-loja', largura: 1024, altura: 300 },
    ],
  },
  'outra-loja-produtos': { titulo: 'Dentro de outra loja: produtos (a barra que acompanha a rolagem)', quadros: geral('/adm/produtos', 900, 1100, 'outra-loja') },
  // a vitrine viva (11/11/2026): os cartões novos, os ícones na barra e as animações
  'vitrine-viva': {
    titulo: 'Vitrine viva: modo cartões (o desenho novo) e ícones das categorias',
    quadros: [
      { titulo: 'Computador', rota: '/?previa=vitrine-viva', largura: COMPUTADOR, altura: 1500 },
      { titulo: 'Celular', rota: '/?previa=vitrine-viva', largura: CELULAR, altura: 1500 },
    ],
  },
  'vitrine-viva-lista': {
    titulo: 'Vitrine viva: modo lista (como antes)',
    quadros: [
      { titulo: 'Computador', rota: '/?previa=vitrine-viva-lista', largura: COMPUTADOR, altura: 1500 },
      { titulo: 'Celular', rota: '/?previa=vitrine-viva-lista', largura: CELULAR, altura: 1500 },
    ],
  },
  'vitrine-viva-adm': {
    titulo: 'Vitrine viva no ADM: ícone da categoria',
    quadros: [
      { titulo: 'Categorias no computador', rota: ICONES_NA_JANELA, largura: COMPUTADOR, altura: 900 },
      { titulo: 'Categorias no celular', rota: ICONES_NA_JANELA, largura: CELULAR, altura: 1000 },
    ],
  },
  'banner-estatico': { titulo: 'Banner estático (uma foto)', quadros: banner('banner-estatico') },
  'banner-automatico': { titulo: 'Banner em carrossel automático (3 fotos, 4 segundos cada)', quadros: banner('banner-automatico') },
  'banner-manual': { titulo: 'Banner em carrossel manual (setas dos lados; no celular, arrastar)', quadros: banner('banner-manual') },
  logos: {
    titulo: 'Logos de formatos diferentes no topo, na capa e na página de entrar',
    quadros: LOGOS.flatMap((l) => [
      { titulo: `${l.nome}: vitrine no celular`, rota: `/?previa=logos&logo=${l.id}`, largura: CELULAR, altura: 560 },
      { titulo: `${l.nome}: entrar no celular`, rota: `/entrar?previa=logos&logo=${l.id}&sem-sessao=1`, largura: CELULAR, altura: 560 },
      { titulo: `${l.nome}: topo do ADM no computador`, rota: `/adm/pedidos?previa=logos&logo=${l.id}`, largura: COMPUTADOR, altura: 160 },
    ]),
  },
  identidade: {
    titulo: 'Identidade visual (uma só, em grupos)',
    quadros: telasDasConfiguracoes('identidade-visual', 2400, 4300),
  },
  ...Object.fromEntries(
    PAGINAS_DAS_CONFIGURACOES.map((p) => [`configuracoes-${p.id}`, { titulo: `Configurações: ${p.nome}`, quadros: telasDasConfiguracoes(p.id, p.altura, p.alturaNoCelular) }]),
  ),
  'models-festa-salva': {
    titulo: `${NOME_DOS_MODELOS}: o menu e a página`,
    quadros: [
      { titulo: 'Computador', rota: MODELOS, largura: COMPUTADOR, altura: 1000 },
      { titulo: 'Celular', rota: MODELOS, largura: CELULAR, altura: 1400 },
    ],
  },
  'models-produto': {
    titulo: `${NOME_DOS_MODELOS}: produto do Festa salva, só para ler`,
    quadros: [
      { titulo: 'Computador', rota: MODELOS + clicar(PRODUTO_DE_EXEMPLO), largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Celular', rota: MODELOS + clicar(PRODUTO_DE_EXEMPLO), largura: CELULAR, altura: 800 },
    ],
  },
  'models-receita': {
    titulo: `${NOME_DOS_MODELOS}: receita do Festa salva, só para ler`,
    quadros: [
      { titulo: 'Computador', rota: RECEITAS_NA_PREVIA, largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Celular', rota: RECEITAS_NA_PREVIA, largura: CELULAR, altura: 800 },
    ],
  },
  envio: {
    titulo: 'Orientação antes de enviar: fotos do produto e imagem da embalagem',
    quadros: [
      { titulo: 'Produto no computador', rota: `/adm/produtos?previa=envio&clicar=${encodeURIComponent('Novo produto')}`, largura: COMPUTADOR, altura: 1400 },
      { titulo: 'Produto no celular', rota: `/adm/produtos?previa=envio&clicar=${encodeURIComponent('Novo produto')}`, largura: CELULAR, altura: 1800 },
      { titulo: 'Nova embalagem no computador', rota: `/adm/embalagens?previa=envio&clicar=${encodeURIComponent('+ Cadastrar nova embalagem')}`, largura: COMPUTADOR, altura: 900 },
      { titulo: 'Nova embalagem no celular', rota: `/adm/embalagens?previa=envio&clicar=${encodeURIComponent('+ Cadastrar nova embalagem')}`, largura: CELULAR, altura: 900 },
    ],
  },
  // os eventos de Modelos festa salva (11/11/2026)
  'eventos-regra3': {
    titulo: 'Eventos no Regra 3: criar, editar, excluir e escolher os itens',
    quadros: [
      { titulo: 'Computador', rota: EVENTOS_NO_REGRA3, largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Computador: novo evento', rota: EVENTOS_NO_REGRA3 + clicar('Novo evento'), largura: COMPUTADOR, altura: 1100 },
      { titulo: 'Celular', rota: EVENTOS_NO_REGRA3, largura: CELULAR, altura: 1300 },
      { titulo: 'Celular: escolher itens', rota: EVENTOS_NO_REGRA3 + clicar('Escolher itens'), largura: CELULAR, altura: 1500 },
    ],
  },
  'eventos-loja': {
    titulo: 'Eventos na loja: "Adicionar todos à minha loja" e "Escolher itens"',
    quadros: [
      { titulo: 'Computador', rota: EVENTOS_NA_LOJA, largura: COMPUTADOR, altura: 900 },
      { titulo: 'Computador: escolher itens', rota: EVENTOS_NA_LOJA + clicar('Escolher itens'), largura: COMPUTADOR, altura: 1300 },
      { titulo: 'Celular', rota: EVENTOS_NA_LOJA, largura: CELULAR, altura: 1100 },
    ],
  },
  // os anexos dos avisos (11/11/2026)
  'avisos-novo': {
    titulo: 'Novo aviso com anexos (a administradora da plataforma)',
    quadros: [
      { titulo: 'Computador', rota: '/adm/caixa-de-entrada?previa=avisos-regra3', largura: COMPUTADOR, altura: 1500 },
      { titulo: 'Computador: o menu de anexar aberto', rota: '/adm/caixa-de-entrada?previa=avisos-regra3&clicar=Anexar', largura: COMPUTADOR, altura: 1500 },
      { titulo: 'Celular: o menu de anexar aberto', rota: '/adm/caixa-de-entrada?previa=avisos-regra3&clicar=Anexar', largura: CELULAR, altura: 1900 },
    ],
  },
  'avisos-loja': {
    titulo: 'Aviso com anexos na caixa da loja',
    quadros: [
      { titulo: 'Computador', rota: AVISO_NA_LOJA, largura: COMPUTADOR, altura: 1000 },
      { titulo: 'Celular', rota: AVISO_NA_LOJA, largura: CELULAR, altura: 1100 },
    ],
  },
};

export function Painel({ tela }: { tela: string }) {
  const escolhida = TELAS[tela];
  const pagina = (mudar: Record<string, string>) => `/preview.html?${new URLSearchParams({ tela, ...mudar })}`;
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="font-titulo text-2xl font-semibold">Prévia local</h1>
      <nav className="mt-3 flex flex-wrap gap-2">
        {Object.entries(TELAS).map(([id, t]) => (
          <a key={id} href={pagina({ tela: id })} className={`rounded-md border border-border px-3 py-1.5 text-sm ${id === tela ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>
            {t.titulo}
          </a>
        ))}
      </nav>

      {escolhida && (
        <section className="mt-6">
          <h2 className="font-titulo text-lg font-semibold">{escolhida.titulo}</h2>
          <div className="mt-4 flex flex-wrap items-start gap-6">
            {escolhida.quadros.map((q) => (
              <figure key={q.titulo} className="grid gap-2">
                <figcaption className="text-sm font-semibold text-muted-foreground">{q.titulo}</figcaption>
                <iframe title={q.titulo} src={q.rota} width={q.largura} height={q.altura} className="rounded-lg border border-border bg-card shadow-cartao" />
              </figure>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
