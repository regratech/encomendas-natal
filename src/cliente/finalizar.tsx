import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { TrilhaDePassos } from '@/componentes/trilha-de-passos';
import { useAgenda, useConfiguracao, useOcupacaoDaAgenda } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { AGENDA_VAZIA, encomendasEncerradas, erroDaEntrega, type EntregaDoPedido } from '@/dominio/agenda';
import type { DadosPessoais, Endereco } from '@/dominio/contas';
import { formatarReais } from '@/dominio/dinheiro';
import { observacoesLimpas } from '@/dominio/pedidos';
import { relogio } from '@/lib/relogio';
import { cn } from '@/lib/utils';
import { PassoDados } from './passo-dados';
import { PassoEntrega, type EscolhaDaEntrega } from './passo-entrega';
import { PassoPagamento } from './passo-pagamento';
import { ResumoDosValores, useItensDaSacola, useSacola } from './sacola';

const PASSOS = [
  { numero: 1, nome: 'Seus dados' },
  { numero: 2, nome: 'Entrega' },
  { numero: 3, nome: 'Pagamento' },
] as const;

const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** `/finalizar` (dentro de ExigeCliente): dados, entrega e pagamento; ao confirmar, registra o pedido sem marcar nada como pago. */
export function Finalizar() {
  const { conta, atualizar } = useSessaoCliente();
  const { pedidos, agenda: repositorioDaAgenda } = useRepositorios();
  const { limpar, definir, saiuEsgotado: saiuAoLerASacola } = useSacola();
  const { itens, subtotal, total, carregando: carregandoSacola, esgotados } = useItensDaSacola();
  const configuracao = useConfiguracao();
  const agenda = useAgenda();
  const ocupacao = useOcupacaoDaAgenda();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const agora = relogio.agora();
  const carregando = carregandoSacola || agenda.isLoading || ocupacao.isLoading;

  const [passo, setPasso] = useState(1);
  const [dados, setDados] = useState<DadosPessoais>(
    () => conta?.dados ?? { nomeCompleto: [conta?.nome, conta?.sobrenome].filter(Boolean).join(' '), email: conta?.email ?? '', whatsapp: '' },
  );
  const [endereco, setEndereco] = useState<Endereco>(() => conta?.endereco ?? ENDERECO_VAZIO);
  const [escolha, setEscolha] = useState<EscolhaDaEntrega>({ tipo: 'entrega', data: '', horario: '' });
  const [resumoAberto, setResumoAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [observacoes, setObservacoes] = useState('');
  // Depois de registrar, a sacola esvazia: isso não pode mandar de volta para a loja.
  const concluido = useRef(false);
  // Itens que esgotaram depois de entrar na sacola saem dela aqui, com um aviso curto.
  const [saiuEsgotado, setSaiuEsgotado] = useState(false);
  useEffect(() => {
    if (esgotados.length === 0) return;
    for (const id of esgotados) definir(id, 0);
    setSaiuEsgotado(true);
  }, [esgotados, definir]);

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
  if (agenda.data && encomendasEncerradas(agenda.data, agora) && !concluido.current) {
    return (
      <>
        <Cabecalho titulo="Finalizar encomenda" />
        <Alerta tipo="aviso">Encomendas encerradas.</Alerta>
        <Button asChild variant="outline">
          <Link to="/">Voltar à loja</Link>
        </Button>
      </>
    );
  }

  async function confirmar() {
    if (!conta || enviando) return;
    setEnviando(true);
    setErro('');
    const dadosLimpos = { ...dados, nomeCompleto: dados.nomeCompleto.trim(), email: dados.email.trim() };
    const recebeEmCasa = escolha.tipo === 'entrega';
    const notas = observacoesLimpas(observacoes);
    const entrega: EntregaDoPedido = { tipo: escolha.tipo };
    if (escolha.data) entrega.data = escolha.data;
    if (escolha.horario) entrega.horario = escolha.horario;
    try {
      // Confere de novo na hora de registrar: enquanto o cliente pagava, o prazo pode ter passado, a data pode ter lotado,
      // o horário pode ter saído, a retirada pode ter sido desligada ou a ADM pode ter posto datas.
      const [agendaAtual, todos] = await Promise.all([repositorioDaAgenda.obter(), pedidos.listar()]);
      const problema = erroDaEntrega(agendaAtual, todos, entrega, relogio.agora());
      if (problema) {
        void consultas.invalidateQueries({ queryKey: ['agenda'] });
        void consultas.invalidateQueries({ queryKey: ['ocupacao-da-agenda'] });
        setErro(problema);
        setEnviando(false);
        return;
      }
      // Na retirada, o pedido guarda uma cópia do endereço de retirada de agora.
      if (entrega.tipo === 'retirada') entrega.enderecoRetirada = agendaAtual.enderecoRetirada.trim();
      // Na retirada, o endereço guardado na conta fica como está.
      await atualizar({ ...conta, dados: dadosLimpos, ...(recebeEmCasa && { endereco }) });
      const pedido = await pedidos.criar({
        contaId: conta.id,
        itens,
        subtotal,
        total,
        formaDePagamento: 'pix',
        situacaoDoPagamento: 'Aguardando pagamento',
        situacaoDaEntrega: 'A preparar',
        dados: dadosLimpos,
        ...(recebeEmCasa && { endereco }),
        entrega,
        ...(notas && { observacoes: notas }),
      });
      void consultas.invalidateQueries({ queryKey: ['ocupacao-da-agenda'] });
      concluido.current = true;
      navegar(`/pedido/${pedido.id}/recebido`, { replace: true });
      limpar();
    } catch (falha) {
      void consultas.invalidateQueries({ queryKey: ['produtos'] }); // se algo esgotou, a sacola o tira (com aviso)
      setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível registrar a encomenda.');
      setEnviando(false);
    }
  }

  const resumo = <ResumoDosValores itens={itens} subtotal={subtotal} total={total} />;

  return (
    <>
      <Cabecalho titulo="Finalizar encomenda" />
      {avisoDeEsgotados}
      <TrilhaDePassos rotulo="Passos da encomenda" passos={PASSOS} atual={passo} aoEscolher={(n) => n < passo && setPasso(n)} />
      <div className="mt-2 lg:grid lg:grid-cols-[1fr_340px] lg:items-start lg:gap-8">
        <div className="mb-4 lg:hidden">
          <button
            type="button"
            aria-expanded={resumoAberto}
            onClick={() => setResumoAberto((a) => !a)}
            className="cartao flex w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-semibold">Total</span>
            <span className="flex items-center gap-1.5">
              <span className="numeros font-titulo text-lg font-semibold text-primary-forte">{formatarReais(total)}</span>
              <ChevronDown className={cn('h-4 w-4 transition-transform', resumoAberto && 'rotate-180')} aria-hidden />
            </span>
          </button>
          {resumoAberto && <div className="cartao mt-2 p-4">{resumo}</div>}
        </div>
        <div className="min-w-0">
          {passo === 1 && <PassoDados valor={dados} aoMudar={setDados} aoContinuar={() => setPasso(2)} />}
          {passo === 2 && (
            <PassoEntrega
              escolha={escolha}
              aoMudarEscolha={setEscolha}
              endereco={endereco}
              aoMudarEndereco={setEndereco}
              agenda={agenda.data ?? AGENDA_VAZIA}
              ocupacao={ocupacao.data ?? []}
              agora={agora}
              aoContinuar={() => setPasso(3)}
            />
          )}
          {passo === 3 && (
            <PassoPagamento
              total={total}
              whatsapp={configuracao.data?.whatsapp ?? ''}
              enviando={enviando}
              erro={erro}
              observacoes={observacoes}
              aoMudarObservacoes={setObservacoes}
              aoConfirmar={confirmar}
            />
          )}
        </div>
        <aside aria-label="Resumo" className="cartao sticky top-20 hidden p-5 lg:block">
          {resumo}
        </aside>
      </div>
    </>
  );
}
