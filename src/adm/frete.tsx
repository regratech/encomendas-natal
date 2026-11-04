import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CamposDoEndereco } from '@/cliente/campos-do-endereco';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ENDERECO_VAZIO, formatarEndereco, type Endereco } from '@/dominio/contas';
import { lerNumero } from '@/dominio/dinheiro';
import {
  enderecoCompletoParaOFrete,
  errosDaConfiguracaoDoFrete,
  NOME_DO_VEICULO_DO_FRETE,
  REGRA_PADRAO_DO_FRETE,
  type ConfiguracaoDoFrete,
  type ModoDoFrete,
} from '@/dominio/frete';
import { cn } from '@/lib/utils';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao-de-configuracao';

const emTexto = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

/** A tabela do sistema, só para leitura: os mesmos rótulos de antes, com os valores de `REGRA_PADRAO_DO_FRETE`. */
const TABELA_DO_SISTEMA: [rotulo: string, valor: string][] = [
  ['Taxa de saída (R$)', emTexto(REGRA_PADRAO_DO_FRETE.taxaDeSaida)],
  ['Km incluídos na taxa de saída', emTexto(REGRA_PADRAO_DO_FRETE.kmIncluidos)],
  ['Valor por km adicional (R$)', emTexto(REGRA_PADRAO_DO_FRETE.valorPorKm)],
  ['Valor mínimo (R$)', emTexto(REGRA_PADRAO_DO_FRETE.valorMinimo)],
  ['Limite de distância (km)', emTexto(REGRA_PADRAO_DO_FRETE.limiteKm)],
  ['Arredondar para cima a cada (R$)', emTexto(REGRA_PADRAO_DO_FRETE.arredondarPara)],
  ['Veículo das entregas', NOME_DO_VEICULO_DO_FRETE[REGRA_PADRAO_DO_FRETE.veiculo]],
  ['Multiplicador do carro', emTexto(REGRA_PADRAO_DO_FRETE.multiplicadorDoCarro)],
];

const MODOS: [ModoDoFrete, string][] = [
  ['sistema', 'Frete do sistema (pela distância)'],
  ['proprio', 'Frete próprio (valor fixo)'],
];

/**
 * Configurações › Frete. Desde 04/11/2026 (pedido da dona): o frete do sistema, com a tabela travada (a mesma para todos
 * os buffets, `REGRA_PADRAO_DO_FRETE`), o liga/desliga e de onde saem as entregas; ou o frete próprio, um valor fixo para
 * qualquer entrega (sem medir a distância, o endereço de saída não entra na conta). Mudar não mexe no frete dos pedidos
 * que já existem (cada pedido guarda o seu).
 */
export function SecaoFrete() {
  const { frete } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useQuery({ queryKey: ['configuracao-do-frete'], queryFn: () => frete.obter() });
  const configuracao = useConfiguracao();
  const id = useId();
  const [modo, setModo] = useState<ModoDoFrete>(REGRA_PADRAO_DO_FRETE.modo);
  const [ligado, setLigado] = useState(REGRA_PADRAO_DO_FRETE.calcularPorDistancia);
  const [valorProprio, setValorProprio] = useState('');
  const [saida, setSaida] = useState<Endereco>(ENDERECO_VAZIO);
  // o endereço de saída só abre quando as entregas saem de outro lugar (fechado, valem as da retirada)
  const [outraSaida, setOutraSaida] = useState(false);
  const [erroDoValor, setErroDoValor] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const salvar = useMutation({
    mutationFn: (c: ConfiguracaoDoFrete) => frete.salvar(c),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['configuracao-do-frete'] });
      void consultas.invalidateQueries({ queryKey: ['frete'] });
      void consultas.invalidateQueries({ queryKey: ['frete-ligado'] });
    },
  });

  // os campos vêm do que está guardado uma vez só
  const carregado = useRef(false);
  useEffect(() => {
    if (!atual.data || carregado.current) return;
    carregado.current = true;
    setModo(atual.data.modo);
    setLigado(atual.data.calcularPorDistancia);
    setValorProprio(emTexto(atual.data.valorProprio));
    setSaida(atual.data.saida ?? ENDERECO_VAZIO);
    setOutraSaida(!!atual.data.saida);
  }, [atual.data]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const valor = lerNumero(valorProprio);
    const c: ConfiguracaoDoFrete = {
      ...REGRA_PADRAO_DO_FRETE,
      modo,
      calcularPorDistancia: ligado,
      // no frete do sistema, o valor fixo só vai quando é válido (fica guardado para quando voltar ao próprio)
      ...(modo === 'proprio' ? { valorProprio: valor ?? Number.NaN } : valor !== null && valor > 0 && { valorProprio: valor }),
      ...(outraSaida && { saida: Object.fromEntries(Object.entries(saida).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as Endereco }),
    };
    const [problema] = errosDaConfiguracaoDoFrete(c);
    setErroDoValor(problema);
    if (!problema) salvar.mutate(c);
  }

  // de onde saem as entregas: o outro endereço (completo) ou o de retirada (Configurações › Retirada)
  const retirada = configuracao.data?.retirada;
  const retiradaEmUmaLinha = retirada ? formatarEndereco(retirada).replace('\n', ' · ') : '';
  // só decide com as duas configurações carregadas (antes disso o aviso piscaria na tela)
  const semEnderecoDeSaida = !!configuracao.data && !!atual.data && !(outraSaida && enderecoCompletoParaOFrete(saida)) && !enderecoCompletoParaOFrete(retirada);

  return (
    <SecaoDeConfiguracao titulo="Frete" icone={Truck}>
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div role="radiogroup" aria-labelledby={idDoTitulo} className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
              {MODOS.map(([m, rotulo]) => (
                <label
                  key={m}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-md border bg-card px-3 py-2.5 transition-colors',
                    modo === m ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-modo`}
                    className="h-4 w-4 shrink-0 accent-primary"
                    checked={modo === m}
                    onChange={() => {
                      setModo(m);
                      setErroDoValor(undefined);
                      setSalvo(false);
                    }}
                  />
                  <span className="text-[15px] font-semibold leading-snug">{rotulo}</span>
                </label>
              ))}
            </div>
            {modo === 'proprio' ? (
              <Campo
                rotulo="Valor do frete"
                inputMode="decimal"
                className="numeros"
                value={valorProprio}
                erro={erroDoValor}
                onChange={(e) => {
                  setValorProprio(e.target.value.replace(/[^\d.,]/g, '').slice(0, 8));
                  setErroDoValor(undefined);
                  setSalvo(false);
                }}
              />
            ) : (
              <>
                <div className="sm:col-span-2">
                  <CaixaDeSelecao
                    rotulo="Calcular frete por distância"
                    classeDoContorno="w-fit items-center gap-3 font-medium"
                    checked={ligado}
                    onChange={(e) => {
                      setLigado(e.target.checked);
                      setSalvo(false);
                    }}
                  />
                  <p className="mt-1 text-[13px] text-muted-foreground">Desligado: o cliente vê "Frete a combinar" e o buffet combina o frete pelo WhatsApp ao fechar o pedido. Nada é somado ao total.</p>
                </div>
                <p className="text-[13px] text-muted-foreground sm:col-span-2">A tabela do sistema é a mesma para todos os buffets e não pode ser alterada.</p>
                {TABELA_DO_SISTEMA.map(([rotulo, valor]) => (
                  <Campo key={rotulo} rotulo={rotulo} className="numeros" value={valor} readOnly />
                ))}
                <div className="grid gap-4 border-t border-border/70 pt-4 sm:col-span-2 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <h3 className="sobretitulo">Endereço de saída das entregas</h3>
                    {!outraSaida && retiradaEmUmaLinha && (
                      <p className="mt-2 text-sm">
                        {retiradaEmUmaLinha}{' '}
                        <Link to={{ search: '?aba=retirada' }} className="font-medium text-primary-forte underline-offset-4 hover:underline">
                          {/* padrão-dos-textos: manter (nome de tela) */}
                          Editar em Retirada
                        </Link>
                      </p>
                    )}
                    {semEnderecoDeSaida && (
                      <Alerta tipo="aviso" className="mb-0 mt-2">
                        Sem endereço de saída, o frete fica a combinar
                      </Alerta>
                    )}
                    <CaixaDeSelecao
                      rotulo="As entregas saem de outro endereço"
                      classeDoContorno="mt-2 w-fit items-center gap-3 font-medium"
                      checked={outraSaida}
                      onChange={(e) => {
                        setOutraSaida(e.target.checked);
                        setSalvo(false);
                      }}
                    />
                    <p className="mt-1 text-[13px] text-muted-foreground">Desmarcado: as entregas saem do endereço de retirada.</p>
                  </div>
                  {outraSaida && (
                    <CamposDoEndereco
                      valor={saida}
                      aoMudar={(novo) => {
                        setSaida(novo);
                        setSalvo(false);
                      }}
                      erros={{}}
                      manterDigitado
                      avisoDeCepNaoEncontrado="CEP não encontrado."
                    />
                  )}
                </div>
              </>
            )}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não foi possível salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar frete" salvo={salvo} desabilitado={salvar.isPending || atual.isLoading} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
