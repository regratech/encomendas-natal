import { useState } from 'react';
import { useLogoDoBuffet } from '@/componentes/identidade-visual';
import { enderecoDoLogo } from '@/dominio/identidade-visual';

interface PropsDoLogo {
  altura?: number;
  className?: string;
  /** Quando o nome já aparece perto (ex.: no topo), a imagem fica escondida de leitores de tela. */
  decorativa?: boolean;
}

/** Logo da Regra 3: letras escuras no tema claro e a versão clara (contorno branco) quando o sistema está no modo escuro. Proporção do arquivo: 2900×550. */
export function LogoDoSistema({ altura = 24, className, decorativa = false }: PropsDoLogo) {
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet="/logo-regra3-claro.png" />
      <img src="/logo-regra3-escuro.png" alt={decorativa ? '' : 'Regra 3'} aria-hidden={decorativa || undefined} height={altura} width={Math.round((altura * 2900) / 550)} style={{ height: altura, width: 'auto' }} className={`block max-w-none ${className ?? ''}`} />
    </picture>
  );
}

/**
 * O logo que o buffet enviou, na mesma altura do logo do sistema e sem passar da largura dele (um logo muito largo
 * encolhe inteiro, sem cortar). É um arquivo só: no modo escuro ele fica sobre uma etiqueta clara, para um logo de
 * letras escuras continuar legível.
 */
export function ImagemDoLogoDoBuffet({ src, altura = 24, className, decorativa = false, aoFalhar }: PropsDoLogo & { src: string; aoFalhar?(): void }) {
  return (
    <img
      src={src}
      alt={decorativa ? '' : 'Logo Do Buffet'}
      aria-hidden={decorativa || undefined}
      data-logo-do-buffet
      onError={aoFalhar}
      style={{ height: altura, width: 'auto', maxWidth: Math.round((altura * 2900) / 550) }}
      className={`block object-contain dark:rounded-sm dark:bg-white dark:px-1 ${className ?? ''}`}
    />
  );
}

/**
 * O logo das telas (topo da loja, topo e menu da administração, telas de acesso): o do buffet, quando a dona enviou um
 * em Configurações › Identidade Visual; sem ele (ou se o arquivo não carregar), o logo do sistema.
 */
export function Logo(props: PropsDoLogo) {
  const proprio = useLogoDoBuffet();
  const [falhou, setFalhou] = useState<string>();
  if (!proprio || falhou === proprio.versao) return <LogoDoSistema {...props} />;
  return <ImagemDoLogoDoBuffet {...props} src={enderecoDoLogo(proprio)} aoFalhar={() => setFalhou(proprio.versao)} />;
}
