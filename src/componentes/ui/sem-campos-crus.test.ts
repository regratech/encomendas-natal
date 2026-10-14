import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * As caixas de marcar e os seletores do sistema são um só: `CaixaDeSelecao` e `Seletor` (src/componentes/ui). Nenhuma
 * tela pode ter um `<input type="checkbox">` ou um `<select>` cru (com o visual do navegador). Os testes e os próprios
 * componentes ficam de fora.
 */
const RAIZ = join(__dirname, '..', '..');
const COMPONENTES = new Set(['componentes/ui/caixa-de-selecao.tsx', 'componentes/ui/seletor.tsx']);

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [caminho] : [];
  });
}

describe('campos crus nas telas', () => {
  it('nenhuma tela usa uma caixa de marcar ou um seletor crus', () => {
    const achados: string[] = [];
    for (const caminho of arquivos(RAIZ)) {
      const nome = relative(RAIZ, caminho).split(sep).join('/');
      if (COMPONENTES.has(nome)) continue;
      readFileSync(caminho, 'utf8')
        .split('\n')
        .forEach((linha, n) => {
          if (/type=["']checkbox["']|<select[\s>]/.test(linha)) achados.push(`${nome}:${n + 1}`);
        });
    }
    expect(achados).toEqual([]);
  });
});
