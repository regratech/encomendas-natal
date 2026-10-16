import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { RotasDoApp } from './app';
import { ProvedorDeSessao } from './autenticacao/sessao';
import { aplicarIdentidadeGuardada, ProvedorDaIdentidade } from './componentes/identidade-visual';
import { ProvedorDeDados } from './dados/contexto';
import { aplicarTemaGuardado } from './lib/tema';
import './index.css';

const clienteDeConsultas = new QueryClient();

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
            <BrowserRouter>
              <RotasDoApp />
            </BrowserRouter>
          </ProvedorDeSessao>
        </ProvedorDaIdentidade>
      </ProvedorDeDados>
    </QueryClientProvider>
  </StrictMode>,
);
