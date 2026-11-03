import { Store, Truck } from 'lucide-react';
import { useTema } from '@/componentes/botao-do-tema';
import { useIdentidadeVisual } from '@/componentes/identidade-visual';
import { ImagemDoLogoDoBuffet } from '@/componentes/logo';
import { useConfiguracao } from '@/dados/consultas';
import { enderecoDaCapa, enderecoDoLogo, logoParaOFundo } from '@/dominio/identidade-visual';

/**
 * A capa da vitrine (03/11/2026): a foto larga do buffet (sem foto, uma faixa na cor de destaque do tema), o cartão com o
 * logo, o nome, a frase curta e as formas de receber: "Entrega" sempre e "Retirada" quando há endereço de retirada em
 * Configurações. Sem frase, nada no lugar dela (nenhum parágrafo vazio). Espera a identidade e a configuração chegarem
 * para não mostrar a faixa e logo trocá-la pela foto.
 */
export function CapaDaLoja() {
  const identidade = useIdentidadeVisual();
  const configuracao = useConfiguracao();
  const tema = useTema();
  if (identidade.isPending || configuracao.isPending) return null;

  const foto = enderecoDaCapa(identidade.data?.capa);
  const frase = identidade.data?.fraseDaVitrine?.trim();
  const nome = configuracao.data?.nomeDoBuffet?.trim();
  const retirada = !!configuracao.data?.enderecoRetirada?.trim();
  const logo = identidade.data?.logo;
  const logoEscuro = identidade.data?.logoEscuro;
  // o cartão acompanha o tema (bg-card): vale o logo do fundo em que ele está
  const logoNoCartao = logoParaOFundo(tema, logo && enderecoDoLogo(logo), logoEscuro && enderecoDoLogo(logoEscuro, 'escuro'));

  return (
    <section aria-label="Capa do buffet" className="mt-4 rounded-lg bg-card shadow-cartao sm:mt-6">
      {foto ? (
        <img src={foto} alt="" className="h-36 w-full rounded-t-lg object-cover sm:h-52" />
      ) : (
        <div data-capa-sem-foto className="h-20 w-full rounded-t-lg bg-primary sm:h-28" />
      )}
      <div className="flex items-center gap-4 px-4 pb-4 pt-3 sm:px-5">
        {logoNoCartao && (
          <div className="-mt-10 grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-card shadow-elevado sm:-mt-12 sm:h-20 sm:w-20">
            <ImagemDoLogoDoBuffet src={logoNoCartao.src} etiqueta={logoNoCartao.etiqueta} altura={40} decorativa className="max-w-[56px] sm:max-w-[68px]" />
          </div>
        )}
        <div className="min-w-0">
          {nome && <h2 className="font-titulo text-[22px] font-bold leading-tight sm:text-[26px]">{nome}</h2>}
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
