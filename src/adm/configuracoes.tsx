import { MapPin, Palette, Store, TicketPercent, Truck, Users, Wallet, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CartaoDaVitrine } from '@/adm/cartao-da-vitrine';
import { ContatoDoResponsavelPeloBuffet } from '@/adm/contato-do-buffet';
import { SecaoCuponsDeDesconto } from '@/adm/cupons';
import { SecaoFrete } from '@/adm/frete';
import { SecaoHorarioDeRetirada } from '@/adm/horario-de-retirada';
import { SecaoIdentidadeVisual } from '@/adm/identidade-visual';
import { AbasDasSecoes, CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { SecaoAcessosDaEquipe } from '@/adm/usuarios';
import { SecaoContatosDaLoja } from '@/adm/contatos-da-loja';
import { SecaoProdutosNaLoja } from '@/adm/produtos-na-loja';
import { SecaoVitrineAberta } from '@/adm/vitrine-aberta';
import { useSalvarConfiguracao } from '@/adm/usar-salvar-configuracao';
import { CamposDoEndereco } from '@/cliente/campos-do-endereco';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useConfiguracao } from '@/dados/consultas';
import { useAcesso } from '@/dados/contexto';
import { irParaOLinkNovo, textoDoLinkNovo } from '@/dados/link-novo';
import { ENDERECO_VAZIO, mascararTelefone, type Endereco } from '@/dominio/contas';
import { linkDoWhatsApp } from '@/dominio/pagamentos';

/** Cada campo sem os espaços das pontas. */
const aparar = (e: Endereco) => Object.fromEntries(Object.entries(e).map(([campo, texto]) => [campo, texto.trim()])) as unknown as Endereco;

/**
 * Pagamento: o nome do buffet (o topo da tela do entregador), a chave PIX e o WhatsApp que o cliente vê. O nome e o
 * link (pedido da dona de 06/11/2026): com o servidor, o nome novo vai também para o cadastro do buffet e, quando o
 * link da vitrine muda junto (a mesma regra da criação; o Regra 3 fica em /regra3), a tela pede confirmação mostrando o
 * link novo; salvo, a página abre de novo no link novo, ainda dentro.
 */
function SecaoPagamento() {
  const atual = useConfiguracao();
  const acesso = useAcesso();
  const [nomeDoBuffet, setNomeDoBuffet] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erro, setErro] = useState<string>();
  const [erroDoNome, setErroDoNome] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  /** O link novo esperando a confirmação (o endereço inteiro). */
  const [linkNovo, setLinkNovo] = useState<string>();
  const [mudandoONome, setMudandoONome] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));
  /** O nome como está guardado (só um nome diferente dele vai para o cadastro e pode mudar o link). */
  const nomeGuardado = useRef('');

  // os campos vêm do que está guardado uma vez só: salvar a outra parte não apaga o que ainda está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    nomeGuardado.current = atual.data.nomeDoBuffet ?? '';
    setNomeDoBuffet(atual.data.nomeDoBuffet ?? '');
    setChavePix(atual.data.chavePix);
    setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
  }, [atual.data]);

  const nomeLimpo = () => nomeDoBuffet.replace(/\s+/g, ' ').trim();
  const gravarOResto = (nome = nomeLimpo()) => salvar.mutateAsync({ nomeDoBuffet: nome, chavePix: chavePix.trim(), whatsapp });
  /**
   * O nome cujo link não serve não é salvo (decisão da dona de 06/11/2026: o erro da criação fica no campo do nome), mas
   * o resto do Pagamento é salvo do mesmo jeito, com o nome que já estava guardado.
   */
  function recusarONome(falha: unknown) {
    setLinkNovo(undefined);
    setErroDoNome(falha instanceof Error ? falha.message : String(falha));
    salvar.mutate({ nomeDoBuffet: nomeGuardado.current, chavePix: chavePix.trim(), whatsapp });
  }

  /** O nome no cadastro (e o link, quando muda) e depois o resto; com o link novo, a página abre de novo lá. */
  async function salvarComONome(mudaOLink: boolean) {
    if (!acesso.salvarNomeDoBuffet) return;
    setMudandoONome(true);
    let ir: string | undefined;
    try {
      ({ ir } = await acesso.salvarNomeDoBuffet(nomeLimpo()));
    } catch (falha) {
      recusarONome(falha);
      setMudandoONome(false);
      return;
    }
    try {
      await gravarOResto();
      nomeGuardado.current = nomeLimpo();
      setLinkNovo(undefined);
      if (ir) irParaOLinkNovo(ir, false);
      else if (mudaOLink) location.reload();
    } catch (falha) {
      setLinkNovo(undefined);
      setErroDoNome(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setMudandoONome(false);
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    setErroDoNome(undefined);
    // Vazio é permitido (não configurado); preenchido precisa ser um número com DDD.
    const whatsappRuim = whatsapp !== '' && linkDoWhatsApp(whatsapp, '') === null;
    setErro(whatsappRuim ? 'WhatsApp com DDD.' : undefined);
    if (whatsappRuim) return;
    const nome = nomeLimpo();
    if (!nome || nome === nomeGuardado.current.trim() || !acesso.linkDoNome || !acesso.salvarNomeDoBuffet) {
      salvar.mutate({ nomeDoBuffet: nome, chavePix: chavePix.trim(), whatsapp });
      return;
    }
    try {
      const link = await acesso.linkDoNome(nome);
      if (link.erro) return recusarONome(new Error(link.erro));
      if (link.muda && link.endereco) return setLinkNovo(link.endereco);
    } catch (falha) {
      return recusarONome(falha);
    }
    await salvarComONome(false);
  }

  return (
    <SecaoDeConfiguracao titulo="Pagamento" icone={Wallet}>
      {(id) => (
        <form onSubmit={(e) => void enviar(e)} noValidate aria-labelledby={id}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo
                rotulo="Nome do buffet"
                maxLength={80}
                value={nomeDoBuffet}
                onChange={(e) => {
                  setNomeDoBuffet(e.target.value);
                  setErroDoNome(undefined);
                  setSalvo(false);
                }}
                erro={erroDoNome}
              />
              <Dialog open={!!linkNovo} onOpenChange={(aberta) => !aberta && !mudandoONome && setLinkNovo(undefined)}>
                <DialogContent>
                  <DialogHeader className="pr-6">
                    <DialogTitle>Nome do buffet</DialogTitle>
                    <DialogDescription>{linkNovo && textoDoLinkNovo(linkNovo)}</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setLinkNovo(undefined)} disabled={mudandoONome}>
                      Cancelar
                    </Button>
                    <Button type="button" onClick={() => void salvarComONome(true)} disabled={mudandoONome}>
                      Salvar
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
            <Campo
              rotulo="Chave PIX"
              value={chavePix}
              onChange={(e) => {
                setChavePix(e.target.value);
                setSalvo(false);
              }}
            />
            <Campo
              rotulo="WhatsApp para contato"
              type="tel"
              inputMode="tel"
              className="numeros"
              value={whatsapp}
              onChange={(e) => {
                setWhatsapp(mascararTelefone(e.target.value));
                setSalvo(false);
              }}
              erro={erro}
            />
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar pagamento" salvo={salvo} desabilitado={salvar.isPending || mudandoONome} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}

/** Endereço de retirada: os mesmos campos do endereço do cliente. Todos vazios: sem retirada no local. */
function SecaoEnderecoDeRetirada() {
  const atual = useConfiguracao();
  const [retirada, setRetirada] = useState<Endereco>(ENDERECO_VAZIO);
  const [erroDoCep, setErroDoCep] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setRetirada(atual.data.retirada);
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // O CEP pode ficar vazio; preenchido, tem 8 números.
    const cepRuim = retirada.cep.trim() !== '' && retirada.cep.replace(/\D/g, '').length !== 8;
    setErroDoCep(cepRuim ? 'CEP com 8 números.' : undefined);
    if (cepRuim) return;
    salvar.mutate({ retirada: aparar(retirada) });
  }

  return (
    <SecaoDeConfiguracao titulo="Endereço de retirada" icone={MapPin}>
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <CamposDoEndereco
              valor={retirada}
              aoMudar={(novo) => {
                setRetirada(novo);
                setErroDoCep(undefined);
                setSalvo(false);
              }}
              erros={{ cep: erroDoCep }}
              manterDigitado
              avisoDeCepNaoEncontrado="CEP não encontrado."
            />
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar endereço" salvo={salvo} desabilitado={salvar.isPending} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}


/** As páginas das Configurações, na ordem combinada com a dona (16/10/2026); `id` é o nome no endereço (`?aba=`). */
const PAGINAS: { id: string; titulo: string; icone: LucideIcon; antigos?: string[] }[] = [
  { id: 'informacoes-do-buffet', titulo: 'Informações do buffet', icone: Store, antigos: ['pagamento', 'contato-do-responsavel-pelo-buffet'] },
  { id: 'retirada', titulo: 'Retirada', icone: MapPin, antigos: ['endereco-de-retirada', 'horario-de-funcionamento-para-retirada'] },
  { id: 'frete', titulo: 'Frete', icone: Truck },
  { id: 'cupons-de-desconto', titulo: 'Cupons de desconto', icone: TicketPercent },
  { id: 'acessos-da-equipe', titulo: 'Acessos da equipe', icone: Users },
  { id: 'identidade-visual', titulo: 'Identidade visual', icone: Palette },
];

/** A página de um `?aba=`: o nome novo ou o de uma aba antiga (os links antigos continuam abrindo a página certa). */
const paginaDaAba = (aba: string | null) => (PAGINAS.find((p) => p.id === aba || p.antigos?.includes(aba ?? '')) ?? PAGINAS[0]).id;

/**
 * `/adm/configuracoes`: as páginas das configurações numa lista na vertical, à esquerda (pedido da dona de 16/10/2026):
 * Informações do buffet (pagamento, contatos da loja e contato do responsável), Retirada (endereço e horário de
 * funcionamento), Frete, Cupons de desconto (04/11/2026), Acessos da equipe e Identidade visual (cores, logos e lista ou cartões na loja). A página escolhida mostra só o que é dela; cada parte continua com o próprio
 * cartão e o próprio Salvar. As páginas fora de vista continuam montadas, só escondidas (`hidden` e a classe `hidden`,
 * porque a classe de leiaute venceria o atributo): trocar de página não perde o que está sendo digitado.
 */
export function Configuracoes() {
  const atual = useConfiguracao();
  const [busca, setBusca] = useSearchParams();
  const ativa = paginaDaAba(busca.get('aba'));
  const escolher = (id: string) =>
    setBusca(
      (b) => {
        const nova = new URLSearchParams(b);
        if (id === PAGINAS[0].id) nova.delete('aba');
        else nova.set('aba', id);
        return nova;
      },
      { replace: true },
    );
  const painel = (id: string, conteudo: ReactNode) => (
    <div key={id} role="tabpanel" id={`painel-${id}`} aria-labelledby={`aba-${id}`} hidden={id !== ativa} className={id === ativa ? 'grid min-w-0 gap-5' : 'hidden'}>
      {conteudo}
    </div>
  );
  return (
    <>
      <Cabecalho titulo="Configurações" texto="Os dados do buffet que aparecem para os clientes e para a equipe." />
      <div className="grid min-w-0 gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <AbasDasSecoes partes={PAGINAS} ativa={ativa} aoEscolher={escolher} />
        <div className="min-w-0 max-w-3xl">
          {atual.isLoading ? (
            <Carregando />
          ) : (
            <>
              {/* o pagamento e o contato que o entregador vê (guardado à parte); as notificações por e-mail saíram daqui (pedido da dona de 03/11/2026) */}
              {painel(
                'informacoes-do-buffet',
                <>
                  <CartaoDaVitrine />
                  {/* a vitrine aberta ou fechada (06/11/2026): a chave e o horário automático */}
                  <SecaoVitrineAberta />
                  <SecaoPagamento />
                  <SecaoContatosDaLoja />
                  <ContatoDoResponsavelPeloBuffet />
                </>,
              )}
              {/* o endereço e os dias e horários em que o cliente pode retirar */}
              {painel(
                'retirada',
                <>
                  <SecaoEnderecoDeRetirada />
                  <SecaoHorarioDeRetirada />
                </>,
              )}
              {/* a conta do frete pela distância e de onde saem as entregas (guardada à parte) */}
              {painel('frete', <SecaoFrete />)}
              {/* os cupons de desconto que o cliente usa na sacola (04/11/2026) */}
              {painel('cupons-de-desconto', <SecaoCuponsDeDesconto />)}
              {/* os responsáveis por cada departamento (Cozinha e Entrega) e os acessos deles */}
              {painel('acessos-da-equipe', <SecaoAcessosDaEquipe />)}
              {/* as cores e os logos; e como a loja mostra os produtos (lista ou cartões, no computador e no celular) */}
              {painel(
                'identidade-visual',
                <>
                  <SecaoIdentidadeVisual />
                  <SecaoProdutosNaLoja />
                </>,
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
