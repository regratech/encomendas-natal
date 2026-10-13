import { strToU8, zipSync } from 'fflate';

type Valor = string | number | null;

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const letra = (i: number) => String.fromCharCode(65 + i);

/**
 * Um arquivo .xlsx de verdade (o mínimo do formato), para os testes da importação: cada aba com as suas linhas de
 * textos e números.
 */
export function criarXlsx(abas: { nome: string; linhas: Valor[][] }[], nomeDoArquivo = 'lista.xlsx'): File {
  const textos: string[] = [];
  const indiceDoTexto = (t: string) => (textos.includes(t) ? textos.indexOf(t) : textos.push(t) - 1);
  const folhas = abas.map(
    (a) =>
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${a.linhas
        .map(
          (linha, l) =>
            `<row r="${l + 1}">${linha
              .map((v, c) =>
                v === null ? '' : typeof v === 'number' ? `<c r="${letra(c)}${l + 1}"><v>${v}</v></c>` : `<c r="${letra(c)}${l + 1}" t="s"><v>${indiceDoTexto(v)}</v></c>`,
              )
              .join('')}</row>`,
        )
        .join('')}</sheetData></worksheet>`,
  );
  const arquivos: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${abas
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${abas
      .map((a, i) => `<sheet name="${escapar(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId${abas.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs count="1"><xf numFmtId="0"/></cellXfs></styleSheet>`,
  };
  folhas.forEach((xml, i) => (arquivos[`xl/worksheets/sheet${i + 1}.xml`] = xml));
  arquivos['xl/sharedStrings.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${textos
    .map((t) => `<si><t>${escapar(t)}</t></si>`)
    .join('')}</sst>`;
  const zip = zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, xml]) => [nome, strToU8(xml)])));
  return new File([zip], nomeDoArquivo, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
