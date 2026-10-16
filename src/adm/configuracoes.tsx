import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock, MapPin, Palette, PhoneCall, Truck, Users, Wallet } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ContatoDoResponsavelPeloBuffet } from '@/adm/contato-do-buffet';
import { SecaoFrete } from '@/adm/frete';
import { SecaoHorarioDeRetirada } from '@/adm/horario-de-retirada';
import { SecaoIdentidadeVisual } from '@/adm/identidade-visual';
import { SecaoNotificacoesPorEmail } from '@/adm/notificacoes';
import { CorpoDaSecao, IndiceDasSecoes, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { SecaoAcessosDaEquipe } from '@/adm/usuarios';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { CamposDoEndereco } from '@/cliente/campos-do-endereco';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ENDERECO_VAZIO, mascararTelefone, type Endereco } from '@/dominio/contas';
import { linkDoWhatsApp } from '@/dominio/pagamentos';

/** Cada campo sem os espaços das pontas. */
const aparar = (e: Endereco) => Object.fromEntries(Object.entries(e).map(([campo, texto]) => [campo, texto.trim()])) as unknown as Endereco;

type Configuracao = Awaited<ReturnType<ReturnType<typeof useRepositorios>['configuracao']['obter']>>;

/**
 * Grava uma parte da configuração; o resto é relido na hora de gravar e continua como está guardado (a outra parte
 * pode ter acabado de ser salva).
 */
function useSalvarConfiguracao(aoSalvar: () => void) {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async (parte: Partial<Configuracao>) => configuracao.salvar({ ...(await configuracao.obter()), ...parte }),
    onSuccess: () => {
      aoSalvar();
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });
}

/** Pagamento: o nome do buffet (o topo da tela do entregador), a chave PIX e o WhatsApp que o cliente vê. */
function SecaoPagamento() {
  const atual = useConfiguracao();
  const [nomeDoBuffet, setNomeDoBuffet] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useSalvarConfiguracao(() => setSalvo(true));

  // os campos vêm do que está guardado uma vez só: salvar a outra parte não apaga o que ainda está sendo digitado aqui
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setNomeDoBuffet(atual.data.nomeDoBuffet ?? '');
    setChavePix(atual.data.chavePix);
    setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // Vazio é permitido (não configurado); preenchido precisa ser um número com DDD.
    const whatsappRuim = whatsapp !== '' && linkDoWhatsApp(whatsapp, '') === null;
    setErro(whatsappRuim ? 'WhatsApp com DDD.' : undefined);
    if (whatsappRuim) return;
    salvar.mutate({ nomeDoBuffet: nomeDoBuffet.replace(/\s+/g, ' ').trim(), chavePix: chavePix.trim(), whatsapp });
  }

  return (
    <SecaoDeConfiguracao titulo="Pagamento" icone={Wallet} descricao="O Nome do Buffet, a Chave PIX e o WhatsApp que o Cliente Vê para Pagar e Falar com o Buffet.">
      {(id) => (
        <form onSubmit={enviar} noValidate aria-labelledby={id}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo
                rotulo="Nome do Buffet"
                maxLength={80}
                value={nomeDoBuffet}
                onChange={(e) => {
                  setNomeDoBuffet(e.target.value);
                  setSalvo(false);
                }}
              />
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
              rotulo="WhatsApp para Contato"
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
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não Foi Possível Salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar Pagamento" salvo={salvo} desabilitado={salvar.isPending} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}

/** Endereço de Retirada: os mesmos campos do endereço do cliente. Todos vazios: sem retirada no local. */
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
    setErroDoCep(cepRuim ? 'CEP com 8 Números.' : undefined);
    if (cepRuim) return;
    salvar.mutate({ retirada: aparar(retirada) });
  }

  return (
    <SecaoDeConfiguracao titulo="Endereço de Retirada" icone={MapPin} descricao="Onde o Cliente Retira o Pedido. Vazio: Sem Retirada no Local.">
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
              avisoDeCepNaoEncontrado="CEP Não Encontrado."
            />
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não Foi Possível Salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar Endereço" salvo={salvo} desabilitado={salvar.isPending} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}

/** As partes da página, na ordem combinada (o índice e as seções seguem a mesma ordem). */
const PARTES = [
  { titulo: 'Pagamento', icone: Wallet },
  { titulo: 'Endereço de Retirada', icone: MapPin },
  { titulo: 'Horário de Funcionamento para Retirada', icone: Clock },
  { titulo: 'Frete', icone: Truck },
  { titulo: 'Contato do Responsável pelo Buffet', icone: PhoneCall },
  { titulo: 'Acessos da Equipe', icone: Users },
  { titulo: 'Identidade Visual', icone: Palette },
];

/**
 * `/adm/configuracoes`: as partes da configuração, na ordem combinada, cada uma num cartão com o próprio Salvar:
 * Pagamento, Endereço de Retirada, Horário de Funcionamento para Retirada, Frete, Contato do Responsável pelo Buffet, Acessos da Equipe e Identidade Visual. No
 * computador, um índice curto à esquerda acompanha a rolagem; no celular, o índice vira pílulas logo abaixo do título.
 */
export function Configuracoes() {
  const atual = useConfiguracao();
  return (
    <>
      <Cabecalho titulo="Configurações" texto="Os Dados do Buffet que Aparecem para os Clientes e para a Equipe." />
      <div className="min-w-0 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <IndiceDasSecoes partes={PARTES} />
        <div className="grid min-w-0 max-w-3xl gap-5">
        {atual.isLoading ? (
          <Carregando />
        ) : (
          <>
            <SecaoPagamento />
            <SecaoEnderecoDeRetirada />
            {/* os dias e horários em que o cliente pode retirar (16/10/2026) */}
            <SecaoHorarioDeRetirada />
          </>
        )}
        {/* a conta do frete pela distância e de onde saem as entregas (guardada à parte) */}
        <SecaoFrete />
        {/* o contato que o entregador vê, guardado à parte */}
        <ContatoDoResponsavelPeloBuffet />
        {/* os responsáveis por cada departamento (Cozinha e Entrega) e os acessos deles */}
        <SecaoAcessosDaEquipe />
        <SecaoIdentidadeVisual />
        {/* pendente: só aparece quando a chave das notificações por e-mail for ligada */}
        {NOTIFICACOES_POR_EMAIL_LIGADAS && <SecaoNotificacoesPorEmail />}
        </div>
      </div>
    </>
  );
}
