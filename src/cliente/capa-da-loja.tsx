import { Store, Truck } from 'lucide-react';
import { useIdentidadeVisual } from '@/componentes/identidade-visual';
import { Logo } from '@/componentes/logo';
import { useConfiguracao } from '@/dados/consultas';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';
import { enderecoDaCapa } from '@/dominio/identidade-visual';

/**
 * A capa da vitrine (03/11/2026): a foto larga do buffet (sem foto, uma faixa na cor de destaque do tema), o cartão com o
 * logo, o nome, a frase curta e as formas de receber: "Entrega" sempre e "Retirada" quando há endereço de retirada em
 * Configurações. Sem frase, nada no lugar dela (nenhum parágrafo vazio). Espera a identidade e a configuração chegarem
 * para não mostrar a faixa e logo trocá-la pela foto. O logo é o mesmo do topo (sem o do buffet, o do sistema); sem o nome
 * em Configurações, o nome do endereço da loja com barra ou, no Regra 3, "Regra 3" (como o servidor faz nos e-mails).
 */
export function CapaDaLoja() {
  const identidade = useIdentidadeVisual();
  const configuracao = useConfiguracao();
  if (identidade.isPending || configuracao.isPending) return null;

  const foto = enderecoDaCapa(identidade.data?.capa);
  const frase = identidade.data?.fraseDaVitrine?.trim();
  const nome = configuracao.data?.nomeDoBuffet?.trim() || nomeDaLojaNoCaminho(globalThis.location?.pathname ?? '') || 'Regra 3';
  const retirada = !!configuracao.data?.enderecoRetirada?.trim();

  return (
    <section aria-label="Capa do buffet" className="mt-4 rounded-lg bg-card shadow-cartao sm:mt-6">
      {foto ? (
        <img src={foto} alt="" className="h-36 w-full rounded-t-lg object-cover sm:h-52" />
      ) : (
        <div data-capa-sem-foto className="h-20 w-full rounded-t-lg bg-primary sm:h-28" />
      )}
      <div className="flex items-center gap-4 px-4 pb-4 pt-3 sm:px-5">
        {/* o cartão acompanha o tema (bg-card): o Logo escolhe o do fundo em que ele está */}
        <div className="-mt-10 grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-card shadow-elevado sm:-mt-12 sm:h-20 sm:w-20">
          <Logo altura={40} decorativa className="max-w-[56px] object-contain sm:max-w-[68px]" />
        </div>
        <div className="min-w-0">
          <h2 className="font-titulo text-[22px] font-bold leading-tight sm:text-[26px]">{nome}</h2>
          {frase && <p className="mt-1 break-words text-sm text-muted-foreground">{frase}</p>}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4" aria-hidden />
              Entrega
            </li>
            {retirada && (
              <li className="inline-flex items-center gap-1.5">
                <Store className="h-4 w-4" aria-hidden />
                Retirada
              </li>
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
