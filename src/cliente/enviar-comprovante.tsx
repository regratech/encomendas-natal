import { FileCheck2, Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { Alerta } from '@/componentes/pagina';
import { buttonVariants } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { comComprovante, TAMANHO_MAXIMO_DO_COMPROVANTE, TIPOS_DO_COMPROVANTE, type Pedido } from '@/dominio/pedidos';
import { cn } from '@/lib/utils';

function lerComoDataUrl(arquivo: File): Promise<string> {
  return new Promise((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result));
    leitor.onerror = () => recusar(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

/** Envio do comprovante (foto ou PDF até 2 MB): grava no pedido e muda o pagamento para "Comprovante enviado". */
export function EnviarComprovante({ pedido, aoEnviar }: { pedido: Pedido; aoEnviar(p: Pedido): void }) {
  const { pedidos } = useRepositorios();
  const id = useId();
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviado = pedido.comprovante;

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setErro('');
    if (!TIPOS_DO_COMPROVANTE.includes(arquivo.type)) return setErro('Envie uma foto ou PDF');
    if (arquivo.size > TAMANHO_MAXIMO_DO_COMPROVANTE) return setErro('Arquivo maior que 2 MB');
    setEnviando(true);
    try {
      const conteudo = await lerComoDataUrl(arquivo);
      // Lê de novo: a ADM pode ter mudado as situações desde que esta tela abriu.
      const atual = await pedidos.obter(pedido.id);
      if (!atual) return setErro('Pedido não encontrado.');
      let novo: Pedido;
      try {
        novo = comComprovante(atual, { nomeDoArquivo: arquivo.name, tipo: arquivo.type, conteudo, enviadoEm: new Date().toISOString() });
      } catch (recusa) {
        return setErro(recusa instanceof Error ? recusa.message : 'Não foi possível enviar o comprovante.');
      }
      await pedidos.salvar(novo);
      aoEnviar(novo);
    } catch (falha) {
      setErro(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível enviar o comprovante.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="cartao grid gap-3 p-5">
      <p className="sobretitulo">Comprovante</p>
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {enviado && (
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <FileCheck2 className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
          <span className="truncate">{enviado.nomeDoArquivo}</span>
        </p>
      )}
      <input id={id} type="file" accept={TIPOS_DO_COMPROVANTE.join(',')} className="peer sr-only" disabled={enviando} onChange={escolher} />
      <label
        htmlFor={id}
        className={cn(
          buttonVariants({ variant: enviado ? 'outline' : 'default' }),
          'w-full cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:pointer-events-none peer-disabled:opacity-50 sm:w-auto sm:justify-self-start',
        )}
      >
        <Upload aria-hidden />
        {enviado ? 'Trocar arquivo' : 'Enviar comprovante'}
      </label>
    </section>
  );
}
