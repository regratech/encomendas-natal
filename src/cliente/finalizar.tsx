import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { SeloDeTeste } from '@/componentes/selo-de-teste';
import { TrilhaDePassos } from '@/componentes/trilha-de-passos';
import { useConfiguracao, useProdutosAoVivo } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso, ErroForaDeVenda, type Conta } from '@/dados/repositorios';
import type { EntregaDoPedido, TipoDeEntrega } from '@/dominio/agenda';
import { enderecoVazio, type DadosPessoais, type Endereco } from '@/dominio/contas';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { chaveDoEnderecoDoFrete, enderecoCompletoParaOFrete, MENSAGEM_DO_MOTIVO, textoDaDistancia, valorQueEntraNoTotal, type FreteDoPedido } from '@/dominio/frete';
import { rotuloDaQuantidade, type Comprovante, type ItemDoPedido } from '@/dominio/pedidos';
import { RECEBIMENTO_VAZIO, errosDoRecebimento, horarioDoFormulario, responsavelDoFormulario, type FormularioDoRecebimento } from '@/dominio/recebimento';
import { errosDoFormularioDaRetirada, horarioDaRetiradaDoFormulario, responsavelDaRetiradaDoFormulario, RETIRADA_VAZIA, type FormularioDaRetirada } from '@/dominio/retirada';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { erroDoComprovante, lerComprovante } from './enviar-comprovante';
import { MENSAGEM_FRETE_MUDOU } from '@/dominio/frete';
import { contaDeTeste, useCompraDeTeste } from './compra-de-teste';
import { perguntaDoFrete, useFreteLigado } from './consulta-do-frete';
import { PassoDados } from './passo-dados';
import { PassoEntrega, type EscolhaDaEntrega } from './passo-entrega';
import { PassoPagamento, type EscolhaDoPagamento } from './passo-pagamento';
import { useVitrineAberta } from './vitrine-aberta';
import { CampoDoCupom, chaveDaLinha, MENSAGEM_ACABARAM_DE_ESGOTAR, MENSAGEM_ACABOU_DE_ESGOTAR, ResumoDosValores, useEsgotadosNoCatalogo, useItensDaSacola, useSacola } from './sacola';

const PASSOS = [
  { numero: 1, nome: 'Seus dados' },
  { numero: 2, nome: 'Entrega' },
  { numero: 3, nome: 'Pagamento' },
] as const;

/** O que a sacola leva ao Finalizar na navegação: a escolha de entregar ou retirar. */
export interface EstadoDoFinalizar {
  tipoDeEntrega: TipoDeEntrega;
}

const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** Os dados da conta para o passo 1: os guardados e, no que estiver vazio, o nome e o e-mail da própria conta. */
function dadosDaConta(conta: Conta | null | undefined): DadosPessoais {
  const daConta = { nomeCompleto: [conta?.nome, conta?.sobrenome].filter(Boolean).join(' '), email: conta?.email ?? '', whatsapp: '' };
  return completarVazios(conta?.dados ?? daConta, daConta);
}
const dadosCompletos = (d: DadosPessoais) => !!(d.nomeCompleto.trim() && d.email.trim() && d.whatsapp.trim());
/** Os campos vazios de `d` com o que houver em `outros`. */
const completarVazios = (d: DadosPessoais, outros: Partial<DadosPessoais> | undefined): DadosPessoais => ({
  nomeCompleto: d.nomeCompleto?.trim() ? d.nomeCompleto : (outros?.nomeCompleto ?? ''),
  email: d.email?.trim() ? d.email : (outros?.email ?? ''),
  whatsapp: d.whatsapp?.trim() ? d.whatsapp : (outros?.whatsapp ?? ''),
});

/**
 * `/finalizar` (dentro de ExigeCliente): dados, entrega (com a preferência de horário, quem recebe e o ponto de
 * referência) e pagamento; ao confirmar, registra o pedido sem marcar nada como pago. No PIX, o pedido só é registrado com o comprovante anexado (fica "Comprovante enviado", para o ADM analisar).
 */
export function Finalizar() {
  const { conta: daSessao, atualizar } = useSessaoCliente();
  // o pedido de teste (12/11/2026): sem conta de cliente, a administradora da plataforma no Regra 3 fecha com o
  // "cliente de teste" (os dados dela, que ela pode mudar; o e-mail fica o dela) e nada é gravado em conta nenhuma
  const clienteDeTeste = useCompraDeTeste();
  const [doTeste] = useState(() => (clienteDeTeste ? contaDeTeste(clienteDeTeste) : null));
  const teste = !daSessao && !!doTeste;
  const conta = daSessao ?? (teste ? doTeste : null);
  const { pedidos, configuracao: repositorioDaConfiguracao, frete: repositorioDoFrete } = useRepositorios();
  const { limpar, definir, saiuEsgotado: saiuAoLerASacola } = useSacola();
  const esgotadosNoCatalogo = useEsgotadosNoCatalogo();
  useProdutosAoVivo();
  const { itens, subtotal, total, carregando: carregandoSacola, esgotados, cupom, conferindoCupom } = useItensDaSacola();
  const configuracao = useConfiguracao();
  // a vitrine fechada (06/11/2026): "Confirmar encomenda" espera ela abrir (o servidor também recusa)
  const { aberta } = useVitrineAberta();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const carregando = carregandoSacola || configuracao.isLoading;

  const [passo, setPasso] = useState(1);
  const [dados, setDados] = useState<DadosPessoais>(() => dadosDaConta(conta));
  const [endereco, setEndereco] = useState<Endereco>(() => conta?.endereco ?? ENDERECO_VAZIO);
  // O que o cliente digitou no endereço neste Finalizar: a busca do CEP não escreve por cima (vale também ao voltar ao passo).
  const digitadosNoEndereco = useRef(new Set<keyof Endereco>());
  // O que faltar na conta vem da última encomenda (11/11/2026, pedido da dona: o cliente não digita de novo o que já
  // informou). Só os campos vazios, uma vez; o que ele digitou fica.
  const faltaNaConta = !!conta && (!dadosCompletos(dadosDaConta(conta)) || !conta.endereco || enderecoVazio(conta.endereco));
  const pedidosDaConta = useQuery({
    queryKey: ['pedidos-da-conta', conta?.id],
    queryFn: async () => (await pedidos.daConta(conta!.id)).filter((p) => !p.excluidoEm),
    enabled: faltaNaConta && !teste,
  });
  const completouPelaEncomenda = useRef(false);
  useEffect(() => {
    const lista = pedidosDaConta.data;
    if (!lista?.length || completouPelaEncomenda.current) return;
    completouPelaEncomenda.current = true;
    setDados((d) => completarVazios(d, lista[0].dados));
    const entregue = lista.find((p) => p.endereco && !enderecoVazio(p.endereco))?.endereco;
    if (entregue) setEndereco((e) => (enderecoVazio(e) && digitadosNoEndereco.current.size === 0 ? { ...ENDERECO_VAZIO, ...entregue } : e));
  }, [pedidosDaConta.data]);
  // a sacola manda a escolha de entregar ou retirar (sem ela, entrega)
  const { state: vindoDaSacola } = useLocation();
  const [escolha, setEscolha] = useState<EscolhaDaEntrega>({ tipo: (vindoDaSacola as EstadoDoFinalizar | null)?.tipoDeEntrega === 'retirada' ? 'retirada' : 'entrega' });
  const [recebimento, setRecebimento] = useState<FormularioDoRecebimento>(RECEBIMENTO_VAZIO);
  const [retirada, setRetirada] = useState<FormularioDaRetirada>(RETIRADA_VAZIA);
  const [pagamento, setPagamento] = useState<EscolhaDoPagamento>('pix');
  const [comprovante, setComprovante] = useState<Comprovante>();
  const [observacoes, setObservacoes] = useState('');
  const [erroDoArquivo, setErroDoArquivo] = useState('');
  const [lendoArquivo, setLendoArquivo] = useState(false);
  const [resumoAberto, setResumoAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  // Retirada desligada em Configurações com "retirada" escolhida: volta para "Receber em casa" (senão o passo Entrega não teria saída).
  const retiradaLigada = configuracao.data ? configuracao.data.enderecoRetirada.trim() !== '' : undefined;
  useEffect(() => {
    if (retiradaLigada === false) setEscolha((e) => (e.tipo === 'retirada' ? { tipo: 'entrega' } : e));
  }, [retiradaLigada]);
  // O frete do endereço (entrega em casa), perguntado ao servidor um pouco depois de o endereço parar de mudar. Sem
  // resposta (o mapa fora do ar), fica "A Combinar" e a encomenda segue.
  const [enderecoDoFrete, setEnderecoDoFrete] = useState(endereco);
  useEffect(() => {
    const espera = setTimeout(() => setEnderecoDoFrete(endereco), 600);
    return () => clearTimeout(espera);
  }, [endereco]);
  const emCasa = escolha.tipo === 'entrega';
  // "Calcular Frete por Distância" (desligado de fábrica, 16/10/2026): desligado, nada vai ao mapa e o frete é a combinar
  const calculaFrete = useFreteLigado();
  const perguntarFrete = emCasa && calculaFrete && enderecoCompletoParaOFrete(enderecoDoFrete);
  const consultaDoFrete = useQuery({ ...perguntaDoFrete(repositorioDoFrete, enderecoDoFrete), enabled: perguntarFrete });
  const mudandoEndereco = emCasa && calculaFrete && chaveDoEnderecoDoFrete(endereco) !== chaveDoEnderecoDoFrete(enderecoDoFrete);
  const frete: FreteDoPedido | 'calculando' | undefined = !emCasa
    ? undefined
    : !calculaFrete
      ? FRETE_DESLIGADO
      : !perguntarFrete && !mudandoEndereco
        ? undefined
        : mudandoEndereco || !consultaDoFrete.data
          ? 'calculando'
          : consultaDoFrete.data;
  const freteCalculado = frete === 'calculando' ? undefined : frete;
  const totalComFrete = arredondar(total + valorQueEntraNoTotal(freteCalculado));
  // Depois de registrar, a sacola esvazia: isso não pode mandar de volta para a loja.
  const concluido = useRef(false);
  // Itens que esgotaram depois de entrar na sacola saem dela aqui, com um aviso curto.
  const [saiuEsgotado, setSaiuEsgotado] = useState(false);
  useEffect(() => {
    if (esgotados.length === 0) return;
    for (const id of esgotados) definir(id, 0);
    setSaiuEsgotado(true);
  }, [esgotados, definir]);
  // Cada passo novo começa do alto da página (no celular o formulário anterior deixava a rolagem no meio).
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [passo]);

  if (!conta) return null;
  if (carregando) return <Carregando />;
  const avisoDeEsgotados = (saiuEsgotado || saiuAoLerASacola || esgotados.length > 0) && <Alerta tipo="aviso">Alguns itens esgotaram e saíram da sacola.</Alerta>;
  if (itens.length === 0 && !enviando && !concluido.current) {
    if (!avisoDeEsgotados) return <Navigate to="/" replace />;
    return (
      <>
        <Cabecalho titulo="Finalizar encomenda" />
        {avisoDeEsgotados}
        <Button asChild variant="outline">
          <Link to="/">Voltar à loja</Link>
        </Button>
      </>
    );
  }

  async function escolherComprovante(arquivo: File) {
    setErroDoArquivo('');
    const invalido = erroDoComprovante(arquivo);
    if (invalido) return setErroDoArquivo(invalido);
    setLendoArquivo(true);
    try {
      setComprovante(await lerComprovante(arquivo));
    } catch {
      setErroDoArquivo('Não foi possível ler o arquivo.');
    } finally {
      setLendoArquivo(false);
    }
  }

  async function confirmar() {
    if (!conta || enviando || conferindoCupom || !aberta) return;
    const pix = pagamento === 'pix';
    if (pix && !comprovante) return;
    // O passo Entrega já conferiu; sem a preferência de horário (ou com ela errada) a encomenda não é registrada.
    const horarioDeRetirada = configuracao.data?.horarioDeRetirada;
    if (escolha.tipo === 'entrega' && Object.keys(errosDoRecebimento(recebimento)).length > 0) {
      setErro('Volte ao passo Entrega e confira o horário para receber o pedido.'); // padrão-dos-textos: manter (nome do passo)
      return;
    }
    // Na retirada, quem retira e o horário (o horário pode ter passado enquanto o cliente pagava).
    if (escolha.tipo === 'retirada' && Object.keys(errosDoFormularioDaRetirada(retirada, horarioDeRetirada, new Date())).length > 0) {
      setErro('Volte ao passo Entrega e confira o horário da retirada.'); // padrão-dos-textos: manter (nome do passo)
      return;
    }
    setEnviando(true);
    setErro('');
    const dadosLimpos = { ...dados, nomeCompleto: dados.nomeCompleto.trim(), email: dados.email.trim() };
    const recebeEmCasa = escolha.tipo === 'entrega';
    // O ponto de referência é opcional: vazio, o endereço não guarda o campo.
    const { referencia: _referencia, ...semReferencia } = endereco;
    const referencia = endereco.referencia?.trim();
    const enderecoLimpo: Endereco = referencia ? { ...semReferencia, referencia } : semReferencia;
    // em casa: a preferência de horário e quem recebe; na retirada: quem retira e o dia e o horário escolhidos
    const horarioParaReceber = recebeEmCasa ? horarioDoFormulario(recebimento) : undefined;
    const responsavelPeloRecebimento = recebeEmCasa ? responsavelDoFormulario(recebimento) : undefined;
    const responsavelPelaRetirada = recebeEmCasa ? undefined : responsavelDaRetiradaDoFormulario(retirada, dadosLimpos);
    const horarioDaRetirada = recebeEmCasa ? undefined : horarioDaRetiradaDoFormulario(retirada, horarioDeRetirada);
    const entrega: EntregaDoPedido = { tipo: escolha.tipo };
    try {
      // o frete do endereço que vai no pedido (do cache das consultas; se ainda não veio, espera por ele)
      const freteDoPedido = recebeEmCasa && calculaFrete && enderecoCompletoParaOFrete(enderecoLimpo) ? await consultas.fetchQuery(perguntaDoFrete(repositorioDoFrete, enderecoLimpo)) : undefined;
      if (freteDoPedido?.situacao === 'calculado' && (freteCalculado?.situacao !== 'calculado' || freteCalculado.valor !== freteDoPedido.valor)) {
        // o cliente ainda não viu este frete no total: mostra antes de registrar
        setEnderecoDoFrete(endereco);
        setErro('O frete foi calculado. Confira o novo total e confirme novamente.');
        setEnviando(false);
        return;
      }
      if (entrega.tipo === 'retirada') {
        // Confere na hora de registrar: enquanto o cliente pagava, a retirada pode ter sido desligada em Configurações.
        const enderecoRetirada = (await repositorioDaConfiguracao.obter()).enderecoRetirada.trim();
        if (!enderecoRetirada) {
          void consultas.invalidateQueries({ queryKey: ['configuracao'] });
          setErro('A retirada no local não está mais disponível. Volte ao passo Entrega.'); // padrão-dos-textos: manter (nome do passo)
          setEnviando(false);
          return;
        }
        // O pedido guarda uma cópia do endereço de retirada de agora.
        entrega.enderecoRetirada = enderecoRetirada;
      }
      // Na retirada, o endereço guardado na conta fica como está.
      if (!teste) await atualizar({ ...conta, dados: dadosLimpos, ...(recebeEmCasa && { endereco: enderecoLimpo }) });
      // Confere no catálogo guardado logo antes de registrar: a tela pode estar velha e um item ter esgotado agora.
      const esgotadosAgora = await esgotadosNoCatalogo(itens.map((i) => i.produtoId));
      if (esgotadosAgora.length) {
        for (const id of esgotadosAgora) definir(id, 0);
        if (esgotadosAgora.length === itens.length) setSaiuEsgotado(true);
        void consultas.invalidateQueries({ queryKey: ['produtos'] });
        setErro(emFrase(esgotadosAgora.length > 1 ? MENSAGEM_ACABARAM_DE_ESGOTAR : MENSAGEM_ACABOU_DE_ESGOTAR));
        setEnviando(false);
        return;
      }
      // "Outras formas" registra a encomenda com a forma "A combinar (WhatsApp)", aguardando pagamento: o combinado é feito
      // na conversa, e só o ADM confirma o pagamento.
      const pedido = await (teste ? pedidos.criarDeTeste : pedidos.criar)({
        contaId: conta.id,
        itens,
        subtotal,
        total: arredondar(total + valorQueEntraNoTotal(freteDoPedido)),
        // o servidor calcula o frete de novo; se der outro valor, a encomenda volta para conferir
        ...(freteDoPedido && { frete: freteDoPedido }),
        formaDePagamento: pix ? 'pix' : 'a-combinar',
        situacaoDoPagamento: pix ? 'Comprovante enviado' : 'Aguardando pagamento',
        ...(pix && comprovante && { comprovante: { ...comprovante, enviadoEm: new Date().toISOString() } }),
        situacaoDaEntrega: 'A preparar',
        dados: dadosLimpos,
        ...(recebeEmCasa && { endereco: enderecoLimpo }),
        entrega,
        // preferência de horário (não é horário confirmado) e, se outra pessoa recebe, quem é
        ...(horarioParaReceber && { horarioParaReceber }),
        ...(responsavelPeloRecebimento && { responsavelPeloRecebimento }),
        ...(responsavelPelaRetirada && { responsavelPelaRetirada }),
        ...(horarioDaRetirada && { horarioDaRetirada }),
        // o cupom aplicado (04/11/2026): o servidor confere de novo, calcula o desconto e conta o uso
        ...(cupom && { cupom }),
        // a observação (10/11/2026): vazia não vai; o servidor limpa e confere o tamanho
        ...(observacoes.trim() && { observacoes }),
      });
      concluido.current = true;
      navegar(`/pedido/${pedido.id}/recebido`, { replace: true });
      limpar();
    } catch (falha) {
      void consultas.invalidateQueries({ queryKey: ['produtos'] }); // se algo esgotou, a sacola o tira (com aviso)
      // o horário de retirada mudou em Configurações: relê o horário de funcionamento
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
      // o cupom pode ter vencido ou chegado ao limite enquanto o cliente pagava: o Resumo confere de novo
      void consultas.invalidateQueries({ queryKey: ['cupom'] });
      if (falha instanceof ErroDeAcesso && falha.message === MENSAGEM_FRETE_MUDOU) {
        void consultas.invalidateQueries({ queryKey: ['frete'] });
        void consultas.invalidateQueries({ queryKey: ['frete-ligado'] });
      }
      setErro(falha instanceof ErroForaDeVenda || falha instanceof ErroDeAcesso ? emFrase(falha.message) : 'Não foi possível registrar a encomenda.');
      setEnviando(false);
    }
  }

  const resumo = (
    <>
      <ItensDoResumo itens={itens} />
      {/* o cupom de desconto (04/11/2026): aplicado na sacola ou aqui, antes de pagar */}
      <div className="mt-4 border-t pt-4">
        <CampoDoCupom />
      </div>
      <div className="mt-4 border-t pt-4">
        <ResumoDosValores itens={itens} subtotal={subtotal} total={totalComFrete} frete={frete} retirada={!emCasa} cupom={cupom} />
      </div>
    </>
  );

  // No passo Pagamento o Resumo entra no quadro do pagamento (pedido da dona de 04/11/2026); nos outros fica do lado.
  const resumoNoPagamento = passo === 3;

  return (
    <div className="mx-auto max-w-5xl">
      <Cabecalho titulo="Finalizar encomenda" />
      {teste && (
        <Alerta tipo="aviso">
          <span className="inline-flex flex-wrap items-center gap-2">
            <SeloDeTeste />
            Pedido de teste
          </span>
        </Alerta>
      )}
      {avisoDeEsgotados}
      <TrilhaDePassos rotulo="Passos da encomenda" passos={PASSOS} atual={passo} aoEscolher={(n) => n < passo && setPasso(n)} />
      {/* no Pagamento (sem o Resumo do lado) o quadro fica no meio da página, com a largura da coluna (06/11/2026) */}
      <div className={cn('mt-2', !resumoNoPagamento && 'lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8')}>
        {!resumoNoPagamento && (
        <div className="mb-4 lg:hidden">
          <button
            type="button"
            aria-expanded={resumoAberto}
            onClick={() => setResumoAberto((a) => !a)}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="text-sm">
              <span className="font-semibold">Resumo</span>
              <span className="text-muted-foreground"> · {itens.length === 1 ? '1 item' : `${itens.length} itens`}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeros font-titulo text-lg font-semibold">{formatarReais(totalComFrete)}</span>
              <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', resumoAberto && 'rotate-180')} aria-hidden />
            </span>
          </button>
          {resumoAberto && <div className="mt-2 rounded-md border border-border bg-card p-4">{resumo}</div>}
        </div>
        )}
        <div className={cn('min-w-0', resumoNoPagamento && 'lg:mx-auto lg:max-w-[652px]')}>
          {passo === 1 && <PassoDados valor={dados} aoMudar={setDados} aoContinuar={() => setPasso(2)} emailFixo={teste} />}
          {passo === 2 && (
            <PassoEntrega
              escolha={escolha}
              escolhaDaSacola={!!(vindoDaSacola as EstadoDoFinalizar | null)?.tipoDeEntrega}
              aoMudarEscolha={setEscolha}
              endereco={endereco}
              aoMudarEndereco={setEndereco}
              digitados={digitadosNoEndereco}
              recebimento={recebimento}
              aoMudarRecebimento={setRecebimento}
              retirada={retirada}
              aoMudarRetirada={setRetirada}
              comprador={dados}
              horarioDeRetirada={configuracao.data?.horarioDeRetirada}
              enderecoRetirada={configuracao.data?.enderecoRetirada ?? ''}
              aoContinuar={() => setPasso(3)}
              aoVoltar={() => setPasso(1)}
              avisoDoFrete={emCasa && <AvisoDoFrete frete={frete} />}
            />
          )}
          {passo === 3 && (
            <PassoPagamento
              resumo={resumo}
              total={totalComFrete}
              whatsapp={configuracao.data?.whatsapp ?? ''}
              chavePix={configuracao.data?.chavePix ?? ''}
              comprovante={comprovante}
              erroDoComprovante={erroDoArquivo}
              lendoComprovante={lendoArquivo}
              aoEscolherComprovante={escolherComprovante}
              escolha={pagamento}
              aoEscolher={setPagamento}
              enviando={enviando}
              conferindoCupom={conferindoCupom}
              vitrineFechada={!aberta}
              erro={erro}
              observacoes={observacoes}
              aoMudarObservacoes={setObservacoes}
              aoVoltar={() => setPasso(2)}
              aoConfirmar={confirmar}
            />
          )}
        </div>
        {!resumoNoPagamento && (
          <aside aria-label="Resumo" className="sticky top-20 hidden rounded-lg border border-border bg-card p-5 lg:block">
            <h2 className="sobretitulo mb-3">Resumo</h2>
            {resumo}
          </aside>
        )}
      </div>
    </div>
  );
}

/** O frete com o cálculo pela distância desligado: a combinar, sem consulta ao mapa. */
const FRETE_DESLIGADO: FreteDoPedido = { situacao: 'a-combinar', motivo: 'desligado', calculadoEm: '' };

/** O frete no passo Entrega: o valor e a distância, "calculando" ou por que ficou a combinar. */
function AvisoDoFrete({ frete }: { frete: FreteDoPedido | 'calculando' | undefined }) {
  if (frete !== undefined && frete !== 'calculando' && frete.situacao === 'a-combinar' && frete.motivo === 'desligado')
    return (
      <div role="status" aria-label="Frete" className="rounded-md border border-border/80 bg-muted/50 px-4 py-3 text-sm">
        <p className="font-semibold">Frete a combinar</p>
        <p className="mt-0.5 text-muted-foreground">{MENSAGEM_DO_MOTIVO.desligado}</p>
      </div>
    );
  const texto =
    frete === undefined
      ? MENSAGEM_DO_MOTIVO['endereco-incompleto']
      : frete === 'calculando'
        ? 'Calculando o frete…'
        : frete.situacao === 'calculado'
          ? null
          : MENSAGEM_DO_MOTIVO[frete.motivo];
  return (
    <div role="status" aria-label="Frete" className="rounded-md border border-border/80 bg-muted/50 px-4 py-3 text-sm">
      {texto ?? (
        <p className="flex items-baseline justify-between gap-3">
          <span>
            Frete
            {/* o frete próprio (valor fixo, 04/11/2026) não tem distância */}
            {(frete as Extract<FreteDoPedido, { situacao: 'calculado' }>).distanciaKm !== undefined && (
              <span className="numeros text-muted-foreground"> ({textoDaDistancia((frete as Extract<FreteDoPedido, { situacao: 'calculado' }>).distanciaKm!)})</span>
            )}
          </span>
          <b className="numeros font-semibold">{formatarReais((frete as Extract<FreteDoPedido, { situacao: 'calculado' }>).valor)}</b>
        </p>
      )}
    </div>
  );
}

/** Os itens da sacola no resumo do Finalizar: nome, quantidade e valor. */
function ItensDoResumo({ itens }: { itens: ItemDoPedido[] }) {
  return (
    <ul className="grid gap-2.5 text-sm">
      {itens.map((i) => (
        <li key={chaveDaLinha(i)} className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-medium leading-snug">{emFrase(i.nome)}</span>
            <span className="numeros text-[13px] text-muted-foreground">{emFrase(rotuloDaQuantidade(i))}</span>
          </span>
          <span className="numeros shrink-0">{formatarReais(i.valor)}</span>
        </li>
      ))}
    </ul>
  );
}
