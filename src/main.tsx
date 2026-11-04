import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { RotasDoApp } from './app';
import { ProvedorDeSessao } from './autenticacao/sessao';
import { aplicarIdentidadeGuardada, ProvedorDaIdentidade } from './componentes/identidade-visual';
import { ProvedorDeDados } from './dados/contexto';
import { comNomeDaLojaEmMinusculas, prefixoDaLoja } from './dominio/endereco-da-loja';
import { aplicarTemaGuardado } from './lib/tema';
import './index.css';

/**
 * Quem diz quando reler é o vigia da versão (`dados/vigia-da-versao.ts`): ele pergunta ao servidor se algo mudou (a
 * cada poucos segundos e na hora em que a pessoa volta para a janela) e relê o que mudou. Por isso (análise de
 * desempenho de 28/10/2026) as consultas não releem sozinhas ao voltar para a janela (antes, cada volta ao app relia
 * tudo, inclusive os quase dois mil insumos, mesmo sem nada mudar), e trocar de página dentro de 1 minuto reaproveita o
 * que já veio (qualquer mudança no servidor nesse meio tempo faz reler do mesmo jeito).
 */
const clienteDeConsultas = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 60_000 } } });

// A loja aberta pela barra (pedido da dona de 03/11/2026): as telas rodam dentro de `/<nome>`, e `/Fulano` vira `/fulano`
// (o nome da loja é sempre em minúsculas) antes de montar.
const prefixo = prefixoDaLoja(window.location.pathname);
const emMinusculas = comNomeDaLojaEmMinusculas(window.location.pathname);
if (emMinusculas !== window.location.pathname) {
  window.history.replaceState(window.history.state, '', `${emMinusculas}${window.location.search}${window.location.hash}`);
}

// As cores escolhidas pelo buffet entram antes da primeira tela (sem piscar com as do padrão).
aplicarIdentidadeGuardada();
// O Modo Claro ou Escuro escolhido neste aparelho para a interface do endereço (o index.html já pôs antes de pintar; aqui só confirma). Padrão: claro.
aplicarTemaGuardado(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={clienteDeConsultas}>
      <ProvedorDeDados>
        <ProvedorDaIdentidade>
          <ProvedorDeSessao>
            <BrowserRouter basename={prefixo}>
              <RotasDoApp />
            </BrowserRouter>
          </ProvedorDeSessao>
        </ProvedorDaIdentidade>
      </ProvedorDeDados>
    </QueryClientProvider>
  </StrictMode>,
);
