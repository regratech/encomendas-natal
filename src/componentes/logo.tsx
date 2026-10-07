/** Logo da Regra 3: letras escuras no tema claro e a versão clara (contorno branco) quando o sistema está no modo escuro. Proporção do arquivo: 2900×550. */
export function Logo({ altura = 24, className }: { altura?: number; className?: string }) {
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet="/logo-regra3-claro.png" />
      <img src="/logo-regra3-escuro.png" alt="Regra 3" height={altura} width={Math.round((altura * 2900) / 550)} style={{ height: altura, width: 'auto' }} className={`block max-w-none ${className ?? ''}`} />
    </picture>
  );
}
