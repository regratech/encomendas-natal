import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { CHAVE_DA_CONSULTA_DA_IDENTIDADE, useIdentidadeVisual } from '@/componentes/identidade-visual';
import { ImagemDoLogoDoBuffet, LogoDoSistema } from '@/componentes/logo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import {
  CONJUNTOS_DE_CORES,
  conjuntoDeCores,
  cssDoConjunto,
  enderecoDoLogo,
  erroDoLogo,
  hslParaHex,
  problemasDeContraste,
  TIPOS_DO_LOGO,
  type ConjuntoDeCores,
} from '@/dominio/identidade-visual';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { cn } from '@/lib/utils';

/** Só entram na tela os conjuntos que passam na conferência de contraste (hoje, todos: há um teste que garante). */
const CONJUNTOS_LEGIVEIS = CONJUNTOS_DE_CORES.filter((c) => problemasDeContraste(c).length === 0);

const SELETOR_DA_PREVIA = '[data-previa-da-identidade]';

/**
 * A prévia: um pedaço de tela (topo com o logo, botões, selo, link e cartão) pintado com o conjunto ESCOLHIDO. As cores
 * valem só dentro desta caixa: o resto do app continua com o conjunto salvo até a dona apertar "Salvar".
 */
function Previa({ conjunto, logo }: { conjunto: ConjuntoDeCores; logo?: string }) {
  return (
    <div data-previa-da-identidade={conjunto.id} role="group" aria-label="Prévia" className="overflow-hidden rounded-lg border border-border bg-background">
      <style>{cssDoConjunto(conjunto, SELETOR_DA_PREVIA)}</style>
      <div className="flex h-14 items-center gap-2 border-b border-border/80 bg-card px-4">
        {logo ? <ImagemDoLogoDoBuffet src={logo} altura={22} /> : <LogoDoSistema altura={22} />}
        <span className="ml-auto text-[13px] font-medium text-muted-foreground">Meus Pedidos</span>
      </div>
      <div className="grid gap-3 p-4">
        <div className="cartao grid gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-titulo font-semibold">Exemplo De Cartão</p>
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-semibold text-accent-foreground">Selo De Exemplo</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Assim Ficam Os Textos, Com Um{' '}
            <a href="#previa" onClick={(e) => e.preventDefault()} className="font-semibold text-primary-forte underline-offset-4 hover:underline">
              Link De Exemplo
            </a>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button">Botão Principal</Button>
          <Button type="button" variant="outline">
            Botão Secundário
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
 * Configurações › Identidade Visual: o logo do buffet e o conjunto de cores do app (loja e administração). Escolher um
 * conjunto ou um logo muda só a prévia; "Salvar" grava e aplica em todas as telas, neste e nos outros aparelhos.
 */
export function SecaoIdentidadeVisual() {
  const { identidade } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useIdentidadeVisual();
  const [conjunto, setConjunto] = useState<string>();
  /** `undefined`: fica o logo guardado; `null`: tirar o logo; texto: o arquivo novo (dataURL). */
  const [logoNovo, setLogoNovo] = useState<string | null>();
  const [erroDoArquivo, setErroDoArquivo] = useState('');
  const [salvo, setSalvo] = useState(false);
  const idDoArquivo = useId();
  const nomeDoGrupo = useId();

  const guardado = atual.data;
  useEffect(() => {
    // outro aparelho salvou outro conjunto enquanto nada foi escolhido aqui: a tela acompanha
    if (guardado && conjunto === undefined) setConjunto(guardado.conjunto);
  }, [guardado, conjunto]);

  const salvar = useMutation({
    mutationFn: () => identidade.salvar({ conjunto: conjunto!, logo: logoNovo }),
    onSuccess: (salva) => {
      consultas.setQueryData(CHAVE_DA_CONSULTA_DA_IDENTIDADE, salva);
      setLogoNovo(undefined);
      setSalvo(true);
    },
  });

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setSalvo(false);
    const erro = erroDoLogo(arquivo.type, arquivo.size);
    if (erro) return setErroDoArquivo(erro);
    try {
      setLogoNovo(await lerComoDataUrl(arquivo));
      setErroDoArquivo('');
    } catch {
      setErroDoArquivo('Não Foi Possível Ler O Arquivo.');
    }
  }

  const titulo = <h2 className="font-titulo text-lg font-semibold">Identidade Visual</h2>;
  if (atual.isLoading) {
    return (
      <section className="cartao mt-6 max-w-lg p-5">
        {titulo}
        <Carregando />
      </section>
    );
  }
  if (!guardado || conjunto === undefined) {
    return (
      <section className="cartao mt-6 grid max-w-lg gap-3 p-5">
        {titulo}
        <Alerta className="mb-0">Não Foi Possível Carregar A Identidade Visual.</Alerta>
      </section>
    );
  }

  const escolhido = conjuntoDeCores(conjunto);
  const logoDaPrevia = logoNovo === null ? undefined : (logoNovo ?? (guardado.logo ? enderecoDoLogo(guardado.logo) : undefined));
  const mudou = conjunto !== guardado.conjunto || logoNovo !== undefined;

  return (
    <section aria-label="Identidade Visual" className="cartao mt-6 grid max-w-lg gap-5 p-5">
      {titulo}

      <div className="grid gap-2">
        <p className="sobretitulo">Logo Do Buffet</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-14 min-w-24 items-center justify-center rounded-md border border-border/80 bg-card px-3">
            {logoDaPrevia ? <ImagemDoLogoDoBuffet src={logoDaPrevia} altura={28} /> : <LogoDoSistema altura={20} />}
          </span>
          <input id={idDoArquivo} type="file" accept={TIPOS_DO_LOGO.join(',')} className="peer sr-only" onChange={escolherArquivo} />
          <label
            htmlFor={idDoArquivo}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2')}
          >
            <Upload className="h-4 w-4" aria-hidden />
            {logoDaPrevia ? 'Trocar Logo' : 'Enviar Logo'}
          </label>
          {logoDaPrevia && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                // sem logo guardado, tirar o arquivo recém-escolhido é só desistir dele
                setLogoNovo(guardado.logo ? null : undefined);
                setErroDoArquivo('');
                setSalvo(false);
              }}
            >
              Remover Logo
            </Button>
          )}
        </div>
        <p className="text-[13px] text-muted-foreground">{logoDaPrevia ? 'JPG, PNG Ou WebP, Até 500 KB.' : 'Sem Logo Próprio, Aparece O Logo Do Sistema. JPG, PNG Ou WebP, Até 500 KB.'}</p>
        {erroDoArquivo && (
          <p role="alert" className="text-[13px] text-destructive">
            {erroDoArquivo}
          </p>
        )}
      </div>

      <fieldset className="grid gap-2">
        <legend className="sobretitulo mb-2">Conjunto De Cores</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CONJUNTOS_LEGIVEIS.map((c) => (
            <label key={c.id} className="relative cursor-pointer">
              <input
                type="radio"
                name={nomeDoGrupo}
                value={c.id}
                checked={c.id === conjunto}
                onChange={() => {
                  setConjunto(c.id);
                  setSalvo(false);
                }}
                className="peer sr-only"
              />
              <span className="flex h-full flex-col gap-2 rounded-md border border-input bg-card p-2.5 text-sm transition-[border-color,box-shadow] hover:border-foreground/40 peer-checked:border-foreground peer-checked:font-semibold peer-checked:shadow-[inset_0_0_0_1px_hsl(var(--tinta))] peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                <span aria-hidden className="flex h-6 overflow-hidden rounded-sm border border-border/80">
                  <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaque) }} />
                  <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaqueForte) }} />
                  <span className="flex-1 dark:hidden" style={{ background: hslParaHex(c.claro.destaqueSuave) }} />
                  <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaque) }} />
                  <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaqueForte) }} />
                  <span className="hidden flex-1 dark:block" style={{ background: hslParaHex(c.escuro.destaqueSuave) }} />
                </span>
                {c.nome}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-2">
        <p className="sobretitulo">Prévia</p>
        <Previa conjunto={escolhido} logo={logoDaPrevia} />
        <p className="text-[13px] text-muted-foreground" role="status">
          {mudou ? 'A Prévia Mostra A Escolha. As Telas Só Mudam Ao Salvar.' : 'As Telas Já Usam Este Conjunto E Este Logo.'}
        </p>
      </div>

      {salvar.isError && <Alerta className="mb-0">{salvar.error instanceof ErroDeAcesso ? salvar.error.message : 'Não Foi Possível Salvar.'}</Alerta>}
      <div className="flex items-center gap-3">
        <Button type="button" disabled={salvar.isPending || !mudou} onClick={() => salvar.mutate()}>
          Salvar Identidade Visual
        </Button>
        {salvo && !mudou && (
          <span role="status" className="text-sm text-muted-foreground">
            Salvo
          </span>
        )}
      </div>
    </section>
  );
}
