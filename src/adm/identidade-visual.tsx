import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Palette, Pencil, Plus, Store, Trash2, Upload, X } from 'lucide-react';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { CHAVE_DA_CONSULTA_DA_IDENTIDADE, useIdentidadeVisual } from '@/componentes/identidade-visual';
import { useEhORegra3 } from '@/autenticacao/sessao';
import { DICA_SEM_LOGO_DOS_OUTROS, LogoNoFundo, QuadroEnviarFoto, QuadroImportarLogo } from '@/componentes/logo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import {
  CONJUNTO_PADRAO,
  CONJUNTOS_DE_CORES,
  conjuntoDeCores,
  conjuntoDoProprio,
  CORES_FIXAS,
  corHexValida,
  cssDoConjunto,
  derivarCores,
  enderecoDoLogo,
  erroDoLogo,
  errosDoConjuntoProprio,
  hslParaHex,
  idDoConjuntoDoSistema,
  logoParaOFundo,
  MAXIMO_DA_FRASE_DA_VITRINE,
  MAXIMO_DO_NOME_DO_CONJUNTO,
  problemasDeContraste,
  TIPOS_DO_LOGO,
  type ConjuntoDeCores,
  type ConjuntoProprio,
  type IdentidadeVisual,
} from '@/dominio/identidade-visual';
import { bannerNaTela, ehVideo, erroDaMidiaDoBanner, MAXIMO_DE_MIDIAS_DO_BANNER, TIPOS_DA_MIDIA_DO_BANNER, type ModoDoBanner, type NovoBanner, type PassagemDoBanner } from '@/dominio/banner-da-vitrine';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { prepararLogo } from '@/lib/preparar-logo';
import type { Tema } from '@/lib/tema';
import { cn } from '@/lib/utils';

/** Só entram na tela os conjuntos que passam na conferência de contraste (hoje, todos: há um teste que garante). */
const CONJUNTOS_LEGIVEIS = CONJUNTOS_DE_CORES.filter((c) => problemasDeContraste(c).length === 0);

const SELETOR_DA_PREVIA = '[data-previa-da-identidade]';
/** O id do conjunto que ainda está sendo criado ou editado (só existe na prévia). */
const ID_DO_RASCUNHO = 'rascunho';

/**
 * A prévia: um pedaço de tela (topo com o logo, botões, selo, link e cartão) pintado com o conjunto ESCOLHIDO. As cores
 * valem só dentro desta caixa: o resto do app continua com o conjunto salvo até a dona apertar "Salvar".
 */
function Previa({ conjunto, logo, logoEscuro, semLogo }: { conjunto: ConjuntoDeCores; logo?: string; logoEscuro?: string; semLogo?: ReactNode }) {
  return (
    <div data-previa-da-identidade={conjunto.id} role="group" aria-label="Prévia" className="overflow-hidden rounded-lg border border-border bg-background">
      <style>{cssDoConjunto(conjunto, SELETOR_DA_PREVIA)}</style>
      <div className="flex h-14 items-center gap-2 border-b border-border/80 bg-card px-4">
        <LogoNoFundo claro={logo} escuro={logoEscuro} altura={22} semLogo={semLogo} />
        <span className="ml-auto text-[13px] font-medium text-muted-foreground">Meus pedidos</span>
      </div>
      <div className="grid gap-3 p-4">
        <div className="cartao grid gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-titulo font-semibold">Exemplo de cartão</p>
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-semibold text-accent-foreground">Selo de exemplo</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Assim ficam os textos, com um{' '}
            <a href="#previa" onClick={(e) => e.preventDefault()} className="font-semibold text-primary-forte underline-offset-4 hover:underline">
              Link de exemplo
            </a>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button">Botão principal</Button>
          <Button type="button" variant="outline">
            Botão secundário
          </Button>
          <Button type="button" disabled>
            Desativado
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Um dos dois logos do buffet (16/10/2026): o logo para fundo claro (Modo Claro) ou o logo para fundo escuro (Modo
 * Escuro), cada um com a sua prévia sobre a cor do fundo em que aparece, e os botões de enviar, trocar e remover. As
 * regras do arquivo são as mesmas nos dois (JPG, PNG ou WEBP, até 500 KB). A prévia do fundo escuro mostra o que vai
 * aparecer de verdade: sem o logo para fundo escuro, o de fundo claro sobre a etiqueta clara (ou o logo do sistema).
 */
function CampoDoLogo(props: {
  fundo: Tema;
  titulo: string;
  dica: string;
  /** Os logos que valem na prévia (dataURL ou endereço): o deste campo e o do outro. */
  claro?: string;
  escuro?: string;
  /** Fora do Regra 3, sem logo próprio: o que a prévia mostra no lugar do logo do sistema. */
  semLogo?: ReactNode;
  aoEscolher(arquivo: string): void;
  aoRemover(): void;
}) {
  const { fundo, titulo, dica, claro, escuro, semLogo, aoEscolher, aoRemover } = props;
  const [erro, setErro] = useState('');
  const idDoArquivo = useId();
  const proprio = fundo === 'escuro' ? escuro : claro;
  const comImagem = !!logoParaOFundo(fundo, claro, escuro);

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    // o tipo pelo arquivo escolhido; o tamanho pelo logo já aparado (10/11/2026: sem as margens vazias, até 1200 px)
    const recusaDoTipo = erroDoLogo(arquivo.type, 0);
    if (recusaDoTipo) return setErro(recusaDoTipo);
    try {
      const pronto = await prepararLogo(arquivo);
      const recusa = erroDoLogo(pronto.tipo, pronto.tamanho);
      if (recusa) return setErro(recusa);
      aoEscolher(pronto.conteudo);
      setErro('');
    } catch {
      setErro('Não foi possível ler o arquivo.');
    }
  }

  return (
    <div role="group" aria-label={titulo} data-campo-do-logo={fundo} className="grid min-w-0 content-start gap-2">
      <p className="text-sm font-semibold">{titulo}</p>
      <div className="flex flex-wrap items-center gap-3">
        {/* a cor do fundo em que este logo aparece, nos dois temas da tela */}
        <span data-previa-do-logo={fundo} className="flex h-14 min-w-24 items-center justify-center rounded-md border border-border/80 px-3" style={{ background: hslParaHex(CORES_FIXAS[fundo].folha) }}>
          <LogoNoFundo fundo={fundo} claro={claro} escuro={escuro} altura={comImagem ? 28 : 20} semLogo={semLogo} />
        </span>
        <input id={idDoArquivo} type="file" accept={TIPOS_DO_LOGO.join(',')} className="peer sr-only" onChange={escolherArquivo} />
        <label
          htmlFor={idDoArquivo}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2')}
        >
          <Upload className="h-4 w-4" aria-hidden />
          {proprio ? 'Trocar logo' : 'Enviar logo'}
        </label>
        {proprio && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              aoRemover();
              setErro('');
            }}
          >
            Remover logo
          </Button>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">{dica}</p>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Uma mídia do banner na tela de edição: a guardada (`id`) ou o arquivo recém-escolhido (`conteudo`). */
interface MidiaEmEdicao {
  chave: string;
  id?: string;
  conteudo?: string;
  src: string;
  video: boolean;
}
interface BannerEmEdicao {
  modo: ModoDoBanner;
  passagem: PassagemDoBanner;
  midias: MidiaEmEdicao[];
}

/** O banner guardado (ou, nos buffets de antes, a foto de capa como banner estático) pronto para editar. */
function bannerParaEditar(guardado: IdentidadeVisual): BannerEmEdicao {
  const naTela = bannerNaTela(guardado);
  return { modo: naTela.modo, passagem: naTela.passagem, midias: naTela.midias.map((m) => ({ chave: m.id, id: m.id, src: m.src, video: m.video })) };
}

/** O que vai para o servidor: as guardadas pelo id, as novas com o arquivo. */
const bannerParaGravar = (b: BannerEmEdicao): NovoBanner => ({
  modo: b.modo,
  passagem: b.passagem,
  midias: b.midias.map((m) => (m.conteudo ? { conteudo: m.conteudo } : { id: m.id! })),
});

/** Duas ou mais opções lado a lado (Estático/Carrossel, Automática/Manual), como os botões de rádio da tela. */
function OpcoesLadoALado<T extends string>(props: { rotulo: string; valor: T; opcoes: readonly { valor: T; nome: string }[]; aoEscolher(v: T): void }) {
  const nome = useId();
  return (
    <div role="radiogroup" aria-label={props.rotulo} className="inline-flex w-fit rounded-md border border-input bg-muted p-0.5">
      {props.opcoes.map((o) => (
        <label key={o.valor} className="cursor-pointer">
          <input type="radio" name={nome} value={o.valor} checked={props.valor === o.valor} onChange={() => props.aoEscolher(o.valor)} className="peer sr-only" />
          <span className="block rounded-[5px] px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground peer-checked:bg-card peer-checked:text-foreground peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
            {o.nome}
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * O banner da vitrine (10/11/2026), no lugar da foto de capa: "Estático" (uma foto ou um vídeo) ou "Carrossel" (até 3,
 * cada uma foto ou vídeo), com a passagem "Automática" ou "Manual". Cada mídia aparece numa miniatura com o botão de
 * tirar; "Adicionar mídia" escolhe outro arquivo enquanto couber. Foto até 1 MB, vídeo até 15 MB (as regras de
 * `erroDaMidiaDoBanner`). Nada vai para a vitrine antes do Salvar.
 */
function CampoDoBanner({ banner, aoMudar }: { banner: BannerEmEdicao; aoMudar(b: BannerEmEdicao): void }) {
  const [erro, setErro] = useState('');
  const idDoArquivo = useId();
  const limite = banner.modo === 'estatico' ? 1 : MAXIMO_DE_MIDIAS_DO_BANNER;
  const cabe = banner.midias.length < limite;

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    const recusa = erroDaMidiaDoBanner(arquivo.type, arquivo.size);
    if (recusa) return setErro(recusa);
    try {
      const conteudo = await lerComoDataUrl(arquivo);
      aoMudar({ ...banner, midias: [...banner.midias, { chave: globalThis.crypto.randomUUID(), conteudo, src: conteudo, video: ehVideo(arquivo.type) }].slice(0, limite) });
      setErro('');
    } catch {
      setErro('Não foi possível ler o arquivo.');
    }
  }

  return (
    <div role="group" aria-label="Banner" className="grid min-w-0 content-start gap-3">
      <p className="text-sm font-semibold">Banner</p>
      <div className="flex flex-wrap items-center gap-2">
        <OpcoesLadoALado
          rotulo="Tipo do banner"
          valor={banner.modo}
          opcoes={[
            { valor: 'estatico', nome: 'Estático' },
            { valor: 'carrossel', nome: 'Carrossel' },
          ]}
          // no estático fica só a primeira mídia
          aoEscolher={(modo) => aoMudar({ ...banner, modo, midias: modo === 'estatico' ? banner.midias.slice(0, 1) : banner.midias })}
        />
        {banner.modo === 'carrossel' && (
          <OpcoesLadoALado
            rotulo="Passagem"
            valor={banner.passagem}
            opcoes={[
              { valor: 'automatica', nome: 'Automática' },
              { valor: 'manual', nome: 'Manual' },
            ]}
            aoEscolher={(passagem) => aoMudar({ ...banner, passagem })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {banner.midias.map((m) => (
          <div key={m.chave} data-miniatura-do-banner className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md border border-border/80 bg-muted">
            {m.video ? <video src={m.src} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : <img src={m.src} alt="" className="h-full w-full object-cover" />}
            <button
              type="button"
              aria-label="Remover mídia"
              title="Remover mídia"
              onClick={() => {
                aoMudar({ ...banner, midias: banner.midias.filter((x) => x.chave !== m.chave) });
                setErro('');
              }}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-card/90 text-foreground shadow-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        ))}
        {banner.midias.length === 0 && <QuadroEnviarFoto htmlFor={idDoArquivo} className="h-14 w-24" />}
        <input id={idDoArquivo} type="file" accept={TIPOS_DA_MIDIA_DO_BANNER.join(',')} disabled={!cabe} className="peer sr-only" onChange={escolherArquivo} />
        {cabe && (
          <label
            htmlFor={idDoArquivo}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2')}
          >
            <Upload className="h-4 w-4" aria-hidden />
            Adicionar mídia
          </label>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">
        {banner.modo === 'carrossel'
          ? 'Até 3 mídias. Foto ou vídeo. Foto em JPG, PNG ou WEBP, até 1 MB. Vídeo em MP4 ou WEBM, até 15 MB, sem som.'
          : 'Foto ou vídeo. Foto em JPG, PNG ou WEBP, até 1 MB. Vídeo em MP4 ou WEBM, até 15 MB, sem som.'}
      </p>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/** As três cores de destaque de um conjunto, lado a lado (as do tema claro ou as do escuro, conforme o sistema). */
function Amostra({ conjunto: c }: { conjunto: ConjuntoDeCores }) {
  return (
    <span aria-hidden className="flex h-6 overflow-hidden rounded-sm border border-border/80">
      <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaque) }} />
      <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaqueForte) }} />
      <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaqueSuave) }} />
      <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaque) }} />
      <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaqueForte) }} />
      <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaqueSuave) }} />
    </span>
  );
}

/** "a87a2a", "#A87A2A " → "#a87a2a" (o que não for um HEX completo volta como foi digitado). */
function limparHex(texto: string): string {
  const limpo = texto.trim().toLowerCase();
  const comCerquilha = limpo.startsWith('#') ? limpo : `#${limpo}`;
  return corHexValida(comCerquilha) ? comCerquilha : texto;
}

/**
 * "Novo Conjunto De Cores" ou a edição de um conjunto próprio, como no Gerador de Cardápios: um nome e a cor principal,
 * pelo seletor de cores ou pelo código HEX. As outras cores saem da principal (`derivarCores`); quando a cor escolhida é
 * clara demais para ler, o tom é ajustado e a tela diz isso. Enquanto o formulário está aberto, a prévia mostra o rascunho.
 */
function FormularioDoConjunto(props: {
  inicial?: ConjuntoProprio;
  corInicial: string;
  existentes: readonly ConjuntoProprio[];
  aoSalvar(dados: { id?: string; nome: string; cor: string }): Promise<void>;
  aoCancelar(): void;
  aoMudarRascunho(conjunto: ConjuntoDeCores | null): void;
}) {
  const { inicial, corInicial, existentes, aoSalvar, aoCancelar, aoMudarRascunho } = props;
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [hex, setHex] = useState((inicial?.cor ?? corInicial).toUpperCase());
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  /** Um salvamento por vez, também com dois Enter seguidos. */
  const ocupado = useRef(false);
  const idNome = useId();
  const idCor = useId();
  const idHex = useId();

  const cor = limparHex(hex);
  const valida = corHexValida(cor);
  const derivadas = valida ? derivarCores(cor) : null;

  useEffect(() => {
    aoMudarRascunho(valida ? { id: ID_DO_RASCUNHO, nome: nome.trim(), ...derivarCores(cor) } : null);
    // o rascunho só depende da cor e do nome digitados
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cor, valida, nome]);
  // ao fechar o formulário, a prévia volta para o conjunto marcado
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => aoMudarRascunho(null), []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (ocupado.current) return;
    const dados = { ...(inicial && { id: inicial.id }), nome: nome.trim(), cor };
    const achados = errosDoConjuntoProprio(dados, existentes);
    setErros(achados);
    if (achados.length) return;
    ocupado.current = true;
    setSalvando(true);
    try {
      await aoSalvar(dados);
    } catch (falha) {
      setErros([falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível salvar o conjunto.']);
      ocupado.current = false;
      setSalvando(false);
    }
  }

  const titulo = inicial ? 'Editar conjunto de cores' : 'Novo conjunto de cores';
  return (
    <form onSubmit={enviar} noValidate aria-label={titulo} className="grid min-w-0 gap-3 rounded-lg border border-dashed border-primary px-4 py-3">
      <p className="text-sm font-semibold">{titulo}</p>
      <div className="grid gap-1.5">
        <Label htmlFor={idNome}>Nome do conjunto</Label>
        <Input id={idNome} value={nome} maxLength={MAXIMO_DO_NOME_DO_CONJUNTO} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={idCor}>Cor principal</Label>
          <input
            id={idCor}
            type="color"
            value={valida ? cor : '#000000'}
            onChange={(e) => setHex(e.target.value.toUpperCase())}
            className="h-11 w-16 cursor-pointer rounded-md border border-input bg-card p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
        </div>
        <div className="grid min-w-0 flex-1 gap-1.5">
          <Label htmlFor={idHex}>Código HEX</Label>
          <Input id={idHex} value={hex} maxLength={9} spellCheck={false} autoCapitalize="characters" className="numeros min-w-28" aria-invalid={!valida || undefined} onChange={(e) => setHex(e.target.value)} />
        </div>
      </div>
      <p className="text-[13px] text-muted-foreground">Você escolhe a cor principal. As outras cores do conjunto saem dela e ficam sempre legíveis, no modo claro e no escuro.</p>
      {derivadas?.ajustada && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-accent px-3 py-2 text-[13px] text-accent-foreground">
          <span>
            O tom foi ajustado para garantir a leitura: de <span className="numeros font-semibold">{cor.toUpperCase()}</span> para <span className="numeros font-semibold">{derivadas.corUsada.toUpperCase()}</span>.
          </span>
          <span aria-hidden className="flex overflow-hidden rounded-sm border border-border/80">
            <span className="h-4 w-5" style={{ background: cor }} />
            <span className="h-4 w-5" style={{ background: derivadas.corUsada }} />
          </span>
        </p>
      )}
      {erros.length > 0 && <Alerta className="mb-0">{erros.join(' ')}</Alerta>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={salvando}>
          Salvar conjunto
        </Button>
        <Button type="button" variant="outline" disabled={salvando} onClick={aoCancelar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/**
 * Os conjuntos de cores para escolher (os prontos e os próprios), com criar, editar e excluir os próprios. A lista dos
 * próprios é uma só, guardada no sistema: serve à vitrine e ao sistema. Escolher marca só nesta tela (`aoMarcar`); quem
 * grava é o Salvar de cada parte. Um conjunto salvo fica marcado aqui.
 */
function EscolhaDoConjunto(props: {
  marcado: string;
  guardado: IdentidadeVisual;
  aoMarcar(id: string): void;
  aoMudarRascunho(conjunto: ConjuntoDeCores | null): void;
}) {
  const { marcado: idMarcado, guardado, aoMarcar, aoMudarRascunho } = props;
  const { identidade } = useRepositorios();
  const consultas = useQueryClient();
  /** O formulário de conjunto próprio aberto: 'novo', o id do que está sendo editado ou nenhum. */
  const [editando, setEditando] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const nomeDoGrupo = useId();
  const proprios = guardado.proprios ?? [];

  const remover = useMutation({
    mutationFn: (id: string) => identidade.removerConjunto(id),
    onSuccess: (nova) => {
      consultas.setQueryData(CHAVE_DA_CONSULTA_DA_IDENTIDADE, nova);
      setExcluindo(null);
    },
  });

  async function salvarConjunto(dados: { id?: string; nome: string; cor: string }) {
    const resposta = await identidade.salvarConjunto(dados);
    consultas.setQueryData(CHAVE_DA_CONSULTA_DA_IDENTIDADE, resposta.identidade);
    // o conjunto salvo fica marcado: aparece na prévia e vai para as telas com o Salvar desta parte
    aoMarcar(resposta.conjunto.id);
    setEditando(null);
  }

  const dosProprios = proprios.map(conjuntoDoProprio);
  const marcado = [...CONJUNTOS_LEGIVEIS, ...dosProprios].find((c) => c.id === idMarcado) ?? conjuntoDeCores(CONJUNTO_PADRAO);
  const aExcluir = proprios.find((p) => p.id === excluindo);
  const aEditar = proprios.find((p) => p.id === editando);
  const emUso = (id: string) => id === guardado.conjunto || id === idDoConjuntoDoSistema(guardado);

  return (
    <div className="grid gap-3">
      <fieldset className="grid gap-2">
        <legend className="sobretitulo mb-2">Conjunto de cores</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[...CONJUNTOS_LEGIVEIS.map((c) => ({ c, proprio: false })), ...dosProprios.map((c) => ({ c, proprio: true }))].map(({ c, proprio }) => (
            <div key={c.id} className="flex min-w-0 flex-col gap-1">
              <label className="relative flex-1 cursor-pointer">
                <input type="radio" name={nomeDoGrupo} value={c.id} checked={c.id === idMarcado} onChange={() => aoMarcar(c.id)} className="peer sr-only" />
                <span className="flex h-full flex-col gap-2 break-words rounded-md border border-input bg-card p-2.5 text-sm transition-[border-color,box-shadow] hover:border-foreground/40 peer-checked:border-foreground peer-checked:font-semibold peer-checked:shadow-[inset_0_0_0_1px_hsl(var(--tinta))] peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                  <Amostra conjunto={c} />
                  {c.nome}
                </span>
              </label>
              {proprio && (
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Editar o conjunto ${c.nome}`}
                    title="Editar"
                    onClick={() => {
                      setExcluindo(null);
                      setEditando(c.id);
                    }}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Excluir o conjunto ${c.nome}`}
                    title="Excluir"
                    onClick={() => {
                      remover.reset();
                      setEditando(null);
                      setExcluindo(c.id);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </fieldset>

      {aExcluir && (
        <div role="group" aria-label={`Excluir o conjunto ${aExcluir.nome}?`} className="grid gap-2 rounded-md bg-muted px-3 py-2.5 text-sm">
          <p>
            {/* padrão-dos-textos: manter (Ocre é o nome do conjunto de cores) */}
            Excluir o conjunto {aExcluir.nome}?{emUso(aExcluir.id) ? ' As telas usam este conjunto e voltam para o Ocre.' : ''}
          </p>
          {remover.isError && <Alerta className="mb-0">Não foi possível excluir.</Alerta>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={remover.isPending} onClick={() => remover.mutate(aExcluir.id)}>
              Excluir
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={remover.isPending} onClick={() => setExcluindo(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {editando !== null && (editando === 'novo' || aEditar) ? (
        <FormularioDoConjunto
          key={editando}
          inicial={aEditar}
          corInicial={hslParaHex(marcado.claro.destaque)}
          existentes={proprios}
          aoSalvar={salvarConjunto}
          aoCancelar={() => setEditando(null)}
          aoMudarRascunho={aoMudarRascunho}
        />
      ) : (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setExcluindo(null);
              setEditando('novo');
            }}
          >
            <Plus aria-hidden />
            Novo conjunto de cores
          </Button>
        </div>
      )}
    </div>
  );
}

/** O conjunto com este id entre os que a tela mostra (os prontos legíveis e os próprios); sem ele, o padrão. */
function conjuntoMarcado(id: string, proprios: readonly ConjuntoProprio[]): ConjuntoDeCores {
  return [...CONJUNTOS_LEGIVEIS, ...proprios.map(conjuntoDoProprio)].find((c) => c.id === id) ?? conjuntoDeCores(CONJUNTO_PADRAO);
}

/** O conjunto marcado numa parte: começa no guardado e volta para ele quando o marcado é excluído (aqui ou em outro aparelho). */
function useConjuntoMarcado(guardado: IdentidadeVisual | undefined, doGuardado: (g: IdentidadeVisual) => string) {
  const [conjunto, setConjunto] = useState<string>();
  const proprios = guardado?.proprios ?? [];
  const existe = (id: string | undefined) => CONJUNTOS_LEGIVEIS.some((c) => c.id === id) || proprios.some((p) => p.id === id);
  const sumiu = conjunto !== undefined && !!guardado && !existe(conjunto);
  const valorGuardado = guardado ? doGuardado(guardado) : undefined;
  useEffect(() => {
    if (valorGuardado !== undefined && (conjunto === undefined || sumiu)) setConjunto(valorGuardado);
  }, [valorGuardado, conjunto, sumiu]);
  return [conjunto, setConjunto] as const;
}

/**
 * Configurações › Identidade visual da vitrine (10/11/2026): o que os clientes veem. Os logos do buffet, a capa e a frase
 * da vitrine e o conjunto de cores das páginas dos clientes. Escolher muda só a prévia; "Salvar" grava e aplica nas
 * páginas dos clientes, neste e nos outros aparelhos. O ADM, a cozinha e o entregador ficam com a identidade do sistema.
 */
export function SecaoIdentidadeVisual() {
  const { identidade } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useIdentidadeVisual();
  // fora do Regra 3, sem logo próprio, as prévias mostram o "Importar logo" no lugar do logo do sistema (05/11/2026)
  const ehRegra3 = useEhORegra3();
  const semLogo = ehRegra3 ? undefined : <QuadroImportarLogo />;
  const guardado = atual.data;
  const [conjunto, setConjunto] = useConjuntoMarcado(guardado, (g) => g.conjunto);
  /** `undefined`: fica o logo guardado; `null`: tirar o logo; texto: o arquivo novo (dataURL). Um para cada fundo. */
  const [logoNovo, setLogoNovo] = useState<string | null>();
  const [logoEscuroNovo, setLogoEscuroNovo] = useState<string | null>();
  /** O banner da vitrine e a frase (`undefined`: fica o guardado). */
  const [bannerNovo, setBannerNovo] = useState<BannerEmEdicao>();
  const [frase, setFrase] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const [rascunho, setRascunho] = useState<ConjuntoDeCores | null>(null);
  const idDaFrase = useId();

  const salvar = useMutation({
    mutationFn: () => identidade.salvar({ conjunto: conjunto!, logo: logoNovo, logoEscuro: logoEscuroNovo, banner: bannerNovo && bannerParaGravar(bannerNovo), fraseDaVitrine: frase }),
    onSuccess: (salva) => {
      consultas.setQueryData(CHAVE_DA_CONSULTA_DA_IDENTIDADE, salva);
      setLogoNovo(undefined);
      setLogoEscuroNovo(undefined);
      setBannerNovo(undefined);
      setFrase(undefined);
      setSalvo(true);
    },
  });

  const secao = (conteudo: ReactNode) => (
    <SecaoDeConfiguracao titulo="Identidade visual da vitrine" icone={Store}>
      {() => conteudo}
    </SecaoDeConfiguracao>
  );
  if (atual.isLoading)
    return secao(
      <CorpoDaSecao>
        <Carregando />
      </CorpoDaSecao>,
    );
  if (!guardado || conjunto === undefined)
    return secao(
      <CorpoDaSecao>
        <Alerta className="mb-0">Não foi possível carregar a identidade visual.</Alerta>
      </CorpoDaSecao>,
    );

  const naPrevia = rascunho ?? conjuntoMarcado(conjunto, guardado.proprios ?? []);
  const logoDaPrevia = logoNovo === null ? undefined : (logoNovo ?? (guardado.logo ? enderecoDoLogo(guardado.logo) : undefined));
  const logoEscuroDaPrevia = logoEscuroNovo === null ? undefined : (logoEscuroNovo ?? (guardado.logoEscuro ? enderecoDoLogo(guardado.logoEscuro, 'escuro') : undefined));
  const bannerAtual = bannerNovo ?? bannerParaEditar(guardado);
  const fraseAtual = frase ?? guardado.fraseDaVitrine ?? '';
  const mudou =
    conjunto !== guardado.conjunto || logoNovo !== undefined || logoEscuroNovo !== undefined || bannerNovo !== undefined || fraseAtual.trim() !== (guardado.fraseDaVitrine ?? '');
  const PADRAO_DO_ARQUIVO = 'JPG, PNG ou WEBP, até 500 KB.';

  return secao(
    <>
      <CorpoDaSecao className="gap-5">
        <div className="grid gap-3">
          <p className="sobretitulo">Logo do buffet</p>
          <div className="grid gap-5 sm:grid-cols-2">
            <CampoDoLogo
              fundo="claro"
              titulo="Logo para fundo claro"
              dica={
                logoDaPrevia
                  ? `Aparece no modo claro. ${PADRAO_DO_ARQUIVO}`
                  : `Aparece no modo claro. ${ehRegra3 ? 'Sem logo próprio, aparece o logo do sistema.' : DICA_SEM_LOGO_DOS_OUTROS} ${PADRAO_DO_ARQUIVO}`
              }
              claro={logoDaPrevia}
              escuro={logoEscuroDaPrevia}
              semLogo={semLogo}
              aoEscolher={(arquivo) => {
                setLogoNovo(arquivo);
                setSalvo(false);
              }}
              aoRemover={() => {
                // sem logo guardado, tirar o arquivo recém-escolhido é só desistir dele
                setLogoNovo(guardado.logo ? null : undefined);
                setSalvo(false);
              }}
            />
            <CampoDoLogo
              fundo="escuro"
              titulo="Logo para fundo escuro"
              dica={
                logoEscuroDaPrevia
                  ? `Aparece no modo escuro. ${PADRAO_DO_ARQUIVO}`
                  : `Opcional. Aparece no modo escuro. ${logoDaPrevia ? 'Sem ele, o modo escuro usa o logo para fundo claro sobre uma etiqueta clara.' : ehRegra3 ? 'Sem ele, aparece o logo do sistema.' : DICA_SEM_LOGO_DOS_OUTROS} ${PADRAO_DO_ARQUIVO}`
              }
              claro={logoDaPrevia}
              escuro={logoEscuroDaPrevia}
              semLogo={semLogo}
              aoEscolher={(arquivo) => {
                setLogoEscuroNovo(arquivo);
                setSalvo(false);
              }}
              aoRemover={() => {
                setLogoEscuroNovo(guardado.logoEscuro ? null : undefined);
                setSalvo(false);
              }}
            />
          </div>
        </div>

        <div className="grid gap-3">
          <p className="sobretitulo">Vitrine</p>
          <CampoDoBanner
            banner={bannerAtual}
            aoMudar={(b) => {
              setBannerNovo(b);
              setSalvo(false);
            }}
          />
          <div className="grid gap-1.5">
            <Label htmlFor={idDaFrase}>Frase da vitrine</Label>
            <Input
              id={idDaFrase}
              value={fraseAtual}
              maxLength={MAXIMO_DA_FRASE_DA_VITRINE}
              onChange={(e) => {
                setFrase(e.target.value);
                setSalvo(false);
              }}
            />
            <p className="text-[13px] text-muted-foreground">Uma frase curta que aparece na vitrine, com até {MAXIMO_DA_FRASE_DA_VITRINE} caracteres.</p>
          </div>
        </div>

        <EscolhaDoConjunto
          marcado={conjunto}
          guardado={guardado}
          aoMarcar={(id) => {
            setConjunto(id);
            setSalvo(false);
          }}
          aoMudarRascunho={setRascunho}
        />

        <div className="grid gap-2">
          <p className="sobretitulo">Prévia</p>
          <Previa conjunto={naPrevia} logo={logoDaPrevia} logoEscuro={logoEscuroDaPrevia} semLogo={semLogo} />
          <p className="text-[13px] text-muted-foreground" role="status">
            {rascunho ? 'A prévia mostra o conjunto que você está montando.' : mudou ? 'A prévia mostra a escolha. As telas só mudam ao salvar.' : 'As telas já usam este conjunto e este logo.'}
          </p>
        </div>

        {salvar.isError && <Alerta className="mb-0">{salvar.error instanceof ErroDeAcesso ? salvar.error.message : 'Não foi possível salvar.'}</Alerta>}
      </CorpoDaSecao>
      <RodapeDaSecao rotulo="Salvar identidade visual da vitrine" salvo={salvo && !mudou} desabilitado={salvar.isPending || !mudou} aoClicar={() => salvar.mutate()} />
    </>,
  );
}

/**
 * Configurações › Identidade visual do sistema (10/11/2026): o conjunto de cores do ADM, da cozinha e do entregador, à
 * parte do da vitrine (os buffets de antes começam com o mesmo conjunto que já usavam). Só as cores: os logos são os da
 * vitrine. "Salvar" grava só o conjunto do sistema; a vitrine continua como está.
 */
export function SecaoIdentidadeDoSistema() {
  const { identidade } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useIdentidadeVisual();
  const ehRegra3 = useEhORegra3();
  const semLogo = ehRegra3 ? undefined : <QuadroImportarLogo />;
  const guardado = atual.data;
  const [conjunto, setConjunto] = useConjuntoMarcado(guardado, idDoConjuntoDoSistema);
  const [salvo, setSalvo] = useState(false);
  const [rascunho, setRascunho] = useState<ConjuntoDeCores | null>(null);

  const salvar = useMutation({
    // a vitrine vai como está guardada: só o conjunto do sistema muda
    mutationFn: () => identidade.salvar({ conjunto: guardado!.conjunto, conjuntoDoSistema: conjunto! }),
    onSuccess: (salva) => {
      consultas.setQueryData(CHAVE_DA_CONSULTA_DA_IDENTIDADE, salva);
      setSalvo(true);
    },
  });

  const secao = (conteudo: ReactNode) => (
    <SecaoDeConfiguracao titulo="Identidade visual do sistema" icone={Palette}>
      {() => conteudo}
    </SecaoDeConfiguracao>
  );
  if (atual.isLoading)
    return secao(
      <CorpoDaSecao>
        <Carregando />
      </CorpoDaSecao>,
    );
  if (!guardado || conjunto === undefined)
    return secao(
      <CorpoDaSecao>
        <Alerta className="mb-0">Não foi possível carregar a identidade visual.</Alerta>
      </CorpoDaSecao>,
    );

  const naPrevia = rascunho ?? conjuntoMarcado(conjunto, guardado.proprios ?? []);
  const mudou = conjunto !== idDoConjuntoDoSistema(guardado);
  const logo = guardado.logo ? enderecoDoLogo(guardado.logo) : undefined;
  const logoEscuro = guardado.logoEscuro ? enderecoDoLogo(guardado.logoEscuro, 'escuro') : undefined;

  return secao(
    <>
      <CorpoDaSecao className="gap-5">
        <EscolhaDoConjunto
          marcado={conjunto}
          guardado={guardado}
          aoMarcar={(id) => {
            setConjunto(id);
            setSalvo(false);
          }}
          aoMudarRascunho={setRascunho}
        />
        <div className="grid gap-2">
          <p className="sobretitulo">Prévia</p>
          <Previa conjunto={naPrevia} logo={logo} logoEscuro={logoEscuro} semLogo={semLogo} />
          <p className="text-[13px] text-muted-foreground" role="status">
            {rascunho ? 'A prévia mostra o conjunto que você está montando.' : mudou ? 'A prévia mostra a escolha. As telas só mudam ao salvar.' : 'As telas já usam este conjunto.'}
          </p>
        </div>
        {salvar.isError && <Alerta className="mb-0">{salvar.error instanceof ErroDeAcesso ? salvar.error.message : 'Não foi possível salvar.'}</Alerta>}
      </CorpoDaSecao>
      <RodapeDaSecao rotulo="Salvar identidade visual do sistema" salvo={salvo && !mudou} desabilitado={salvar.isPending || !mudou} aoClicar={() => salvar.mutate()} />
    </>,
  );
}
