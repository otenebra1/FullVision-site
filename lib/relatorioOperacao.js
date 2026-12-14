// lib/relatorioOperacao.js
// Contas do Relatório de operação (tela /relatorio-operacao): totais por dia e do período.
import { splitServicos, osCodigo } from './osConstants';

// Serviços de uma OS com quantidade. Usa os itens gravados (têm quantidade);
// OS antigas sem itens usam a lista de texto "servico_realizado" (1 de cada).
export function servicosDaOs(os) {
  if (os.itens && os.itens.length) {
    const soma = {};
    os.itens.forEach(i => {
      const nome = String(i.servico_nome || '').trim().toUpperCase();
      if (nome) soma[nome] = (soma[nome] || 0) + (Number(i.quantidade) || 1);
    });
    return Object.entries(soma).map(([nome, quantidade]) => ({ nome, quantidade }));
  }
  return splitServicos(os.servico_realizado).map(nome => ({ nome: nome.toUpperCase(), quantidade: 1 }));
}

const contarEm = (mapa, chave, n = 1) => { mapa[chave] = (mapa[chave] || 0) + n; };
const ordenarContagem = (mapa) => Object.entries(mapa).map(([nome, quantidade]) => ({ nome, quantidade }))
  .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR'));

// Resumo de um conjunto de OS (um dia ou o período todo)
export function resumir(ordens) {
  const servicos = {};
  const tecnicos = {};
  const clientes = {};
  const placas = new Set();
  let finalizadas = 0;
  let abertas = 0;
  let km = 0;
  let instalados = 0;
  let retirados = 0;
  let fotos = 0;
  let faturamento = 0;
  let custo = 0;
  ordens.forEach(o => {
    if (o.status === 'aberta') abertas += 1; else finalizadas += 1;
    if (o.placa) placas.add(String(o.placa).toUpperCase());
    servicosDaOs(o).forEach(s => contarEm(servicos, s.nome, s.quantidade));
    contarEm(tecnicos, o.tecnico_nome || 'Sem técnico');
    contarEm(clientes, o.empresa_nome || 'Sem cliente');
    km += Number(o.km_percorrido) || 0;
    if (o.rastreador_instalado) instalados += 1;
    if (o.rastreador_retirado) retirados += 1;
    fotos += Number(o.fotos) || 0;
    faturamento += Number(o.faturamento_cliente) || 0;
    custo += Number(o.custo_tecnico) || 0;
  });
  return {
    total: ordens.length,
    finalizadas,
    abertas,
    placas: placas.size,
    km,
    instalados,
    retirados,
    fotos,
    faturamento,
    custo,
    servicos: ordenarContagem(servicos),
    totalServicos: Object.values(servicos).reduce((a, b) => a + b, 0),
    tecnicos: ordenarContagem(tecnicos),
    clientes: ordenarContagem(clientes),
  };
}

// OS agrupadas por dia (em ordem), cada dia com o seu resumo
export function porDia(ordens) {
  const grupos = new Map();
  ordens.forEach(o => {
    const dia = String(o.data || '').slice(0, 10);
    if (!grupos.has(dia)) grupos.set(dia, []);
    grupos.get(dia).push(o);
  });
  return [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, lista]) => ({ dia, ordens: lista, resumo: resumir(lista) }));
}

// Datas
export const hojeISO = () => new Date().toLocaleDateString('en-CA');
export const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
};
export const dataBR = (iso) => {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
export const diaSemana = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' });
export const horaBR = (ts) => (ts ? new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

// Texto do período para o cabeçalho do relatório
export function descreverPeriodo({ modo, de, ate, dias }) {
  if (modo === 'dias') {
    const ordenados = [...dias].sort();
    if (!ordenados.length) return '';
    return `${ordenados.length} ${ordenados.length === 1 ? 'dia' : 'dias'}: ${ordenados.map(dataBR).join(', ')}`;
  }
  if (de === ate) return dataBR(de);
  return `${dataBR(de)} a ${dataBR(ate)}`;
}

// Planilha CSV (abre no Excel): uma linha por OS
export function gerarCsv(ordens, mostraValores) {
  const cab = ['Data', 'OS', 'Status', 'Cliente', 'Placa', 'Modelo', 'Técnico', 'Serviços', 'Serial instalado', 'Serial retirado', 'Local', 'KM', 'Observações'];
  if (mostraValores) cab.push('Cobrado do cliente', 'Pago ao técnico');
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = (n) => (n == null || n === '' ? '' : String(Number(n) || 0).replace('.', ','));
  const linhas = ordens.map(o => {
    const l = [
      dataBR(o.data), osCodigo(o.id), o.status === 'aberta' ? 'Aberta' : 'Finalizada', o.empresa_nome, o.placa, o.modelo, o.tecnico_nome,
      servicosDaOs(o).map(s => (s.quantidade > 1 ? `${s.nome} (${s.quantidade}x)` : s.nome)).join(' + '),
      o.rastreador_instalado?.serial, o.rastreador_retirado?.serial, o.local_instalacao, num(o.km_percorrido), o.observacoes,
    ];
    if (mostraValores) l.push(num(o.faturamento_cliente), num(o.custo_tecnico));
    return l.map(esc).join(';');
  });
  // BOM para o Excel reconhecer os acentos
  return '﻿' + [cab.join(';'), ...linhas].join('\r\n');
}

// ---------- Versão para o cliente ----------
// Só placas e serviços: sem técnico, sem valores, sem seriais. OS abertas ficam de fora.
export function porPlaca(ordens) {
  const mapa = new Map();
  ordens.filter(o => o.status !== 'aberta').forEach(o => {
    const placa = String(o.placa || 'Sem placa').toUpperCase();
    if (!mapa.has(placa)) mapa.set(placa, { placa, modelo: o.modelo || null, dias: new Set(), servicos: {} });
    const p = mapa.get(placa);
    if (!p.modelo && o.modelo) p.modelo = o.modelo;
    if (o.data) p.dias.add(String(o.data).slice(0, 10));
    servicosDaOs(o).forEach(s => contarEm(p.servicos, s.nome, s.quantidade));
  });
  return [...mapa.values()]
    .map(p => ({ ...p, dias: [...p.dias].sort(), servicos: ordenarContagem(p.servicos) }))
    .sort((a, b) => (a.dias[0] || '').localeCompare(b.dias[0] || '') || a.placa.localeCompare(b.placa, 'pt-BR'));
}

export function gerarCsvCliente(ordens) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const linhas = porPlaca(ordens).map(p => [
    p.placa, p.modelo, p.dias.map(dataBR).join(', '),
    p.servicos.map(s => (s.quantidade > 1 ? `${s.nome} (${s.quantidade}x)` : s.nome)).join(' + '),
  ].map(esc).join(';'));
  return '﻿' + [['Placa', 'Modelo', 'Data', 'Serviços'].join(';'), ...linhas].join('\r\n');
}
