import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function lojaCom(configuracao: Record<string, unknown>, identidade: { logo?: string; fraseDaVitrine?: string } = {}) {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.identidade.salvar({ conjunto: 'ocre', ...identidade });
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', enderecoRetirada: '', ...configuracao });
  renderizarApp('/', { repositorios: repos });
  return waitFor(() => {
    const achado = document.querySelector<HTMLElement>('footer[aria-label="Contatos do buffet"]');
    if (!achado) throw new Error('sem rodapé');
    return achado;
  });
}

describe('rodapé da vitrine', () => {
  it('é uma faixa de ponta a ponta, fora da largura do conteúdo, com o fundo do tema e a borda de cima', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    expect(rodape.closest('main')).toBeNull();
    expect(rodape).toHaveClass('bg-card', 'border-t');
    expect(rodape.className).not.toMatch(/#|\[(rgb|hsl)/);
  });

  it('mostra o logo, o nome, a frase, as formas de receber e a linha do ano', async () => {
    const rodape = await lojaCom(
      { nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua A, 1' },
      { logo: PNG, fraseDaVitrine: 'Encomendas de Natal' },
    );
    expect(rodape.querySelector('img[src*="/api/logo-do-buffet?v="]')).not.toBeNull();
    expect(within(rodape).getByText('Buffet da Dona')).toBeInTheDocument();
    expect(within(rodape).getByText('Encomendas de Natal')).toBeInTheDocument();
    expect(within(rodape).getByText('Entrega')).toBeInTheDocument();
    expect(within(rodape).getByText('Retirada')).toBeInTheDocument();
    expect(within(rodape).getByText(`© ${new Date().getFullYear()} Buffet da Dona. Todos os direitos reservados.`)).toBeInTheDocument();
  });

  it('sem endereço de retirada, só a Entrega; sem frase da vitrine, o texto de sempre', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: '' });
    expect(within(rodape).getByText('Entrega')).toBeInTheDocument();
    expect(within(rodape).queryByText('Retirada')).toBeNull();
    expect(rodape.querySelector('[data-frase-do-rodape]')).toHaveTextContent('Faça a sua encomenda com a gente!');
  });

  it('sem nenhum contato preenchido, o rodapé continua: logo, nome e a linha do ano', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', whatsapp: '', contatoPublico: {} });
    expect(rodape.querySelector('img[data-logo-do-sistema]')).not.toBeNull();
    expect(within(rodape).getByText('Buffet da Dona')).toBeInTheDocument();
    expect(rodape.querySelectorAll('[data-item-do-rodape]')).toHaveLength(0);
    expect(within(rodape).getByText(/^© \d{4} Buffet da Dona\. Todos os direitos reservados\.$/)).toBeInTheDocument();
  });

  it('sem nome cadastrado, usa o nome do endereço da loja com iniciais maiúsculas', async () => {
    window.history.replaceState(null, '', '/meu-buffet');
    try {
      const rodape = await lojaCom({ nomeDoBuffet: '' });
      expect(within(rodape).getByText('Meu Buffet')).toBeInTheDocument();
      expect(within(rodape).getByText(`© ${new Date().getFullYear()} Meu Buffet. Todos os direitos reservados.`)).toBeInTheDocument();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('mostra o e-mail e o endereço do contato público', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9', contatoPublico: { email: 'oi@dona.com', endereco: 'Rua Pública, 5' } });
    expect(within(rodape).getByRole('link', { name: 'E-mail: oi@dona.com' })).toHaveAttribute('href', 'mailto:oi@dona.com');
    expect(within(rodape).getByRole('link', { name: 'Endereço: Rua Pública, 5' })).toBeInTheDocument();
    expect(within(rodape).queryByText('Rua Retirada, 9')).toBeNull();
  });

  it('sem endereço no contato público, usa o endereço de retirada, com o link do mapa', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9', contatoPublico: { email: 'oi@dona.com' } });
    const link = within(rodape).getByRole('link', { name: 'Endereço: Rua Retirada, 9' });
    expect(link).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Rua%20Retirada%2C%209');
  });

  it('põe o endereço no bloco da esquerda, embaixo de Entrega e Retirada, sem o grupo Endereço', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9', contatoPublico: { email: 'oi@dona.com' } });
    const esquerda = within(rodape).getByText('Buffet da Dona').parentElement as HTMLElement;
    const endereco = within(esquerda).getByRole('link', { name: 'Endereço: Rua Retirada, 9' });
    const retirada = within(esquerda).getByText('Retirada');
    expect(retirada.compareDocumentPosition(endereco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(rodape).queryByRole('region', { name: 'Endereço' })).toBeNull();
    expect(within(rodape).getByRole('region', { name: 'Fale conosco' })).toBeInTheDocument();
  });

  it('os direitos reservados ficam centralizados, bem embaixo, depois de tudo', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9' });
    const direitos = within(rodape).getByText(`© ${new Date().getFullYear()} Buffet da Dona. Todos os direitos reservados.`);
    expect(direitos).toHaveClass('text-center', 'bg-muted');
    expect(rodape.lastElementChild).toBe(direitos);
  });

  it('não tem texto de taxa de entrega, cupom nem horário', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    expect(rodape.textContent).not.toMatch(/taxa|cupom|hor[aá]rio/i);
  });
});

describe('rodapé novo (05/11/2026)', () => {
  const REDES = { instagram: '@dona', facebook: 'donabuffet', tiktok: '@dona', site: 'dona.com.br', email: 'oi@dona.com', telefone: '(11) 3333-4444' };

  it('a coluna "Fale conosco" traz WhatsApp, telefone, e-mail e Instagram, com o título no estilo de sobretítulo', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true, contatoPublico: REDES });
    const coluna = within(rodape).getByRole('region', { name: 'Fale conosco' });
    expect(within(coluna).getByRole('heading', { name: 'Fale conosco' })).toHaveClass('sobretitulo');
    const itens = [...coluna.querySelectorAll('[data-item-do-rodape]')].map((a) => a.getAttribute('data-item-do-rodape'));
    expect(itens).toEqual(['whatsapp', 'telefone', 'email', 'instagram']);
    expect(within(coluna).getByRole('link', { name: 'Instagram: @dona' })).toHaveAttribute('href', 'https://www.instagram.com/dona/');
    expect(coluna).toHaveClass('lg:border-l');
  });

  it('outro buffet: nada de Facebook, TikTok nem Site, mesmo gravados', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true, contatoPublico: REDES });
    expect(within(rodape).queryByRole('link', { name: /^(Facebook|TikTok|Site):/ })).toBeNull();
    expect(rodape.querySelector('[data-item-do-rodape="facebook"], [data-item-do-rodape="tiktok"], [data-item-do-rodape="site"]')).toBeNull();
  });

  it('Regra 3 (sem o aviso de outro buffet): o layout novo, com Facebook, TikTok e Site na coluna', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Regra 3', contatoPublico: REDES });
    const coluna = within(rodape).getByRole('region', { name: 'Fale conosco' });
    const itens = [...coluna.querySelectorAll('[data-item-do-rodape]')].map((a) => a.getAttribute('data-item-do-rodape'));
    expect(itens).toEqual(['whatsapp', 'telefone', 'email', 'instagram', 'facebook', 'tiktok', 'site']);
    expect(within(rodape).getByText(`© ${new Date().getFullYear()} Regra 3. Todos os direitos reservados.`)).toBeInTheDocument();
  });

  it('o © fica numa faixa inteira mais escura (bg-muted), centralizada, com o nome e os direitos', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true });
    const direitos = within(rodape).getByText(`© ${new Date().getFullYear()} Buffet da Dona. Todos os direitos reservados.`);
    expect(direitos).toHaveClass('bg-muted', 'text-center');
    expect(direitos.parentElement).toBe(rodape);
  });

  it('sem nenhum contato, não há coluna "Fale conosco" nem linha vertical', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true, whatsapp: '', contatoPublico: { facebook: 'donabuffet' } });
    expect(within(rodape).queryByRole('region', { name: 'Fale conosco' })).toBeNull();
    expect(rodape.querySelector('[data-coluna-fale-conosco]')).toBeNull();
    expect(rodape.querySelector('[data-frase-do-rodape]')).toHaveTextContent('Faça a sua encomenda com a gente!');
  });

  it('a frase da vitrine, quando preenchida, vale no lugar do texto de sempre', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true }, { fraseDaVitrine: 'Doces de Natal' });
    expect(rodape.querySelector('[data-frase-do-rodape]')).toHaveTextContent('Doces de Natal');
    expect(rodape.textContent).not.toContain('Faça a sua encomenda');
  });
});
