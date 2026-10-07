import { Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { CATEGORIAS, TAMANHO_MAXIMO_DA_IMAGEM, TIPOS_DA_IMAGEM, type Embalagem, type Produto } from '@/dominio/produtos';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { cn } from '@/lib/utils';

/** Janela do formulário: uma rolagem só (a da janela), com o título sempre à vista. */
export function JanelaDaEmbalagem({ aberta, titulo, aoFechar, children }: { aberta: boolean; titulo: string; aoFechar(): void; children: ReactNode }) {
  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0">
        <DialogHeader className="sticky top-0 z-10 border-b border-border/60 bg-card px-6 py-4 pr-12">
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** "12" ou "12,50" viram número; vazio, texto ou negativo viram `null`. */
export function lerCusto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

function slug(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface Props {
  inicial?: Embalagem;
  /** Com a lista, mostra "Usar nos produtos" (marcados os que já usam esta embalagem). */
  produtos?: Produto[];
  /** `usarEm`: ids dos produtos marcados (só quando há a lista de produtos). */
  aoSalvar(e: Embalagem, usarEm?: string[]): void;
  aoCancelar(): void;
  /** Mensagem de quando o salvamento falhou (por exemplo, sem espaço no navegador). */
  erroAoSalvar?: string;
}

/** Formulário de embalagem (nova ou existente): Nome, Custo, Unidade, Tamanho, Descrição, Imagem e, se houver, os produtos que a usam. */
export function FormularioEmbalagem({ inicial, produtos, aoSalvar, aoCancelar, erroAoSalvar }: Props) {
  const idImagem = useId();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [custo, setCusto] = useState(inicial ? String(inicial.custo).replace('.', ',') : '');
  const [unidade, setUnidade] = useState(inicial?.unidade ?? 'unidade');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [tamanho, setTamanho] = useState(inicial?.tamanho ?? '');
  const [imagem, setImagem] = useState(inicial?.imagem);
  const [erroImagem, setErroImagem] = useState('');
  const [lendoImagem, setLendoImagem] = useState(false);
  const [erros, setErros] = useState<{ nome?: string; custo?: string }>({});
  // `null` = ainda não mexeu: valem os que já usam esta embalagem.
  const [escolhidos, setEscolhidos] = useState<Set<string> | null>(null);
  const marcados = escolhidos ?? new Set((produtos ?? []).filter((p) => inicial && p.embalagemId === inicial.id).map((p) => p.id));

  function alternar(id: string) {
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setEscolhidos(novo);
  }

  async function escolherImagem(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setErroImagem('');
    if (!TIPOS_DA_IMAGEM.includes(arquivo.type)) return setErroImagem('Envie uma imagem JPG, PNG ou WEBP');
    if (arquivo.size > TAMANHO_MAXIMO_DA_IMAGEM) return setErroImagem('Imagem maior que 1 MB');
    setLendoImagem(true);
    try {
      setImagem(await lerComoDataUrl(arquivo));
    } catch {
      setErroImagem('Não foi possível ler a imagem.');
    } finally {
      setLendoImagem(false);
    }
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const valor = lerCusto(custo);
    const novos = {
      nome: nome.trim() ? undefined : 'Informe o nome',
      custo: valor === null ? 'Informe o custo, por exemplo 12,50' : undefined,
    };
    setErros(novos);
    if (novos.nome || valor === null) return;
    aoSalvar(
      {
        id: inicial?.id ?? `${slug(nome) || 'embalagem'}-${crypto.randomUUID().slice(0, 6)}`,
        nome: nome.trim(),
        custo: valor,
        unidade: unidade.trim() || 'unidade',
        ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
        ...(tamanho.trim() ? { tamanho: tamanho.trim() } : {}),
        ...(imagem ? { imagem } : {}),
      },
      produtos ? [...marcados] : undefined,
    );
  }

  const grupos = CATEGORIAS.map((categoria) => ({ categoria, itens: (produtos ?? []).filter((p) => p.categoria === categoria) })).filter((g) => g.itens.length > 0);

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
      <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      <Campo rotulo="Custo (R$)" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} erro={erros.custo} />
      <Campo rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} />
      <Campo rotulo="Tamanho (opcional)" placeholder="Ex.: 25 cm ou 20 x 20 x 8 cm" value={tamanho} onChange={(e) => setTamanho(e.target.value)} />
      <Campo rotulo="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <div className="grid gap-2">
        <p className="sobretitulo">Imagem</p>
        <div className="flex flex-wrap items-center gap-3">
          {imagem && <img src={imagem} alt="Prévia da imagem" className="h-20 w-20 shrink-0 rounded-md border border-border/80 object-cover" />}
          <input id={idImagem} type="file" accept={TIPOS_DA_IMAGEM.join(',')} className="peer sr-only" onChange={escolherImagem} />
          <label
            htmlFor={idImagem}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2',
            )}
          >
            <Upload className="h-4 w-4" aria-hidden />
            {imagem ? 'Trocar imagem' : 'Enviar imagem'}
          </label>
          {imagem && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setImagem(undefined)}>
              Remover
            </Button>
          )}
        </div>
        {erroImagem && (
          <p role="alert" className="text-[13px] text-destructive">
            {erroImagem}
          </p>
        )}
      </div>
      {produtos && (
        <fieldset className="grid gap-3">
          <legend className="sobretitulo mb-2">Usar nos produtos</legend>
          <div className="grid gap-3 rounded-md border border-border/80 p-3">
            {grupos.map((g) => (
              <fieldset key={g.categoria} className="grid gap-1">
                <legend className="mb-1 text-[12px] font-semibold text-muted-foreground">{g.categoria}</legend>
                {g.itens.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} />
                    {p.nome}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </fieldset>
      )}
      {erroAoSalvar && <Alerta className="mb-0">{erroAoSalvar}</Alerta>}
      <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={lendoImagem}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
