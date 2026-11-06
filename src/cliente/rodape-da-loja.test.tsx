import userEvent from '@testing-library/user-event';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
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

  it('põe o endereço no bloco da esquerda, embaixo da frase, sem o grupo Endereço (Entrega e Retirada ficam no Atendimento)', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9', contatoPublico: { email: 'oi@dona.com' } });
    const esquerda = within(rodape).getByText('Buffet da Dona').parentElement as HTMLElement;
    const endereco = within(esquerda).getByRole('link', { name: 'Endereço: Rua Retirada, 9' });
    const frase = esquerda.querySelector('[data-frase-do-rodape]')!;
    expect(frase.compareDocumentPosition(endereco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(rodape).queryByRole('region', { name: 'Endereço' })).toBeNull();
    expect(within(rodape).getByRole('region', { name: 'Fale conosco' })).toBeInTheDocument();
  });

  it('os direitos reservados ficam centralizados, bem embaixo, depois de tudo', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua Retirada, 9' });
    const direitos = within(rodape).getByText(`© ${new Date().getFullYear()} Buffet da Dona. Todos os direitos reservados.`);
    expect(direitos.parentElement).toHaveClass('text-center', 'bg-muted');
    expect(rodape.lastElementChild).toBe(direitos.parentElement);
  });

  it('não tem texto de taxa de entrega, cupom nem horário', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    expect(rodape.textContent).not.toMatch(/taxa|cupom|hor[aá]rio/i);
  });
});

describe('rodapé novo (05/11/2026)', () => {
  // Facebook, TikTok e Site saíram em 06/11/2026: gravados antes, não aparecem
  const REDES = {
    instagram: '@dona',
    facebook: 'donabuffet',
    tiktok: '@dona',
    site: 'dona.com.br',
    email: 'oi@dona.com',
    telefone: '(11) 3333-4444',
    links: [
      { nome: 'Cardápio de Natal', endereco: 'dona.com.br/natal' },
      { nome: 'Blog', endereco: 'https://blog.dona.com.br' },
    ],
  };

  it('a coluna "Fale conosco" traz WhatsApp, telefone, e-mail, Instagram e os links próprios, com o título no estilo de sobretítulo', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true, contatoPublico: REDES });
    const coluna = within(rodape).getByRole('region', { name: 'Fale conosco' });
    expect(within(coluna).getByRole('heading', { name: 'Fale conosco' })).toHaveClass('sobretitulo');
    const itens = [...coluna.querySelectorAll('[data-item-do-rodape]')].map((a) => a.getAttribute('data-item-do-rodape'));
    expect(itens).toEqual(['whatsapp', 'telefone', 'email', 'instagram', 'link', 'link']);
    expect(within(coluna).getByRole('link', { name: 'Instagram: @dona' })).toHaveAttribute('href', 'https://instagram.com/dona');
    const natal = within(coluna).getByRole('link', { name: 'Cardápio de Natal' });
    expect(natal).toHaveAttribute('href', 'https://dona.com.br/natal');
    expect(natal).toHaveAttribute('target', '_blank');
    expect(within(coluna).getByRole('link', { name: 'Blog' })).toHaveAttribute('href', 'https://blog.dona.com.br');
    expect(coluna).toHaveClass('lg:border-l');
  });

  it('nada de Facebook, TikTok nem Site, mesmo gravados (outro buffet e Regra 3)', async () => {
    for (const config of [{ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true }, { nomeDoBuffet: 'Regra 3' }]) {
      const rodape = await lojaCom({ ...config, contatoPublico: REDES });
      expect(within(rodape).queryByRole('link', { name: /^(Facebook|TikTok|Site):/ })).toBeNull();
      expect(rodape.querySelector('[data-item-do-rodape="facebook"], [data-item-do-rodape="tiktok"], [data-item-do-rodape="site"]')).toBeNull();
      cleanup();
      localStorage.clear();
    }
  });

  it('Regra 3 (sem o aviso de outro buffet): o layout novo, com os mesmos contatos', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Regra 3', contatoPublico: REDES });
    const coluna = within(rodape).getByRole('region', { name: 'Fale conosco' });
    const itens = [...coluna.querySelectorAll('[data-item-do-rodape]')].map((a) => a.getAttribute('data-item-do-rodape'));
    expect(itens).toEqual(['whatsapp', 'telefone', 'email', 'instagram', 'link', 'link']);
    expect(within(rodape).getByText(`© ${new Date().getFullYear()} Regra 3. Todos os direitos reservados.`)).toBeInTheDocument();
  });

  it('o © fica numa faixa inteira mais escura (bg-muted), centralizada, com o nome e os direitos', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', outroBuffet: true });
    const direitos = within(rodape).getByText(`© ${new Date().getFullYear()} Buffet da Dona. Todos os direitos reservados.`);
    expect(direitos.parentElement).toHaveClass('bg-muted', 'text-center');
    expect(direitos.parentElement!.parentElement).toBe(rodape);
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

describe('rodapé: margem e espaço de baixo (05/11/2026)', () => {
  it('o conteúdo usa o mesmo contêiner do <main> da loja (largura e margem), para a linha principal e para o ©', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    const main = document.querySelector('main')!;
    const classes = ['mx-auto', 'max-w-5xl', 'px-4', 'sm:px-6', 'xl:max-w-7xl'];
    expect(main).toHaveClass(...classes);
    expect(rodape.firstElementChild).toHaveClass(...classes);
    expect(within(rodape).getByText(/Todos os direitos reservados/)).toHaveClass(...classes);
  });

  it('a faixa do © tem espaço normal (py-4), sem o pb-28 de antes; sem itens na sacola, não sobra espaço embaixo', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    const faixa = rodape.lastElementChild as HTMLElement;
    expect(faixa).toHaveClass('bg-muted', 'py-4');
    expect(faixa.className).not.toContain('pb-28');
    const lugar = document.querySelector('[data-fundo-do-rodape]')!;
    expect(rodape.parentElement).toBe(lugar);
    expect(lugar).not.toHaveClass('pb-20');
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });

  it('com itens na sacola (barra na tela), o espaço da barra fica embaixo do rodapé', async () => {
    const u = userEvent.setup();
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona' });
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await u.click(within(cartao).getByRole('button', { name: /^Adicionar/ }));
    expect(await screen.findByRole('region', { name: 'Sacola' })).toBeInTheDocument();
    expect(rodape.parentElement).toHaveClass('pb-20');
    expect((rodape.lastElementChild as HTMLElement).className).not.toContain('pb-28');
  });
});

describe('rodapé: coluna Atendimento', () => {
  const SEMANA = (aberto: number[]) => ({
    intervaloMinutos: 30,
    dias: [0, 1, 2, 3, 4, 5, 6].map((i) => (aberto.includes(i) ? { aberto: true, inicio: '09:00', fim: '18:00' } : { aberto: false, inicio: '', fim: '' })),
  });

  it('fica entre a marca e o Fale conosco, com Entrega e Retirada, e eles saem da coluna da marca', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua A, 1', contatoPublico: { email: 'oi@dona.com' } });
    const coluna = within(rodape).getByRole('region', { name: 'Atendimento' });
    expect(within(coluna).getByRole('heading', { name: 'Atendimento' })).toHaveClass('sobretitulo');
    expect(within(coluna).getByText('Entrega')).toBeInTheDocument();
    expect(within(coluna).getByText('Retirada')).toBeInTheDocument();
    expect(coluna).toHaveClass('lg:border-l');
    const marca = within(rodape).getByText('Buffet da Dona').parentElement as HTMLElement;
    expect(within(marca).queryByText('Entrega')).toBeNull();
    expect(within(marca).queryByText('Retirada')).toBeNull();
    const fale = within(rodape).getByRole('region', { name: 'Fale conosco' });
    expect(coluna.compareDocumentPosition(fale) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(marca.compareDocumentPosition(coluna) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sem endereço de retirada, só a Entrega; sem horário configurado, nenhuma linha de horário', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: '' });
    const coluna = within(rodape).getByRole('region', { name: 'Atendimento' });
    expect(within(coluna).getByText('Entrega')).toBeInTheDocument();
    expect(within(coluna).queryByText('Retirada')).toBeNull();
    const comEndereco = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua A, 1' });
    expect(comEndereco.querySelector('[data-horario-de-retirada]')).toBeNull();
  });

  it('mostra o horário de retirada só quando configurado (dias abertos, "das 09:00 às 18:00" do editor)', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua A, 1', horarioDeRetirada: SEMANA([1, 6]) });
    const linhas = [...rodape.querySelectorAll('[data-horario-de-retirada]')].map((l) => l.textContent);
    expect(linhas).toEqual(['Segunda: 09:00 às 18:00', 'Sábado: 09:00 às 18:00']);
  });

  it('agrupa dias seguidos com o mesmo horário numa linha só', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', enderecoRetirada: 'Rua A, 1', horarioDeRetirada: SEMANA([1, 2, 3, 4, 5, 6, 0]) });
    const linhas = [...rodape.querySelectorAll('[data-horario-de-retirada]')].map((l) => l.textContent);
    expect(linhas).toEqual(['Segunda a domingo: 09:00 às 18:00']);
  });

  it('não mostra a chave PIX nem "Pagamento por PIX"', async () => {
    const rodape = await lojaCom({ nomeDoBuffet: 'Buffet da Dona', chavePix: 'pix@buffet.com' });
    expect(rodape.textContent).not.toMatch(/pix/i);
  });
});
