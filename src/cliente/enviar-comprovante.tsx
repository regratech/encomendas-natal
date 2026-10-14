import { FileCheck2, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { Alerta } from '@/componentes/pagina';
import { buttonVariants } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { comComprovante, TAMANHO_MAXIMO_DO_COMPROVANTE, TIPOS_DO_COMPROVANTE, type Comprovante, type Pedido } from '@/dominio/pedidos';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/** Por que o arquivo não serve de comprovante (foto ou PDF até 2 MB); vazio quando serve. */
export function erroDoComprovante(arquivo: File): string {
  if (!TIPOS_DO_COMPROVANTE.includes(arquivo.type)) return 'Envie uma Foto ou PDF.';
  if (arquivo.size > TAMANHO_MAXIMO_DO_COMPROVANTE) return 'Arquivo Maior que 2 MB.';
  return '';
}

/** O comprovante pronto para guardar no pedido, lido do arquivo já conferido. */
export async function lerComprovante(arquivo: File): Promise<Comprovante> {
  const conteudo = await lerComoDataUrl(arquivo);
  return { nomeDoArquivo: arquivo.name, tipo: arquivo.type, conteudo, enviadoEm: new Date().toISOString() };
}

/** Bloco "Comprovante": o erro, o arquivo escolhido e o botão de escolher (ou trocar) o arquivo. */
export function CampoDoComprovante(props: { escolhido?: Pick<Comprovante, 'nomeDoArquivo'>; ocupado: boolean; erro: string; aoEscolher(arquivo: File): void }) {
  const { escolhido, ocupado, erro, aoEscolher } = props;
  const id = useId();

  function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (arquivo) aoEscolher(arquivo);
  }

  return (
    <div className="grid gap-3 border-t border-border pt-5">
      <p className="sobretitulo">Comprovante</p>
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {escolhido && (
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <FileCheck2 className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
          <span className="truncate">{escolhido.nomeDoArquivo}</span>
        </p>
      )}
      <input id={id} type="file" accept={TIPOS_DO_COMPROVANTE.join(',')} className="peer sr-only" disabled={ocupado} onChange={escolher} />
      <label
        htmlFor={id}
        className={cn(
          buttonVariants({ variant: escolhido ? 'outline' : 'default' }),
          'w-full cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:pointer-events-none peer-disabled:opacity-50 sm:w-auto sm:justify-self-start',
        )}
      >
        <Upload aria-hidden />
        {escolhido ? 'Trocar Arquivo' : 'Enviar Comprovante'}
      </label>
    </div>
  );
}

/** Envio do comprovante de um pedido já registrado: grava no pedido e muda o pagamento para "Comprovante enviado". */
export function EnviarComprovante({ pedido, aoEnviar }: { pedido: Pedido; aoEnviar(p: Pedido): void }) {
  const { pedidos } = useRepositorios();
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function escolher(arquivo: File) {
    setErro('');
    const invalido = erroDoComprovante(arquivo);
    if (invalido) return setErro(invalido);
    setEnviando(true);
    try {
      const comprovante = await lerComprovante(arquivo);
      // Lê de novo: a ADM pode ter mudado as situações desde que esta tela abriu.
      const atual = await pedidos.obter(pedido.id);
      if (!atual) return setErro('Pedido Não Encontrado.');
      let novo: Pedido;
      try {
        novo = comComprovante(atual, comprovante);
      } catch (recusa) {
        return setErro(recusa instanceof Error ? emTitulo(recusa.message) : 'Não Foi Possível Enviar o Comprovante.');
      }
      await pedidos.salvar(novo);
      aoEnviar(novo);
    } catch (falha) {
      setErro(falha instanceof ErroDeAcesso ? emTitulo(falha.message) : 'Não Foi Possível Enviar o Comprovante.');
    } finally {
      setEnviando(false);
    }
  }

  return <CampoDoComprovante escolhido={pedido.comprovante} ocupado={enviando} erro={erro} aoEscolher={escolher} />;
}
