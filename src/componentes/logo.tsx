/** Logo da Regra 3: letras escuras no tema claro e a versão clara (contorno branco) quando o sistema está no modo escuro. Proporção do arquivo: 2900×550. */
export function Logo({ altura = 24, className, decorativa = false }: { altura?: number; className?: string; /** Quando o nome já aparece perto (ex.: no topo), a imagem fica escondida de leitores de tela. */ decorativa?: boolean }) {
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet="/logo-regra3-claro.png" />
      <img src="/logo-regra3-escuro.png" alt={decorativa ? '' : 'Regra 3'} aria-hidden={decorativa || undefined} height={altura} width={Math.round((altura * 2900) / 550)} style={{ height: altura, width: 'auto' }} className={`block max-w-none ${className ?? ''}`} />
    </picture>
  );
}
