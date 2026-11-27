import { useQuery } from '@tanstack/react-query';
import { Check, ShoppingBag, Store, Truck, UtensilsCrossed } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Voltar } from '@/componentes/voltar';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { useConfiguracao, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import type { TipoDeEntrega } from '@/dominio/agenda';
import type { Endereco } from '@/dominio/contas';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { enderecoCompletoParaOFrete, valorQueEntraNoTotal, type FreteDoPedido, type MotivoDoFreteACombinar } from '@/dominio/frete';
import { rotuloDaQuantidade } from '@/dominio/pedidos';
import { rotuloDoPeso } from '@/dominio/produtos';
import { enderecoDaMiniatura } from '@/lib/midia';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { perguntaDoFrete, useFreteLigado } from './consulta-do-frete';
import type { EstadoDoFinalizar } from './finalizar';
import { useCompraDeTeste } from './compra-de-teste';
import { JanelaDeEntrar } from './janela-de-entrar';
import { AVISO_DE_ESGOTADOS, CampoDoCupom, chaveDaLinha, MENSAGEM_ACABOU_DE_ESGOTAR, ResumoDosValores, useItensDaSacola, useSacola, type AvisoParaASacola } from './sacola';
import { useVitrineAberta } from './vitrine-aberta';

const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** Os fretes a combinar que ainda podem ser calculados no Finalizar (os outros ficam "A combinar", como no resumo de lá). */
const MOTIVOS_DO_PROXIMO_PASSO: readonly MotivoDoFreteACombinar[] = ['endereco-incompleto', 'desligado', 'falha'];

/**
 * `/sacola` (03/11/2026): a sacola inteira numa página, aberta a quem não entrou. Cada item com − n +, "Adicionar mais
 * itens", entregar ou retirar, os valores e "Continuar pedido". Quem já entrou segue para o Finalizar; quem não entrou
 * vê a janela de entrar por cima e, entrando, segue também. A escolha de entregar ou retirar vai junto para o Finalizar.
 * O frete só é calculado com a conta entrada e o endereço completo; senão (ou se o cálculo falhar), "Calculado no próximo
 * passo". Quando o buffet combina o frete (além do limite, sem rota...), "A combinar", o mesmo texto do Finalizar.
 */
export function PaginaDaSacola() {
  const { conta } = useSessaoCliente();
  // o pedido de teste (12/11/2026): a administradora da plataforma no Regra 3 segue sem conta de cliente
  const deTeste = !!useCompraDeTeste();
  const { frete: repositorioDoFrete } = useRepositorios();
  const { definir, adicionar, limpar, saiuEsgotado, esgotouAgora, dispensarAviso } = useSacola();
  const { itens, subtotal, total, carregando, esgotados, cupom } = useItensDaSacola();
  const produtos = useProdutos();
  const configuracao = useConfiguracao();
  // a vitrine fechada (06/11/2026): não aumenta nem continua o pedido (diminuir e tirar continuam)
  const { aberta } = useVitrineAberta();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [escolha, setEscolha] = useState<TipoDeEntrega>('entrega');
  const [janelaAberta, setJanelaAberta] = useState(false);
  // os avisos valem para esta visita à página
  useEffect(() => dispensarAviso, [dispensarAviso]);

  // Sem endereço de retirada em Configurações, só se entrega (e já vem marcado).
  const retiradaOferecida = !!configuracao.data?.enderecoRetirada.trim();
  const tipo: TipoDeEntrega = retiradaOferecida ? escolha : 'entrega';
  const emCasa = tipo === 'entrega';

  const calculaFrete = useFreteLigado();
  const enderecoDaConta = conta?.endereco;
  const perguntar = emCasa && calculaFrete && enderecoCompletoParaOFrete(enderecoDaConta);
  const consultaDoFrete = useQuery({ ...perguntaDoFrete(repositorioDoFrete, enderecoDaConta ?? ENDERECO_VAZIO), enabled: perguntar });
  const frete: FreteDoPedido | 'calculando' | 'no-proximo-passo' | undefined = !emCasa
    ? undefined
    : !perguntar
      ? 'no-proximo-passo'
      : !consultaDoFrete.data
        ? 'calculando'
        : consultaDoFrete.data.situacao === 'a-combinar' && MOTIVOS_DO_PROXIMO_PASSO.includes(consultaDoFrete.data.motivo)
          ? 'no-proximo-passo'
          : consultaDoFrete.data;
  const freteCalculado = typeof frete === 'object' ? frete : undefined;
  const totalComFrete = arredondar(total + valorQueEntraNoTotal(freteCalculado));

  function irParaOFinalizar() {
    const estado: EstadoDoFinalizar = { tipoDeEntrega: tipo };
    navegar('/finalizar', { state: estado });
  }

  const aviso = (state as AvisoParaASacola | null)?.aviso;
  const avisos = (
    <>
      {aviso && <Alerta tipo="aviso">{aviso}</Alerta>}
      {esgotouAgora && <Alerta tipo="aviso">{MENSAGEM_ACABOU_DE_ESGOTAR}</Alerta>}
      {(saiuEsgotado || esgotados.length > 0) && <Alerta tipo="aviso">{AVISO_DE_ESGOTADOS}</Alerta>}
    </>
  );

  if (carregando || configuracao.isLoading) return <Carregando />;

  if (itens.length === 0) {
    return (
      <div className="mx-auto max-w-3xl pt-5 sm:pt-8">
        {avisos}
        <div className="py-16 text-center">
          <ShoppingBag className="mx-auto h-8 w-8 text-fraca" aria-hidden />
          <h1 className="mt-3 font-titulo text-lg font-semibold">Sua sacola está vazia.</h1>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/">Ver a vitrine</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pt-5 sm:pt-8">
      <Voltar destino="/" />
      <div className="mb-3 mt-3 flex items-center justify-between gap-3">
        <h1 className="font-titulo text-2xl font-semibold">Sua sacola</h1>
        <Button variant="ghost" size="sm" onClick={limpar}>
          Limpar
        </Button>
      </div>
      {avisos}

      <ul className="divide-y divide-border">
        {itens.map((i) => {
          const capa = produtos.data?.find((p) => p.id === i.produtoId)?.fotos?.[0];
          return (
            <li key={chaveDaLinha(i)} className="flex items-center gap-3 py-3.5">
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/60 bg-muted" aria-hidden>
                {capa ? (
                  <img src={enderecoDaMiniatura(capa)} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                ) : (
                  <UtensilsCrossed className="h-5 w-5 text-fraca/60" strokeWidth={1.5} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-titulo text-[15px] font-semibold leading-snug">{emFrase(i.nome)}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{emFrase(rotuloDaQuantidade(i))}</p>
              </div>
              <CampoQuantidade
                compacto
                // por peso, o peso vai no nome dos botões ("Aumentar Costela 2 kg"): cada peso é uma linha
                rotulo={i.pesoEscolhido ? `${emFrase(i.nome)} ${rotuloDoPeso(i.pesoEscolhido)}` : emFrase(i.nome)}
                valor={i.quantidade}
                {...(!aberta && { max: i.quantidade })}
                aoMudar={(n) => (n > i.quantidade ? void adicionar(i.produtoId, n, i.pesoEscolhido) : definir(i.produtoId, n, i.pesoEscolhido))}
              />
              <p className="numeros w-24 shrink-0 text-right text-sm font-semibold">{formatarReais(i.valor)}</p>
            </li>
          );
        })}
      </ul>
      <Link to="/" className="mt-1 inline-block rounded-md px-1 py-2 text-sm font-medium text-primary-forte hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        + Adicionar mais itens
      </Link>

      <section className="mt-5 rounded-lg border bg-card p-4">
        <EscolhaDoRecebimento escolhido={tipo} retiradaOferecida={retiradaOferecida} aoEscolher={setEscolha} />
        {emCasa && enderecoCompletoParaOFrete(enderecoDaConta) && enderecoDaConta && (
          <p className="mt-3 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground">
            CEP {enderecoDaConta.cep} · {enderecoDaConta.logradouro}, {enderecoDaConta.numero}
          </p>
        )}
      </section>

      <div className="mt-5">
        <CampoDoCupom />
      </div>

      <div className="mt-5 rounded-md bg-muted/60 p-4">
        <ResumoDosValores itens={itens} subtotal={subtotal} total={totalComFrete} frete={frete} retirada={!emCasa} cupom={cupom} rotuloDoFrete="Frete" />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_hsl(var(--sombra)/0.25)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <p className="numeros font-titulo text-xl font-semibold">{formatarReais(totalComFrete)}</p>
          <Button size="lg" disabled={esgotados.length > 0 || !aberta} onClick={() => (conta || deTeste ? irParaOFinalizar() : setJanelaAberta(true))}>
            Continuar pedido
          </Button>
        </div>
      </div>

      <JanelaDeEntrar
        aberta={janelaAberta}
        aoFechar={() => setJanelaAberta(false)}
        aoEntrar={() => {
          setJanelaAberta(false);
          irParaOFinalizar();
        }}
      />
    </div>
  );
}

/** "Como deseja receber?": entregar ou retirar (a retirada só aparece quando o buffet tem endereço de retirada). */
function EscolhaDoRecebimento(props: { escolhido: TipoDeEntrega; retiradaOferecida: boolean; aoEscolher(t: TipoDeEntrega): void }) {
  const { escolhido, retiradaOferecida, aoEscolher } = props;
  const id = useId();
  const opcoes = [
    { valor: 'entrega' as const, nome: 'Entregar', detalhe: 'Frete pelo endereço', Icone: Truck },
    ...(retiradaOferecida ? [{ valor: 'retirada' as const, nome: 'Retirada', detalhe: 'Na loja, sem frete', Icone: Store }] : []),
  ];
  return (
    <div className="grid gap-2.5">
      <h2 id={`${id}-rotulo`} className="font-titulo text-base font-semibold">
        Como deseja receber?
      </h2>
      <div role="radiogroup" aria-labelledby={`${id}-rotulo`} className={cn('grid gap-2', opcoes.length > 1 && 'grid-cols-2')}>
        {opcoes.map(({ valor, nome, detalhe, Icone }) => {
          const ligada = valor === escolhido;
          return (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={ligada}
              onClick={() => aoEscolher(valor)}
              className={cn(
                'flex min-w-0 items-center gap-3 rounded-md border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              <Icone className="h-5 w-5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{nome}</span>
                <span className="block text-[12px] text-muted-foreground">{detalhe}</span>
              </span>
              {ligada && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
