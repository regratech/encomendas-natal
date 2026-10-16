import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CamposDoEndereco } from '@/cliente/campos-do-endereco';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useRepositorios } from '@/dados/contexto';
import { ENDERECO_VAZIO, type Endereco } from '@/dominio/contas';
import { lerNumero } from '@/dominio/dinheiro';
import { errosDaConfiguracaoDoFrete, NOME_DO_VEICULO_DO_FRETE, REGRA_PADRAO_DO_FRETE, type ConfiguracaoDoFrete, type VeiculoDoFrete } from '@/dominio/frete';
import { CorpoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from './secao-de-configuracao';

/** Os campos de número, como estão digitados. Vazio no Valor Mínimo e no Limite = sem mínimo, sem limite. */
type Textos = Record<'taxaDeSaida' | 'kmIncluidos' | 'valorPorKm' | 'valorMinimo' | 'limiteKm' | 'arredondarPara' | 'multiplicadorDoCarro', string>;

const emTexto = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
const textosDe = (c: ConfiguracaoDoFrete): Textos => ({
  taxaDeSaida: emTexto(c.taxaDeSaida),
  kmIncluidos: emTexto(c.kmIncluidos),
  valorPorKm: emTexto(c.valorPorKm),
  valorMinimo: emTexto(c.valorMinimo),
  limiteKm: emTexto(c.limiteKm),
  arredondarPara: emTexto(c.arredondarPara),
  multiplicadorDoCarro: emTexto(c.multiplicadorDoCarro),
});

/**
 * Configurações › Frete (15/10/2026): a conta do frete pela distância (só a ida, medida pelo mapa) e de onde saem as
 * entregas. Os valores de fábrica e de onde vieram estão em `docs/frete.md`; a dona muda aqui, sem mexer no código.
 * Mudar a conta não mexe no frete dos pedidos que já existem (cada pedido guarda o seu).
 */
export function SecaoFrete() {
  const { frete } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useQuery({ queryKey: ['configuracao-do-frete'], queryFn: () => frete.obter() });
  const id = useId();
  const [ligado, setLigado] = useState(false);
  const [textos, setTextos] = useState<Textos>(() => textosDe(REGRA_PADRAO_DO_FRETE));
  const [veiculo, setVeiculo] = useState<VeiculoDoFrete>(REGRA_PADRAO_DO_FRETE.veiculo);
  const [saida, setSaida] = useState<Endereco>(ENDERECO_VAZIO);
  // o endereço de saída só abre quando as entregas saem de outro lugar (fechado, valem as da retirada)
  const [outraSaida, setOutraSaida] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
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
    setLigado(atual.data.calcularPorDistancia);
    setTextos(textosDe(atual.data));
    setVeiculo(atual.data.veiculo);
    setSaida(atual.data.saida ?? ENDERECO_VAZIO);
    setOutraSaida(!!atual.data.saida);
  }, [atual.data]);

  const mudar = (campo: keyof Textos) => (texto: string) => {
    setTextos((t) => ({ ...t, [campo]: texto.replace(/[^\d.,]/g, '').slice(0, 8) }));
    setSalvo(false);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    const numero = (t: string) => lerNumero(t) ?? NaN;
    const opcional = (t: string) => (t.trim() ? numero(t) : null);
    const c: ConfiguracaoDoFrete = {
      calcularPorDistancia: ligado,
      taxaDeSaida: numero(textos.taxaDeSaida),
      kmIncluidos: numero(textos.kmIncluidos),
      valorPorKm: numero(textos.valorPorKm),
      valorMinimo: opcional(textos.valorMinimo),
      limiteKm: opcional(textos.limiteKm),
      arredondarPara: textos.arredondarPara.trim() ? numero(textos.arredondarPara) : 0,
      veiculo,
      multiplicadorDoCarro: numero(textos.multiplicadorDoCarro),
      ...(outraSaida && { saida: Object.fromEntries(Object.entries(saida).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as Endereco }),
    };
    const problemas = errosDaConfiguracaoDoFrete(c);
    setErros(problemas);
    if (!problemas.length) salvar.mutate(c);
  }

  const campo = (chave: keyof Textos, rotulo: string, placeholder?: string) => (
    <Campo rotulo={rotulo} inputMode="decimal" className="numeros" placeholder={placeholder} value={textos[chave]} onChange={(e) => mudar(chave)(e.target.value)} />
  );

  return (
    <SecaoDeConfiguracao
      titulo="Frete"
      icone={Truck}
      descricao="A Conta do Frete pela Distância de Ida, Medida pelo Mapa. Mudar Aqui Não Muda o Frete dos Pedidos Já Feitos."
    >
      {(idDoTitulo) => (
        <form onSubmit={enviar} noValidate aria-labelledby={idDoTitulo}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <div className="sm:col-span-2">
              <CaixaDeSelecao
                rotulo="Calcular Frete por Distância"
                classeDoContorno="w-fit items-center gap-3 font-medium"
                checked={ligado}
                onChange={(e) => {
                  setLigado(e.target.checked);
                  setSalvo(false);
                }}
              />
              <p className="mt-1 text-[13px] text-muted-foreground">Desligado: o Cliente Vê "Frete a Combinar" e o Buffet Combina o Frete pelo WhatsApp ao Fechar o Pedido. Nada É Somado ao Total.</p>
            </div>
            {campo('taxaDeSaida', 'Taxa de Saída (R$)')}
            {campo('kmIncluidos', 'Km Incluídos na Taxa de Saída')}
            {campo('valorPorKm', 'Valor por Km Adicional (R$)')}
            {campo('valorMinimo', 'Valor Mínimo (R$)', 'Sem Mínimo')}
            {campo('limiteKm', 'Limite de Distância (km)', 'Sem Limite')}
            {campo('arredondarPara', 'Arredondar para Cima a Cada (R$)')}
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-veiculo`}>Veículo das Entregas</Label>
              <Seletor
                id={`${id}-veiculo`}
                value={veiculo}
                onChange={(e) => {
                  setVeiculo(e.target.value as VeiculoDoFrete);
                  setSalvo(false);
                }}
              >
                {(['moto', 'carro'] as const).map((v) => (
                  <option key={v} value={v}>
                    {NOME_DO_VEICULO_DO_FRETE[v]}
                  </option>
                ))}
              </Seletor>
            </div>
            {campo('multiplicadorDoCarro', 'Multiplicador do Carro')}
            <div className="grid gap-4 border-t border-border/70 pt-4 sm:col-span-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <h3 className="sobretitulo">Endereço de Saída das Entregas</h3>
                <CaixaDeSelecao
                  rotulo="As Entregas Saem de Outro Endereço"
                  classeDoContorno="mt-2 w-fit items-center gap-3 font-medium"
                  checked={outraSaida}
                  onChange={(e) => {
                    setOutraSaida(e.target.checked);
                    setSalvo(false);
                  }}
                />
                <p className="mt-1 text-[13px] text-muted-foreground">Desmarcado: as Entregas Saem do Endereço de Retirada.</p>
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
                  avisoDeCepNaoEncontrado="CEP Não Encontrado."
                />
              )}
            </div>
            {erros.length > 0 && (
              <Alerta className="mb-0 sm:col-span-2">
                {erros.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </Alerta>
            )}
            {salvar.isError && <Alerta className="mb-0 sm:col-span-2">Não Foi Possível Salvar.</Alerta>}
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar Frete" salvo={salvo} desabilitado={salvar.isPending || atual.isLoading} />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
