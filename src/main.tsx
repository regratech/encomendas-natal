import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { RotasDoApp } from './app';
import { ProvedorDeSessao } from './autenticacao/sessao';
import { ProvedorDeDados } from './dados/contexto';
import './index.css';

const clienteDeConsultas = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={clienteDeConsultas}>
      <ProvedorDeDados>
        <ProvedorDeSessao>
          <BrowserRouter>
            <RotasDoApp />
          </BrowserRouter>
        </ProvedorDeSessao>
      </ProvedorDeDados>
    </QueryClientProvider>
  </StrictMode>,
);
