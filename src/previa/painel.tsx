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
  { id: 'informacoes-do-buffet', nome: 'Informações do buffet', altura: 1900, alturaNoCelular: 2600 },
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

export const TELAS: Record<string, { titulo: string; quadros: Quadro[] }> = {
  'banner-estatico': { titulo: 'Banner estático (uma foto)', quadros: banner('banner-estatico') },
  'banner-automatico': { titulo: 'Banner em carrossel automático (3 fotos, 6 segundos cada)', quadros: banner('banner-automatico') },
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
  envio: {
    titulo: 'Orientação antes de enviar: fotos do produto e imagem da embalagem',
    quadros: [
      { titulo: 'Produto no computador', rota: `/adm/produtos?previa=envio&clicar=${encodeURIComponent('Novo produto')}`, largura: COMPUTADOR, altura: 1400 },
      { titulo: 'Produto no celular', rota: `/adm/produtos?previa=envio&clicar=${encodeURIComponent('Novo produto')}`, largura: CELULAR, altura: 1800 },
      { titulo: 'Nova embalagem no computador', rota: `/adm/embalagens?previa=envio&clicar=${encodeURIComponent('+ Cadastrar nova embalagem')}`, largura: COMPUTADOR, altura: 900 },
      { titulo: 'Nova embalagem no celular', rota: `/adm/embalagens?previa=envio&clicar=${encodeURIComponent('+ Cadastrar nova embalagem')}`, largura: CELULAR, altura: 900 },
    ],
  },
};

export function Painel({ tela }: { tela: string }) {
  const escolhida = TELAS[tela];
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="font-titulo text-2xl font-semibold">Prévia local</h1>
      <nav className="mt-3 flex flex-wrap gap-2">
        {Object.entries(TELAS).map(([id, t]) => (
          <a key={id} href={`/preview.html?tela=${id}`} className={`rounded-md border border-border px-3 py-1.5 text-sm ${id === tela ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>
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
