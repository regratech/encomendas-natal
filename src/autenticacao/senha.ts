// AVISO: proteção só de demonstração (resumo guardado no navegador). O login real virá do servidor.

/** Resumo SHA-256 em hexadecimal da senha. */
export async function resumoDaSenha(senha: string): Promise<string> {
  const bytes = new TextEncoder().encode(senha);
  const resumo = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
