// /relatorio-operacao — Relatório de operação
// Escolhe o cliente e os dias da operação (um intervalo, ou dias soltos que se somam)
// e mostra quantas OS foram feitas e o que foi feito em cada uma, com totais por dia e do período.
// Imprime / salva em PDF pelo navegador e baixa planilha (CSV).
// Perfis: ADM vê valores em R$; funcionário vê tudo sem R$; técnico só as OS dele, sem R$.
// Os dados vêm de /api/relatorio-operacao, que filtra no servidor.
import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import {
  FaSpinner, FaArrowLeft, FaPrint, FaFileCsv, FaPlus, FaTimes, FaExclamationCircle, FaClipboardList,
} from 'react-icons/fa';
import { supabase } from '../lib/supabase';
import { osCodigo } from '../lib/osConstants';
import {
  resumir, porDia, servicosDaOs, hojeISO, somarDias, dataBR, diaSemana, horaBR, descreverPeriodo, gerarCsv,
  porPlaca, gerarCsvCliente,
} from '../lib/relatorioOperacao';

const reais = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const plural = (n, um, varios) => `${num(n)} ${Number(n) === 1 ? um : varios}`;
const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
const campo = 'bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500';
const botaoSec = 'inline-flex items-center gap-2 text-sm text-gray-300 hover:text-white border border-gray-800 hover:border-gray-700 rounded-lg px-3.5 py-2 transition-colors disabled:opacity-50';

async function chamarApi(params) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`/api/relatorio-operacao?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${session?.access_token || ''}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);
  return json;
}

const ATALHOS = [
  { label: 'Hoje', de: 0, ate: 0 },
  { label: 'Ontem', de: -1, ate: -1 },
  { label: 'Últimos 3 dias', de: -2, ate: 0 },
  { label: 'Últimos 7 dias', de: -6, ate: 0 },
  { label: 'Últimos 30 dias', de: -29, ate: 0 },
];

function Numero({ rotulo, valor, destaque }) {
  return (
    <div className="rel-caixa bg-gray-900/60 border border-gray-800 rounded-xl px-4 py-3">
      <div className="text-xs text-gray-500">{rotulo}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${destaque || 'text-white'}`}>{valor}</div>
    </div>
  );
}

function TabelaContagem({ titulo, linhas }) {
  if (!linhas.length) return null;
  return (
    <div className="rel-caixa rel-sem-quebra bg-gray-900/50 border border-gray-800 rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 text-sm font-semibold text-gray-200 border-b border-gray-800">{titulo}</div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-gray-800/70">
          {linhas.map(l => (
            <tr key={l.nome}>
              <td className="px-4 py-1.5 text-gray-300">{l.nome}</td>
              <td className="px-4 py-1.5 text-right tabular-nums text-white w-20">{num(l.quantidade)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Versão para mandar ao cliente: só placas e serviços (sem técnico, sem valores, sem seriais)
function VersaoCliente({ rel }) {
  const placas = porPlaca(rel.ordens);
  const feitas = rel.ordens.filter(o => o.status !== 'aberta');
  const r = resumir(feitas);
  const diasComOs = new Set(feitas.map(o => String(o.data).slice(0, 10))).size;
  if (!placas.length) {
    return <div className="text-center text-gray-400 py-16 border border-dashed border-gray-800 rounded-2xl">Nenhum serviço concluído nesse período.</div>;
  }
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Numero rotulo="Placas atendidas" valor={num(r.placas)} destaque="text-blue-400" />
        <Numero rotulo="Serviços realizados" valor={num(r.totalServicos)} />
        <Numero rotulo={diasComOs === 1 ? 'Dia de operação' : 'Dias de operação'} valor={num(diasComOs)} />
      </div>

      <TabelaContagem titulo="Serviços realizados" linhas={r.servicos} />

      <div className="space-y-3">
        <h3 className="text-lg font-semibold text-white">Placas atendidas</h3>
        <div className="overflow-x-auto rounded-xl border border-gray-800">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/80 border-b border-gray-800 text-gray-400 text-xs">
              <tr>
                <th className="text-left font-medium px-4 py-2 w-10">#</th>
                <th className="text-left font-medium px-4 py-2">Placa</th>
                <th className="text-left font-medium px-4 py-2">Data</th>
                <th className="text-left font-medium px-4 py-2">Serviços</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/70 align-top">
              {placas.map((p, i) => (
                <tr key={p.placa}>
                  <td className="px-4 py-2 text-gray-500 rel-muted tabular-nums">{i + 1}</td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    <div className="text-white font-medium">{p.placa}</div>
                    {p.modelo && <div className="text-xs text-gray-500 rel-muted">{p.modelo}</div>}
                  </td>
                  <td className="px-4 py-2 text-gray-300 tabular-nums whitespace-nowrap">{p.dias.map(dataBR).join(', ')}</td>
                  <td className="px-4 py-2 text-gray-200">
                    {p.servicos.map(s => <div key={s.nome}>{s.nome}{s.quantidade > 1 ? ` (${s.quantidade}x)` : ''}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="hidden rel-so-print pt-10 text-sm">
        <div className="grid grid-cols-2 gap-12">
          <div className="border-t border-gray-400 pt-2 text-center">Responsável Full Vision</div>
          <div className="border-t border-gray-400 pt-2 text-center">Responsável {rel.filtros.empresaId ? rel.filtros.empresa : 'do cliente'}</div>
        </div>
      </div>
    </>
  );
}

export default function RelatorioOperacao() {
  const router = useRouter();
  const [papel, setPapel] = useState(null);
  const [usuario, setUsuario] = useState('');
  const [opcoes, setOpcoes] = useState({ empresas: [], tecnicos: [] });
  const [erroOpcoes, setErroOpcoes] = useState('');

  // Filtros
  const [empresa, setEmpresa] = useState('');
  const [tecnico, setTecnico] = useState('');
  const [modo, setModo] = useState('intervalo'); // 'intervalo' | 'dias'
  const [de, setDe] = useState(() => somarDias(hojeISO(), -2));
  const [ate, setAte] = useState(() => hojeISO());
  const [dias, setDias] = useState([]);
  const [novoDia, setNovoDia] = useState(() => hojeISO());
  const [abertas, setAbertas] = useState(false);
  const [detalhes, setDetalhes] = useState(true);
  const [versao, setVersao] = useState('interna'); // 'interna' | 'cliente'

  // Resultado
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');
  const [rel, setRel] = useState(null); // { ordens, mostraValores, truncado, filtros }

  const ehTecnico = papel === 'tecnico';

  // Login e perfil
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) { router.replace('/area-cliente'); return; }
      const { data: profile } = await supabase.from('profiles').select('role, username').eq('id', session.user.id).single();
      if (!['admin', 'funcionario', 'tecnico'].includes(profile?.role)) { router.replace('/area-cliente'); return; }
      setUsuario(profile.username || session.user.email || '');
      setPapel(profile.role);
    })();
  }, [router]);

  // Listas dos filtros + filtros vindos do link (?empresa=&de=&ate=&dias=)
  useEffect(() => {
    if (!papel) return;
    chamarApi({ opcoes: 1 })
      .then(j => setOpcoes({ empresas: j.empresas || [], tecnicos: j.tecnicos || [] }))
      .catch(e => setErroOpcoes(e.message));
  }, [papel]);
  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.empresa) setEmpresa(String(q.empresa));
    if (q.tecnico) setTecnico(String(q.tecnico));
    if (q.dias) { setModo('dias'); setDias(String(q.dias).split(',').filter(Boolean)); }
    if (q.de) setDe(String(q.de));
    if (q.ate) setAte(String(q.ate));
  }, [router.isReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const nomeEmpresa = opcoes.empresas.find(e => String(e.id) === String(empresa))?.nome;
  const nomeTecnico = opcoes.tecnicos.find(t => String(t.id) === String(tecnico))?.nome;

  const adicionarDia = () => {
    if (!novoDia || dias.includes(novoDia)) return;
    setDias([...dias, novoDia].sort());
  };
  const tirarDia = (d) => setDias(dias.filter(x => x !== d));

  const gerar = async () => {
    setErro('');
    if (modo === 'dias' && !dias.length) { setErro('Adicione pelo menos um dia da operação.'); return; }
    if (modo === 'intervalo' && (!de || !ate)) { setErro('Preencha as duas datas.'); return; }
    if (modo === 'intervalo' && de > ate) { setErro('A data inicial é depois da final.'); return; }
    const params = {};
    if (modo === 'dias') params.dias = dias.join(','); else { params.de = de; params.ate = ate; }
    if (empresa) params.empresa = empresa;
    if (tecnico && !ehTecnico) params.tecnico = tecnico;
    if (abertas) params.abertas = 1;
    setGerando(true);
    try {
      const j = await chamarApi(params);
      setRel({
        ...j,
        filtros: { modo, de, ate, dias: [...dias], empresaId: empresa, empresa: nomeEmpresa || 'Todos os clientes', tecnico: ehTecnico ? null : (nomeTecnico || null), abertas },
        geradoEm: new Date(),
      });
      const { abertas: _a, ...link } = params;
      router.replace({ pathname: '/relatorio-operacao', query: link }, undefined, { shallow: true });
    } catch (e) {
      setErro(e.message);
      setRel(null);
    }
    setGerando(false);
  };

  const total = useMemo(() => (rel ? resumir(rel.ordens) : null), [rel]);
  const grupos = useMemo(() => (rel ? porDia(rel.ordens) : []), [rel]);
  const valores = Boolean(rel?.mostraValores);

  const baixarCsv = () => {
    if (!rel) return;
    const paraCliente = versao === 'cliente';
    const blob = new Blob([paraCliente ? gerarCsvCliente(rel.ordens) : gerarCsv(rel.ordens, valores)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const sufixo = rel.filtros.modo === 'dias' ? rel.filtros.dias[0] : `${rel.filtros.de}_a_${rel.filtros.ate}`;
    a.href = url;
    a.download = `${paraCliente ? 'relatorio-servicos' : 'relatorio-operacao'}_${(rel.filtros.empresa || 'clientes').replace(/[^\w-]+/g, '-')}_${sufixo}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!papel) return <div className="min-h-screen bg-black flex items-center justify-center"><FaSpinner className="animate-spin text-3xl text-blue-500" /></div>;

  const voltar = ehTecnico ? '/tecnico' : '/painel-admin';

  return (
    <>
      <Head><title>Relatório de operação · Full Vision</title></Head>
      <style jsx global>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          html, body { background: #fff !important; }
          #__next > div > *:not(#rel-pagina) { display: none !important; }
          #rel-pagina { padding: 0 !important; background: #fff !important; min-height: 0 !important; }
          #rel-pagina * { color: #111 !important; background: transparent !important; border-color: #bbb !important; box-shadow: none !important; }
          #rel-pagina .rel-no-print { display: none !important; }
          #rel-pagina .rel-so-print { display: block !important; }
          #rel-pagina .rel-sem-quebra, #rel-pagina tr { break-inside: avoid; }
          #rel-pagina thead { display: table-header-group; }
          #rel-pagina .rel-dia { break-before: auto; }
          #rel-pagina .rel-muted { color: #555 !important; }
        }
      `}</style>

      <main id="rel-pagina" className="min-h-screen bg-black text-white pt-24 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto space-y-8">

          {/* Cabeçalho da tela */}
          <div className="rel-no-print flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3"><FaClipboardList className="text-blue-500" size={24} /> Relatório de operação</h1>
              <p className="text-gray-400 text-sm mt-1">
                Tudo o que foi feito num cliente em um ou mais dias de operação.
                {ehTecnico ? ' Você vê só as suas OS.' : ''}
              </p>
            </div>
            <a href={voltar} className={botaoSec}><FaArrowLeft size={12} /> {ehTecnico ? 'Minhas OS' : 'Painel administrativo'}</a>
          </div>

          {/* Filtros */}
          <section className="rel-no-print bg-gray-900/50 border border-gray-800 rounded-2xl p-5 space-y-5">
            {erroOpcoes && <div className="text-sm text-red-400 flex items-center gap-2"><FaExclamationCircle /> {erroOpcoes}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs text-gray-400">Cliente</span>
                <select value={empresa} onChange={e => setEmpresa(e.target.value)} className={`${campo} w-full`}>
                  <option value="">Todos os clientes</option>
                  {opcoes.empresas.map(e => <option key={e.id} value={String(e.id)}>{e.nome}</option>)}
                </select>
              </label>
              {!ehTecnico && (
                <label className="space-y-1.5">
                  <span className="text-xs text-gray-400">Técnico</span>
                  <select value={tecnico} onChange={e => setTecnico(e.target.value)} className={`${campo} w-full`}>
                    <option value="">Todos os técnicos</option>
                    {opcoes.tecnicos.map(t => <option key={t.id} value={String(t.id)}>{t.nome}{t.ativo === false ? ' (inativo)' : ''}</option>)}
                  </select>
                </label>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Como escolher os dias">
                {[{ k: 'intervalo', l: 'Período contínuo' }, { k: 'dias', l: 'Escolher os dias' }].map(t => (
                  <button key={t.k} type="button" role="tab" aria-selected={modo === t.k} onClick={() => setModo(t.k)}
                    className={`px-3.5 py-2 rounded-lg border text-sm ${modo === t.k ? 'border-blue-500/60 bg-blue-500/10 text-white' : 'border-gray-800 text-gray-400 hover:text-white'}`}>
                    {t.l}
                  </button>
                ))}
              </div>

              {modo === 'intervalo' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="space-y-1.5"><span className="block text-xs text-gray-400">De</span>
                      <input type="date" value={de} onChange={e => setDe(e.target.value)} className={campo} /></label>
                    <label className="space-y-1.5"><span className="block text-xs text-gray-400">Até</span>
                      <input type="date" value={ate} onChange={e => setAte(e.target.value)} className={campo} /></label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ATALHOS.map(a => (
                      <button key={a.label} type="button" onClick={() => { const h = hojeISO(); setDe(somarDias(h, a.de)); setAte(somarDias(h, a.ate)); }}
                        className="text-xs px-3 py-1.5 rounded-full border border-gray-800 text-gray-300 hover:border-gray-600 hover:text-white">
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-gray-500">Adicione cada dia da operação. Os dias não precisam ser seguidos: o relatório soma todos.</p>
                  <div className="flex flex-wrap items-end gap-2">
                    <input type="date" value={novoDia} onChange={e => setNovoDia(e.target.value)} className={campo} aria-label="Dia da operação" />
                    <button type="button" onClick={adicionarDia} className={botaoSec}><FaPlus size={11} /> Adicionar dia</button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {dias.length === 0 && <span className="text-sm text-gray-500">Nenhum dia escolhido.</span>}
                    {dias.map(d => (
                      <span key={d} className="inline-flex items-center gap-2 text-sm bg-blue-500/10 border border-blue-500/40 text-blue-100 rounded-full pl-3 pr-1.5 py-1">
                        {dataBR(d)}
                        <button type="button" onClick={() => tirarDia(d)} aria-label={`Tirar ${dataBR(d)}`} className="p-1 rounded-full hover:bg-blue-500/20"><FaTimes size={10} /></button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap gap-5 text-sm text-gray-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={abertas} onChange={e => setAbertas(e.target.checked)} className="accent-blue-500" />
                  Incluir OS abertas (ainda não executadas)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={detalhes} onChange={e => setDetalhes(e.target.checked)} className="accent-blue-500" />
                  Mostrar observações de cada OS
                </label>
              </div>
              <button type="button" onClick={gerar} disabled={gerando}
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm px-5 py-2.5 rounded-lg">
                {gerando && <FaSpinner className="animate-spin" />} Gerar relatório
              </button>
            </div>
            {erro && <div className="text-sm text-red-400 flex items-center gap-2"><FaExclamationCircle /> {erro}</div>}
          </section>

          {/* Relatório */}
          {rel && total && (
            <section id="relatorio-operacao" className="space-y-8">
              <div className="rel-no-print flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Versão do relatório">
                  {[{ k: 'interna', l: 'Versão interna' }, { k: 'cliente', l: 'Versão para o cliente' }].map(t => (
                    <button key={t.k} type="button" role="tab" aria-selected={versao === t.k} onClick={() => setVersao(t.k)}
                      className={`px-3.5 py-2 rounded-lg border text-sm ${versao === t.k ? 'border-blue-500/60 bg-blue-500/10 text-white' : 'border-gray-800 text-gray-400 hover:text-white'}`}>
                      {t.l}
                    </button>
                  ))}
                  {versao === 'cliente' && <span className="text-xs text-gray-500">Só placas e serviços, sem técnico e sem valores.</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => window.print()} className={botaoSec} disabled={!rel.ordens.length}><FaPrint size={13} /> Imprimir / salvar PDF</button>
                <button type="button" onClick={baixarCsv} className={botaoSec} disabled={!rel.ordens.length}><FaFileCsv size={13} /> Baixar planilha</button>
                </div>
              </div>

              {/* Cabeçalho do relatório (vale para tela e impressão) */}
              <div className="rel-sem-quebra flex flex-wrap items-start justify-between gap-4 border-b border-gray-800 pb-5">
                <div className="flex items-start gap-3">
                  <img src="/icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl" />
                  <div>
                    <div className="text-xs uppercase tracking-wider text-gray-500 rel-muted">Full Vision · {versao === 'cliente' ? 'Relatório de serviços' : 'Relatório de operação'}</div>
                    <h2 className="text-2xl font-bold text-white mt-0.5">{rel.filtros.empresa}</h2>
                    <div className="text-sm text-gray-300 mt-1">{descreverPeriodo(rel.filtros)}</div>
                    {versao === 'interna' && rel.filtros.tecnico && <div className="text-sm text-gray-400 mt-0.5">Técnico: {rel.filtros.tecnico}</div>}
                  </div>
                </div>
                <div className="text-xs text-gray-500 text-right rel-muted">
                  Gerado em {rel.geradoEm.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  {versao === 'interna' && usuario && <div>por {usuario}</div>}
                  {versao === 'interna' && rel.filtros.abertas && <div>Inclui OS abertas</div>}
                </div>
              </div>

              {rel.truncado && (
                <div className="rel-no-print text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">
                  O período tem OS demais; o relatório mostra as primeiras 3.000. Escolha um período menor ou um cliente.
                </div>
              )}

              {rel.ordens.length === 0 ? (
                <div className="text-center text-gray-400 py-16 border border-dashed border-gray-800 rounded-2xl">
                  Nenhuma OS encontrada nesse período{rel.filtros.empresaId ? ' para esse cliente' : ''}.
                </div>
              ) : versao === 'cliente' ? (
                <VersaoCliente rel={rel} />
              ) : (
                <>
                  {/* Totais do período */}
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold text-white">Resumo do período</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      <Numero rotulo="OS realizadas" valor={num(total.finalizadas)} destaque="text-blue-400" />
                      {rel.filtros.abertas && <Numero rotulo="OS abertas" valor={num(total.abertas)} destaque="text-amber-300" />}
                      <Numero rotulo="Dias com OS" valor={num(grupos.length)} />
                      <Numero rotulo="Placas atendidas" valor={num(total.placas)} />
                      <Numero rotulo="Serviços executados" valor={num(total.totalServicos)} />
                      <Numero rotulo="Rastreadores instalados" valor={num(total.instalados)} />
                      <Numero rotulo="Rastreadores retirados" valor={num(total.retirados)} />
                      {total.km > 0 && <Numero rotulo="KM percorrido" valor={`${num(total.km)} km`} />}
                      {valores && <Numero rotulo="Cobrado do cliente" valor={reais(total.faturamento)} destaque="text-emerald-400" />}
                      {valores && <Numero rotulo="Pago aos técnicos" valor={reais(total.custo)} destaque="text-amber-400" />}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    <TabelaContagem titulo="Serviços realizados no período" linhas={total.servicos} />
                    <div className="space-y-4">
                      {!ehTecnico && <TabelaContagem titulo="OS por técnico" linhas={total.tecnicos} />}
                      {!rel.filtros.empresaId && total.clientes.length > 1 && <TabelaContagem titulo="OS por cliente" linhas={total.clientes} />}
                    </div>
                  </div>

                  {/* Resumo por dia */}
                  {grupos.length > 1 && (
                    <div className="rel-sem-quebra space-y-3">
                      <h3 className="text-lg font-semibold text-white">Resumo por dia</h3>
                      <div className="overflow-x-auto rounded-xl border border-gray-800">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-900/80 border-b border-gray-800 text-gray-400 text-xs">
                            <tr>
                              <th className="text-left font-medium px-4 py-2">Dia</th>
                              <th className="text-right font-medium px-4 py-2">OS</th>
                              <th className="text-right font-medium px-4 py-2">Placas</th>
                              <th className="text-right font-medium px-4 py-2">Serviços</th>
                              <th className="text-left font-medium px-4 py-2">Principais serviços</th>
                              {valores && <th className="text-right font-medium px-4 py-2">Cobrado</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-800/70">
                            {grupos.map(g => (
                              <tr key={g.dia}>
                                <td className="px-4 py-2 text-white whitespace-nowrap">{dataBR(g.dia)} <span className="text-gray-500 rel-muted text-xs">{diaSemana(g.dia)}</span></td>
                                <td className="px-4 py-2 text-right tabular-nums">{num(g.resumo.total)}</td>
                                <td className="px-4 py-2 text-right tabular-nums">{num(g.resumo.placas)}</td>
                                <td className="px-4 py-2 text-right tabular-nums">{num(g.resumo.totalServicos)}</td>
                                <td className="px-4 py-2 text-gray-400 text-xs">{g.resumo.servicos.slice(0, 3).map(s => `${s.nome} (${s.quantidade})`).join(', ')}</td>
                                {valores && <td className="px-4 py-2 text-right tabular-nums text-emerald-400">{reais(g.resumo.faturamento)}</td>}
                              </tr>
                            ))}
                            <tr className="bg-gray-900/60 font-semibold">
                              <td className="px-4 py-2 text-white">Total</td>
                              <td className="px-4 py-2 text-right tabular-nums">{num(total.total)}</td>
                              <td className="px-4 py-2 text-right tabular-nums">{num(total.placas)}</td>
                              <td className="px-4 py-2 text-right tabular-nums">{num(total.totalServicos)}</td>
                              <td className="px-4 py-2" />
                              {valores && <td className="px-4 py-2 text-right tabular-nums text-emerald-400">{reais(total.faturamento)}</td>}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Detalhe: cada dia com as suas OS */}
                  <div className="space-y-8">
                    <h3 className="text-lg font-semibold text-white">O que foi feito em cada OS</h3>
                    {grupos.map(g => (
                      <div key={g.dia} className="rel-dia space-y-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-800 pb-2">
                          <h4 className="text-base font-semibold text-white">{maiuscula(diaSemana(g.dia))}, {dataBR(g.dia)}</h4>
                          <div className="text-sm text-gray-400 rel-muted tabular-nums">
                            {num(g.resumo.total)} OS · {plural(g.resumo.placas, 'placa', 'placas')} · {plural(g.resumo.totalServicos, 'serviço', 'serviços')}
                            {valores && <> · <span className="text-emerald-400">{reais(g.resumo.faturamento)}</span></>}
                          </div>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-gray-800">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-900/80 border-b border-gray-800 text-gray-400 text-xs">
                              <tr>
                                <th className="text-left font-medium px-3 py-2">OS</th>
                                <th className="text-left font-medium px-3 py-2">Placa</th>
                                {!ehTecnico && <th className="text-left font-medium px-3 py-2">Técnico</th>}
                                {!rel.filtros.empresaId && <th className="text-left font-medium px-3 py-2">Cliente</th>}
                                <th className="text-left font-medium px-3 py-2">Serviços</th>
                                <th className="text-left font-medium px-3 py-2">Equipamento</th>
                                {valores && <th className="text-right font-medium px-3 py-2">Cobrado</th>}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800/70 align-top">
                              {g.ordens.map(o => {
                                const servs = servicosDaOs(o);
                                const hora = horaBR(o.status === 'aberta' ? o.horario_previsto : o.finalizada_em);
                                return (
                                  <tr key={o.id}>
                                    <td className="px-3 py-2 whitespace-nowrap">
                                      <div className="text-white tabular-nums">{osCodigo(o.id)}</div>
                                      <div className="text-xs text-gray-500 rel-muted">
                                        {hora}{o.status === 'aberta' && <span className="text-amber-300"> · aberta</span>}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2 whitespace-nowrap">
                                      <div className="text-white font-medium">{o.placa || '—'}</div>
                                      {o.modelo && <div className="text-xs text-gray-500 rel-muted">{o.modelo}</div>}
                                    </td>
                                    {!ehTecnico && <td className="px-3 py-2 text-gray-300">{o.tecnico_nome || '—'}</td>}
                                    {!rel.filtros.empresaId && <td className="px-3 py-2 text-gray-300">{o.empresa_nome || '—'}</td>}
                                    <td className="px-3 py-2 text-gray-200">
                                      {servs.length ? servs.map(s => <div key={s.nome}>{s.nome}{s.quantidade > 1 ? ` (${s.quantidade}x)` : ''}</div>) : '—'}
                                      {detalhes && o.local_instalacao && <div className="text-xs text-gray-500 rel-muted mt-1">Local: {o.local_instalacao}</div>}
                                      {detalhes && o.observacoes && <div className="text-xs text-gray-400 rel-muted mt-1 whitespace-pre-wrap">Obs.: {o.observacoes}</div>}
                                      {detalhes && o.problemas_relatados && <div className="text-xs text-gray-400 rel-muted mt-1 whitespace-pre-wrap">Relatado: {o.problemas_relatados}</div>}
                                    </td>
                                    <td className="px-3 py-2 text-xs text-gray-300 whitespace-nowrap">
                                      {o.rastreador_instalado && <div>Instalado: <span className="tabular-nums text-white">{o.rastreador_instalado.serial}</span></div>}
                                      {o.rastreador_retirado && <div>Retirado: <span className="tabular-nums text-white">{o.rastreador_retirado.serial}</span></div>}
                                      {!o.rastreador_instalado && !o.rastreador_retirado && <span className="text-gray-600">—</span>}
                                      {detalhes && o.fotos > 0 && <div className="text-gray-500 rel-muted mt-1">{o.fotos} fotos</div>}
                                    </td>
                                    {valores && <td className="px-3 py-2 text-right tabular-nums text-emerald-400 whitespace-nowrap">{reais(o.faturamento_cliente)}</td>}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden rel-so-print pt-10 text-sm">
                    <div className="grid grid-cols-2 gap-12">
                      <div className="border-t border-gray-400 pt-2 text-center">Responsável Full Vision</div>
                      <div className="border-t border-gray-400 pt-2 text-center">Responsável {rel.filtros.empresaId ? rel.filtros.empresa : 'do cliente'}</div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </main>
    </>
  );
}
