import { useQuery } from '@tanstack/react-query';
import { Car, ChevronLeft, ChevronRight, Store, Truck, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AtribuirEntrega, BotaoDaAtribuicao } from '@/adm/atribuir-entrega';
import { EscolherVeiculo } from '@/adm/escolher-veiculo';
import { useMudarEntrega } from '@/adm/usar-mudar-entrega';
import { CAMINHO_DOS_ENTREGADORES } from '@/adm/usuarios';
import { JanelaDeVeiculos } from '@/adm/veiculos';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { RecebimentoDoPedido } from '@/componentes/recebimento-do-pedido';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { SeloDeSituacao, textoDaSituacaoDaEntrega } from '@/componentes/selo-de-situacao';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { useVeiculos } from '@/dados/consultas';
import { useEntregadores } from '@/dados/consultas-entregas';
import { useRepositorios } from '@/dados/contexto';
import { rotuloDaEntrega } from '@/dominio/agenda';
import { atribuicaoLida, perguntaVeiculo, usaVeiculo } from '@/dominio/atribuicao';
import type { EntregadorNaTela } from '@/dominio/entregadores';
import { formatarReais } from '@/dominio/dinheiro';
import { podeAcessar } from '@/dominio/permissoes';
import { ehRetirada, MENSAGEM_AGUARDANDO_CONFIRMACAO, SITUACOES_DA_ENTREGA, numeroDoPedido, podeMudarEntrega, type Pedido, type SituacaoDaEntrega } from '@/dominio/pedidos';
import { rotuloDoVeiculo, veiculosDoTipo, type Veiculo } from '@/dominio/veiculos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/**
 * O veículo da entrega, trocado direto no cartão em qualquer situação: os veículos cadastrados (no Entregador
 * Particular, só os do tipo escolhido, Moto ou Carro) e "Sem veículo" (apagado quando não há). Se o veículo do pedido
 * foi removido do cadastro, aparece "Veículo excluído".
 */
function SeletorDoVeiculo(props: { pedido: Pedido; veiculos: Veiculo[] | undefined; desativado: boolean; aoTrocar(veiculoId: string | null): void }) {
  const { pedido: p, desativado, aoTrocar } = props;
  const lida = atribuicaoLida(p.atribuicao);
  const veiculos = veiculosDoTipo(props.veiculos ?? [], lida?.modalidade === 'entregador' ? lida.tipoDeVeiculo : undefined);
  const carregado = !!props.veiculos;
  const atual = p.veiculoId ?? '';
  const naoAchado = !!atual && !veiculos.some((v) => v.id === atual);
  const removido = naoAchado && carregado;
  return (
    <Seletor
      compacto
      icone={<Car />}
      aria-label={`Veículo do pedido ${numeroDoPedido(p.numero)}`}
      value={atual}
      disabled={desativado || !carregado}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onChange={(e) => {
        const novo = e.target.value;
        if (novo !== atual) aoTrocar(novo || null);
      }}
      className="numeros h-8 text-[12px]"
      // o texto mostrado fica no contorno do Seletor: tamanho e cor (apagado sem veículo) vão nele
      classeDoContorno={cn('numeros after:text-[12px]', (!atual || removido) && 'after:text-muted-foreground')}
    >
      <option value="">Sem veículo</option>
      {naoAchado && (
        <option value={atual} disabled>
          {removido ? 'Veículo excluído' : '…'}
        </option>
      )}
      {veiculos.map((v) => (
        <option key={v.id} value={v.id}>
          {rotuloDoVeiculo(v)}
        </option>
      ))}
    </Seletor>
  );
}

/**
 * A etiqueta da modalidade no cartão (16/10/2026): "Retirada" (o cliente busca no buffet) ou "Entrega" (vai até o
 * cliente). Cores fixas do tema, que não dependem do conjunto de cores e funcionam no claro e no escuro: a entrega na
 * tinta da tela e a retirada no âmbar de atenção, cada uma com o próprio ícone e o nome escrito (nunca só a cor).
 */
function EtiquetaDaModalidade({ retirada }: { retirada: boolean }) {
  const Icone = retirada ? Store : Truck;
  return (
    <span
      data-modalidade={retirada ? 'retirada' : 'entrega'}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold leading-4',
        retirada ? 'bg-warning text-background' : 'bg-foreground text-background',
      )}
    >
      <Icone className="h-3 w-3" aria-hidden />
      {retirada ? 'Retirada' : 'Entrega'}
    </span>
  );
}

/** O nome da etapa para as setas do cartão: na retirada, "Em transporte" é "Pronto para retirada". */
const rotuloDaSeta = (acao: 'Voltar' | 'Avançar', situacao: SituacaoDaEntrega, retirada: boolean) =>
  `${acao} para ${textoDaSituacaoDaEntrega(situacao, retirada).toLocaleLowerCase('pt-BR')}`;

const BOTAO_SETA =
  'grid h-7 w-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

function CartaoDaEntrega(props: {
  pedido: Pedido;
  indice: number;
  ocupado: boolean;
  veiculos: Veiculo[] | undefined;
  entregadores: EntregadorNaTela[] | undefined;
  aoMover(s: SituacaoDaEntrega): void;
  aoTrocarVeiculo(veiculoId: string | null): void;
  aoAtribuir(): void;
  aoArrastar(id: string | null): void;
}) {
  const { pedido: p, indice, ocupado, veiculos, entregadores, aoMover, aoTrocarVeiculo, aoAtribuir, aoArrastar } = props;
  const anterior = SITUACOES_DA_ENTREGA[indice - 1];
  const proxima = SITUACOES_DA_ENTREGA[indice + 1];
  // a retirada (o cliente busca no buffet) não tem entregador nem veículo
  const retirada = ehRetirada(p);
  return (
    <li
      draggable
      onDragStart={(e) => {
        if (ocupado) return e.preventDefault(); // um movimento está sendo salvo
        e.dataTransfer.setData('text/plain', p.id);
        e.dataTransfer.effectAllowed = 'move';
        aoArrastar(p.id);
      }}
      onDragEnd={() => aoArrastar(null)}
      // nunca mais largo que a coluna: a largura é a da coluna e o conteúdo encolhe por dentro
      className="cartao grid w-full min-w-0 cursor-grab grid-cols-[minmax(0,1fr)] gap-2 p-3 text-sm active:cursor-grabbing"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link to={`/adm/pedidos/${p.id}`} className="numeros shrink-0 font-semibold text-primary-forte underline-offset-4 hover:underline">
          {numeroDoPedido(p.numero)}
        </Link>
        <EtiquetaDaModalidade retirada={retirada} />
        {p.teste && <SeloDeTeste />}
        <span className="numeros ml-auto whitespace-nowrap text-[13px] font-semibold">{formatarReais(p.total)}</span>
      </div>
      <p className="truncate">{p.dados.nomeCompleto}</p>
      {p.entrega && <p className="numeros -mt-1 truncate text-[12px] text-muted-foreground">{emFrase(rotuloDaEntrega(p.entrega))}</p>}
      {/* preferência de horário (não é horário confirmado) e quem recebe; pedidos antigos não têm */}
      <RecebimentoDoPedido pedido={p} compacto className="-mt-1" />
      {/* quem leva: entregador particular ou serviço de entrega (um toque abre a janela); na retirada, ninguém leva */}
      {!retirada && <BotaoDaAtribuicao pedido={p} veiculos={veiculos} entregadores={entregadores} desativado={ocupado} aoAbrir={aoAtribuir} />}
      {/* o veículo só vale sem atribuição (pedidos de antes) ou com o Entregador Particular; nunca na retirada */}
      {!retirada && usaVeiculo(p.atribuicao) && <SeletorDoVeiculo pedido={p} veiculos={veiculos} desativado={ocupado} aoTrocar={aoTrocarVeiculo} />}
      {/* se o selo e as setas não couberem lado a lado, as setas descem e ficam à direita */}
      <div className="flex flex-wrap items-center gap-1">
        <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" compacto />
        {/* na coluna Em transporte, a retirada diz a etapa dela: Pronto para retirada */}
        {retirada && p.situacaoDaEntrega === 'Em transporte' && <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada compacto />}
        <span className="ml-auto flex shrink-0">
          {anterior && (
            <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={rotuloDaSeta('Voltar', anterior, retirada)} onClick={() => aoMover(anterior)}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
          {proxima && (
            <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={rotuloDaSeta('Avançar', proxima, retirada)} onClick={() => aoMover(proxima)}>
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/** Sombras nas bordas do quadro quando há mais colunas para o lado (só quando ele precisa rolar). */
function useSombrasDaRolagem() {
  const ref = useRef<HTMLDivElement>(null);
  const [sombras, setSombras] = useState({ esquerda: false, direita: false });
  const medir = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const esquerda = el.scrollLeft > 1;
    const direita = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setSombras((s) => (s.esquerda === esquerda && s.direita === direita ? s : { esquerda, direita }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [medir]);
  return { ref, sombras, medir };
}

const SETA_DA_COLUNA =
  'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border/80 bg-card text-muted-foreground transition-colors hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

/**
 * `/adm/entregas`: um quadro com uma coluna por situação da entrega; o pedido anda pelas setas ou arrastando.
 * Colunas fluidas que dividem o espaço; no celular, uma coluna por vez (pílulas com a contagem e setas); quando ainda
 * precisa rolar, a barra fina fica só dentro do quadro. O botão Veículos abre o cadastro dos veículos (os entregadores ficam em Configurações).
 */
export function Entregas() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const mover = useMudarEntrega();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<SituacaoDaEntrega | null>(null);
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();
  // Pedido com a janela "Quem Leva A Entrega?" aberta.
  const [atribuindo, setAtribuindo] = useState<Pedido | null>(null);
  // Pedido que vai para "Em transporte" esperando a escolha do veículo.
  const [indoParaTransporte, setIndoParaTransporte] = useState<Pedido | null>(null);
  // Recusa curta de um movimento (pagamento ainda não confirmado).
  const [aviso, setAviso] = useState('');
  // No celular: a coluna que aparece.
  const [visivel, setVisivel] = useState(0);
  const { ref: quadro, sombras, medir } = useSombrasDaRolagem();
  // As pílulas rolam só para o lado, dentro do próprio contêiner, e só quando a coluna visível muda (nunca a página).
  const pilulas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pilulas.current;
    const pilula = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !pilula) return;
    const centro = pilula.offsetLeft - el.offsetLeft - (el.clientWidth - pilula.offsetWidth) / 2;
    el.scrollTo?.({ left: Math.max(0, centro), behavior: 'smooth' });
  }, [visivel]);
  // O cadastro de veículos abre pelo botão (ou pelo endereço antigo /adm/veiculos, que chega com ?veiculos=1).
  const [busca, setBusca] = useSearchParams();
  const veiculosAberto = busca.get('veiculos') === '1';
  // o cadastro dos entregadores saiu daqui (14/10/2026): o endereço antigo (?entregadores=1) leva a Configurações
  const entregadoresAntigo = busca.get('entregadores') === '1';
  // proposta 13b (10/11/2026): os entregadores (Configurações › Acessos da equipe › Entrega) a um clique daqui, para quem abre Configurações
  const { perfil } = useSessaoAdm();
  const mudarVeiculos = (aberto: boolean) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (aberto) nova.set('veiculos', '1');
        else nova.delete('veiculos');
        return nova;
      },
      { replace: true },
    );

  function moverPara(id: string, situacao: SituacaoDaEntrega) {
    const p = lista.data?.find((x) => x.id === id);
    if (!p || p.situacaoDaEntrega === situacao) return;
    // O preparo só começa com o pagamento confirmado: antes disso o pedido fica em "A preparar".
    if (!podeMudarEntrega(p, situacao)) return setAviso(emFrase(MENSAGEM_AGUARDANDO_CONFIRMACAO));
    setAviso('');
    // Para "Em transporte" pergunta o veículo, a não ser que o pedido já tenha um que existe no cadastro.
    // Com a atribuição de hoje (entregador particular ou serviço de entrega) o veículo já vem dela: não pergunta.
    // Na retirada (Pronto para retirada) não há veículo: não pergunta.
    const temVeiculo = !!p.veiculoId && !!veiculos.data?.some((v) => v.id === p.veiculoId);
    if (situacao === 'Em transporte' && !ehRetirada(p) && !temVeiculo && perguntaVeiculo(p.atribuicao)) return setIndoParaTransporte(p);
    mover.mutate({ id, situacao });
  }

  const ativos = (lista.data ?? []).filter((p) => !p.excluidoEm && !p.cancelamento);
  const colunas = SITUACOES_DA_ENTREGA.map((situacao) => ({ situacao, pedidos: ativos.filter((p) => p.situacaoDaEntrega === situacao) }));

  if (entregadoresAntigo) return <Navigate to={CAMINHO_DOS_ENTREGADORES} replace />;

  return (
    <>
      <Cabecalho
        titulo="Entregas"
        acao={
          <div className="flex flex-wrap gap-2">
            {podeAcessar(perfil, 'configuracoes') && (
              <Button asChild variant="outline">
                <Link to={`${CAMINHO_DOS_ENTREGADORES}#entregadores`}>
                  <Users aria-hidden />
                  Entregadores
                </Link>
              </Button>
            )}
            <Button variant="outline" onClick={() => mudarVeiculos(true)}>
              <Car aria-hidden />
              Veículos
            </Button>
          </div>
        }
      />
      {aviso && <Alerta tipo="aviso">{aviso}</Alerta>}
      {mover.isError && <Alerta>Não foi possível salvar.</Alerta>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>Não foi possível carregar os pedidos.</Alerta>
      ) : (
        <>
          {/* celular: escolhe a coluna */}
          <div className="mb-3 flex items-center gap-2 md:hidden">
            <button type="button" className={SETA_DA_COLUNA} aria-label="Coluna anterior" disabled={visivel === 0} onClick={() => setVisivel((v) => Math.max(0, v - 1))}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <div ref={pilulas} role="group" aria-label="Colunas" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {colunas.map((c, indice) => {
                const escolhida = indice === visivel;
                return (
                  <button
                    key={c.situacao}
                    type="button"
                    aria-pressed={escolhida}
                    onClick={() => setVisivel(indice)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      escolhida ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {emFrase(c.situacao)}
                    <span className={cn('numeros rounded-full px-1.5 text-[11px]', escolhida ? 'bg-primary-foreground/20' : 'bg-muted')}>{c.pedidos.length}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={SETA_DA_COLUNA}
              aria-label="Próxima coluna"
              disabled={visivel === colunas.length - 1}
              onClick={() => setVisivel((v) => Math.min(colunas.length - 1, v + 1))}
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <div className="relative">
            {sombras.esquerda && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-foreground/10 to-transparent" />}
            {sombras.direita && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-foreground/10 to-transparent" />}
            {/* o quadro rola para o lado só aqui dentro (barra fina), nunca a página */}
            <div
              data-quadro
              ref={quadro}
              onScroll={medir}
              className="overflow-x-auto pb-3 [scrollbar-color:hsl(var(--borda-forte))_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar]:h-1.5"
            >
              <div className="grid gap-3 md:grid-cols-[repeat(5,minmax(220px,1fr))]">
                {colunas.map(({ situacao, pedidos: daColuna }, indice) => (
                  <section
                    key={situacao}
                    aria-labelledby={`coluna-${indice}`}
                    onDragOver={(e) => {
                      if (!arrastando) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setAlvo(situacao);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAlvo((a) => (a === situacao ? null : a));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || arrastando;
                      setAlvo(null);
                      setArrastando(null);
                      if (id && !mover.isPending) moverPara(id, situacao);
                    }}
                    className={cn(
                      'min-h-48 min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-muted/50 p-2.5 transition-colors md:flex',
                      indice === visivel ? 'flex' : 'hidden',
                      alvo === situacao && 'border-primary bg-accent/60',
                    )}
                  >
                    <header className="flex items-center justify-between gap-2 px-1">
                      <h2 id={`coluna-${indice}`} className="sobretitulo">
                        {emFrase(situacao)}
                      </h2>
                      <span className="numeros rounded-full bg-background px-2 text-[12px] font-semibold text-muted-foreground">{daColuna.length}</span>
                    </header>
                    <ul className="grid gap-2">
                      {daColuna.map((p) => (
                        <CartaoDaEntrega
                          key={p.id}
                          pedido={p}
                          indice={indice}
                          ocupado={mover.isPending}
                          veiculos={veiculos.data}
                          entregadores={entregadores.data}
                          aoAtribuir={() => setAtribuindo(p)}
                          aoMover={(s) => moverPara(p.id, s)}
                          aoTrocarVeiculo={(veiculoId) => mover.mutate({ id: p.id, veiculoId })}
                          aoArrastar={setArrastando}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
      <EscolherVeiculo
        aberta={!!indoParaTransporte}
        atual={indoParaTransporte?.veiculoId}
        aoCancelar={() => setIndoParaTransporte(null)}
        aoEscolher={(veiculoId) => {
          if (indoParaTransporte) mover.mutate({ id: indoParaTransporte.id, situacao: 'Em transporte', veiculoId });
          setIndoParaTransporte(null);
        }}
      />
      <AtribuirEntrega pedido={atribuindo} aoFechar={() => setAtribuindo(null)} />
      <JanelaDeVeiculos aberta={veiculosAberto} aoMudar={mudarVeiculos} />
    </>
  );
}
