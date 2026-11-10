import { Store, Truck } from 'lucide-react';
import { useState, type CSSProperties, type SyntheticEvent } from 'react';
import { useTema } from '@/componentes/botao-do-tema';
import { useIdentidadeVisual, useLogosDoBuffet } from '@/componentes/identidade-visual';
import { Logo, QuadroEnviarCapa, QuadroImportarLogo, useAdmNaVitrine, useImportarLogoNaVitrine, useLogoDoSistemaNaTela } from '@/componentes/logo';
import { useConfiguracao } from '@/dados/consultas';
import { bannerNaTela } from '@/dominio/banner-da-vitrine';
import { logoParaOFundo } from '@/dominio/identidade-visual';
import { larguraDoCartaoDoLogo } from '@/dominio/medidas-do-logo';
import { cn } from '@/lib/utils';
import { BannerDaLoja } from './banner-da-loja';
import { useNomeDoBuffet } from './nome-do-buffet';

/**
 * A capa da vitrine (03/11/2026): a foto larga do buffet (sem foto, uma faixa na cor de destaque do tema), o cartão com o
 * logo, o nome, a frase curta e as formas de receber: "Entrega" sempre e "Retirada" quando há endereço de retirada em
 * Configurações. Sem frase, nada no lugar dela (nenhum parágrafo vazio). Espera a identidade e a configuração chegarem
 * para não mostrar a faixa e logo trocá-la pela foto. O logo é o mesmo do topo (sem o do buffet, o do sistema); sem o nome
 * em Configurações, o do endereço da loja com barra (iniciais maiúsculas) ou, no Regra 3, "Regra 3".
 */
export function CapaDaLoja() {
  const identidade = useIdentidadeVisual();
  const configuracao = useConfiguracao();
  const nome = useNomeDoBuffet();
  // fora do Regra 3, sem logo próprio, o cartão do logo sai (o nome já está ao lado): nenhum quadro vazio
  const comLogoDoSistema = useLogoDoSistemaNaTela();
  const { logo, logoEscuro } = useLogosDoBuffet();
  const tema = useTema();
  const comLogo = comLogoDoSistema || !!logoParaOFundo(tema, logo ? 'claro' : undefined, logoEscuro ? 'escuro' : undefined);
  // o administrador deste buffet entrado, sem logo (09/11/2026): o "Importar logo" no lugar do cartão do logo
  const importar = useImportarLogoNaVitrine();
  const admNaVitrine = useAdmNaVitrine();
  // o cartão do logo largo (10/11/2026): a proporção do logo que carregou dentro dele (o do fundo da vez)
  const [proporcao, setProporcao] = useState<number>();
  const aoCarregarOLogo = (e: SyntheticEvent) => {
    const img = e.target as HTMLImageElement;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) setProporcao(img.naturalWidth / img.naturalHeight);
  };
  const largo = proporcao === undefined ? undefined : larguraDoCartaoDoLogo(proporcao);
  if (identidade.isPending || configuracao.isPending) return null;

  // o banner (10/11/2026): estático ou carrossel; nos buffets de antes, a foto de capa como banner estático
  const banner = bannerNaTela(identidade.data);
  const frase = identidade.data?.fraseDaVitrine?.trim();
  const retirada = !!configuracao.data?.enderecoRetirada?.trim();

  return (
    <section aria-label="Capa do buffet" className="mt-4 rounded-lg bg-card shadow-cartao sm:mt-6">
      {banner.midias.length > 0 ? (
        <BannerDaLoja {...banner} className="h-44 w-full rounded-t-lg sm:h-60" />
      ) : admNaVitrine ? (
        <QuadroEnviarCapa className="h-28 w-full rounded-t-lg sm:h-36" />
      ) : (
        <div data-capa-sem-foto className="h-28 w-full rounded-t-lg bg-primary sm:h-36" />
      )}
      <div className="flex items-center gap-4 px-4 pb-4 pt-3 sm:px-5">
        {/* o cartão acompanha o tema (bg-card): o Logo escolhe o do fundo em que ele está */}
        {importar && <QuadroImportarLogo altura={40} />}
        {comLogo && (
          // relative z-10: o banner é posicionado (as mídias umas sobre as outras), e o cartão que sobe sobre ele fica por cima.
          // O logo largo (1,6:1 ou mais) ganha um retângulo da mesma altura, na largura dele (até 160 px no celular, 200 no
          // computador); o quadrado e o alto ficam no quadrado de sempre.
          <div
            data-cartao-do-logo
            data-cartao-largo={largo ? '' : undefined}
            onLoadCapture={aoCarregarOLogo}
            style={largo ? ({ '--largura-no-celular': `${largo.celular}px`, '--largura-no-computador': `${largo.computador}px` } as CSSProperties) : undefined}
            className={cn(
              'relative z-10 -mt-10 grid h-16 shrink-0 grid-cols-1 grid-rows-1 place-items-center overflow-hidden rounded-lg border border-border bg-card p-1 shadow-elevado sm:-mt-12 sm:h-20',
              largo ? 'w-[var(--largura-no-celular)] sm:w-[var(--largura-no-computador)]' : 'w-16 sm:w-20',
            )}
          >
            {/* um logo largo usa a largura de dentro do cartão inteira (sem esticar) */}
            <Logo altura={40} decorativa semLogo="nada" className="max-h-full max-w-full object-contain" />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="break-words font-titulo text-[22px] font-bold leading-tight sm:text-[26px]">{nome}</h2>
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
