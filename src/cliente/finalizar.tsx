import { ChevronDown } from 'lucide-react';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { TrilhaDePassos } from '@/componentes/trilha-de-passos';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import type { DadosPessoais, Endereco } from '@/dominio/contas';
import { formatarReais } from '@/dominio/dinheiro';
import { cn } from '@/lib/utils';
import { PassoDados } from './passo-dados';
import { PassoEndereco } from './passo-endereco';
import { PassoPagamento } from './passo-pagamento';
import { ResumoDosValores, useItensDaSacola, useSacola } from './sacola';

const PASSOS = [
  { numero: 1, nome: 'Seus dados' },
  { numero: 2, nome: 'Endereço' },
  { numero: 3, nome: 'Pagamento' },
] as const;

const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** `/finalizar` (dentro de ExigeCliente): dados, endereço e pagamento; ao confirmar, registra o pedido sem marcar nada como pago. */
export function Finalizar() {
  const { conta, atualizar } = useSessaoCliente();
  const { pedidos } = useRepositorios();
  const { limpar } = useSacola();
  const { itens, subtotal, total, carregando } = useItensDaSacola();
  const configuracao = useConfiguracao();
  const navegar = useNavigate();

  const [passo, setPasso] = useState(1);
  const [dados, setDados] = useState<DadosPessoais>(
    () => conta?.dados ?? { nomeCompleto: [conta?.nome, conta?.sobrenome].filter(Boolean).join(' '), email: conta?.email ?? '', whatsapp: '' },
  );
  const [endereco, setEndereco] = useState<Endereco>(() => conta?.endereco ?? ENDERECO_VAZIO);
  const [resumoAberto, setResumoAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  // Depois de registrar, a sacola esvazia: isso não pode mandar de volta para a loja.
  const concluido = useRef(false);

  if (!conta) return null;
  if (carregando) return <Carregando />;
  if (itens.length === 0 && !enviando && !concluido.current) return <Navigate to="/" replace />;

  async function confirmar() {
    if (!conta || enviando) return;
    setEnviando(true);
    setErro('');
    const dadosLimpos = { ...dados, nomeCompleto: dados.nomeCompleto.trim(), email: dados.email.trim() };
    try {
      await atualizar({ ...conta, dados: dadosLimpos, endereco });
      const pedido = await pedidos.criar({
        contaId: conta.id,
        itens,
        subtotal,
        total,
        formaDePagamento: 'pix',
        situacaoDoPagamento: 'Aguardando pagamento',
        situacaoDaEntrega: 'A preparar',
        dados: dadosLimpos,
        endereco,
      });
      concluido.current = true;
      navegar(`/pedido/${pedido.id}/recebido`, { replace: true });
      limpar();
    } catch (falha) {
      setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível registrar a encomenda.');
      setEnviando(false);
    }
  }

  const resumo = <ResumoDosValores itens={itens} subtotal={subtotal} total={total} />;

  return (
    <>
      <Cabecalho titulo="Finalizar encomenda" />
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
          {passo === 2 && <PassoEndereco valor={endereco} aoMudar={setEndereco} aoContinuar={() => setPasso(3)} />}
          {passo === 3 && <PassoPagamento total={total} whatsapp={configuracao.data?.whatsapp ?? ''} enviando={enviando} erro={erro} aoConfirmar={confirmar} />}
        </div>
        <aside aria-label="Resumo" className="cartao sticky top-20 hidden p-5 lg:block">
          {resumo}
        </aside>
      </div>
    </>
  );
}
