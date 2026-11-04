import { useState } from 'react';
import { useTema } from '@/componentes/botao-do-tema';
import { useLogosDoBuffet } from '@/componentes/identidade-visual';
import { comAbaNoEndereco } from '@/autenticacao/aba';
import { enderecoDoLogo, logoParaOFundo } from '@/dominio/identidade-visual';
import type { Tema } from '@/lib/tema';
import { cn } from '@/lib/utils';

interface PropsDoLogo {
  altura?: number;
  className?: string;
  /** Quando o nome já aparece perto (ex.: no topo), a imagem fica escondida de leitores de tela. */
  decorativa?: boolean;
}

/**
 * Logo da Regra 3: letras escuras no Modo Claro e a versão clara (contorno branco) no Modo Escuro. `fundo` força a
 * versão de um fundo (as prévias de Configurações); sem ele, vale o tema da tela. Proporção do arquivo: 2900×550.
 */
export function LogoDoSistema({ altura = 24, className, decorativa = false, fundo }: PropsDoLogo & { fundo?: Tema }) {
  const tema = useTema();
  const escuro = (fundo ?? tema) === 'escuro';
  return (
    <img
      src={escuro ? '/logo-regra3-claro.png' : '/logo-regra3-escuro.png'}
      alt={decorativa ? '' : 'Regra 3'}
      aria-hidden={decorativa || undefined}
      data-logo-do-sistema={escuro ? 'escuro' : 'claro'}
      height={altura}
      width={Math.round((altura * 2900) / 550)}
      style={{ height: altura, width: 'auto' }}
      // cn: uma largura máxima de fora (o cartão da capa) vence o max-w-none
      className={cn('block max-w-none', className)}
    />
  );
}

/**
 * Um logo que o buffet enviou, na mesma altura do logo do sistema e sem passar da largura dele (um logo muito largo
 * encolhe inteiro, sem cortar). Com `etiqueta` (o logo para fundo claro mostrado no Modo Escuro, quando não há o logo
 * para fundo escuro), fica sobre uma etiqueta clara, para um logo de letras escuras continuar legível.
 */
export function ImagemDoLogoDoBuffet({ src, etiqueta = false, altura = 24, className, decorativa = false, aoFalhar }: PropsDoLogo & { src: string; etiqueta?: boolean; aoFalhar?(): void }) {
  return (
    <img
      src={comAbaNoEndereco(src)}
      alt={decorativa ? '' : 'Logo do buffet'}
      aria-hidden={decorativa || undefined}
      data-logo-do-buffet
      data-etiqueta-clara={etiqueta || undefined}
      onError={aoFalhar}
      style={{ height: altura, width: 'auto', maxWidth: Math.round((altura * 2900) / 550) }}
      className={cn('block object-contain', etiqueta && 'rounded-sm bg-white px-1', className)}
    />
  );
}

/**
 * O logo certo para um fundo, com os arquivos do buffet (endereços ou dataURL): no claro, o logo para fundo claro; no
 * escuro, o logo para fundo escuro ou, sem ele, o de fundo claro sobre a etiqueta clara; sem nenhum, o do sistema.
 * `fundo` força um fundo (as prévias); sem ele, vale o tema da tela.
 */
export function LogoNoFundo({ claro, escuro, fundo, aoFalhar, ...props }: PropsDoLogo & { claro?: string; escuro?: string; fundo?: Tema; aoFalhar?(src: string): void }) {
  const tema = useTema();
  const naTela = fundo ?? tema;
  const escolhido = logoParaOFundo(naTela, claro, escuro);
  const noFundo = (p: PropsDoLogo) =>
    escolhido ? <ImagemDoLogoDoBuffet {...p} src={escolhido.src} etiqueta={escolhido.etiqueta} aoFalhar={() => aoFalhar?.(escolhido.src)} /> : <LogoDoSistema {...p} fundo={naTela} />;
  if (fundo || naTela === 'claro') return noFundo(props);
  // no Modo Escuro, a impressão (papel branco, como a comanda) leva o logo do fundo claro
  return (
    <>
      {noFundo({ ...props, className: cn(props.className, 'print:hidden') })}
      <LogoNoFundo {...props} fundo="claro" claro={claro} decorativa className={cn(props.className, 'hidden print:block')} />
    </>
  );
}

/**
 * O logo das telas (topo da loja, topo e menu da administração, cozinha, telas de acesso): o do buffet, quando a dona
 * enviou em Configurações › Identidade Visual (o logo para fundo claro no Modo Claro e o logo para fundo escuro no Modo
 * Escuro); sem ele (ou se o arquivo não carregar), o logo do sistema.
 */
export function Logo(props: PropsDoLogo) {
  const { logo, logoEscuro } = useLogosDoBuffet();
  const [falharam, setFalharam] = useState<string[]>([]);
  const endereco = (src: string | undefined) => (src && !falharam.includes(src) ? src : undefined);
  return (
    <LogoNoFundo
      {...props}
      claro={endereco(logo && enderecoDoLogo(logo))}
      escuro={endereco(logoEscuro && enderecoDoLogo(logoEscuro, 'escuro'))}
      aoFalhar={(src) => setFalharam((f) => [...f, src])}
    />
  );
}
