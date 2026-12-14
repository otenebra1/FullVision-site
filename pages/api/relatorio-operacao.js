// pages/api/relatorio-operacao.js
// Dados do Relatório de operação: as OS de um cliente num intervalo ou num conjunto de dias.
// Tudo filtrado no servidor, conforme o perfil de quem chamou:
//   ADM          → todas as OS, com valores em R$
//   funcionário  → todas as OS, sem valores em R$
//   técnico      → só as OS dele, sem valores em R$
//
// GET ?de=AAAA-MM-DD&ate=AAAA-MM-DD            intervalo de datas
//     ?dias=AAAA-MM-DD,AAAA-MM-DD,...          dias soltos (tem prioridade sobre o intervalo)
//     &empresa=<id>  &tecnico=<id>  &abertas=1 (inclui OS ainda não executadas)
// GET ?opcoes=1                                só as listas dos filtros (clientes e técnicos)
import { supabaseAdmin } from '../../lib/supabaseAdmin';
import { quemChamou, tecnicoDoLogin } from '../../lib/apiAuth';

const CAMPOS_FINANCEIROS = ['custo_tecnico', 'faturamento_cliente', 'deslocamento_tecnico', 'deslocamento_cliente', 'valor_km'];
const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;
const MAX_OS = 3000;
const MAX_DIAS_INTERVALO = 370;

const emLotes = (lista, tamanho = 200) => {
  const lotes = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
};

async function buscarEmLotes(tabela, campos, coluna, ids) {
  if (!ids.length) return [];
  const partes = await Promise.all(emLotes(ids).map(lote => supabaseAdmin.from(tabela).select(campos).in(coluna, lote)));
  const erro = partes.find(p => p.error)?.error;
  if (erro) throw new Error(erro.message);
  return partes.flatMap(p => p.data || []);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido' });

  const quem = await quemChamou(req);
  if (!quem) return res.status(401).json({ error: 'Faça login de novo.' });
  const { role } = quem;
  if (!['admin', 'funcionario', 'tecnico'].includes(role)) return res.status(403).json({ error: 'Relatório disponível só para a equipe.' });

  const ehAdm = role === 'admin';
  let tecnicoFixo = null;
  if (role === 'tecnico') {
    const auth = await tecnicoDoLogin(req);
    if (auth.erro) return res.status(auth.status).json({ error: auth.erro });
    tecnicoFixo = auth.tecnico;
  }

  try {
    // ---------- Listas dos filtros ----------
    if (req.query.opcoes) {
      if (tecnicoFixo) {
        // Técnico: só os clientes em que ele já fez OS
        const { data, error } = await supabaseAdmin.from('ordens_servico').select('empresa_id, empresas(id, nome)').eq('tecnico_id', tecnicoFixo.id).limit(5000);
        if (error) throw new Error(error.message);
        const mapa = new Map();
        (data || []).forEach(o => { if (o.empresas) mapa.set(o.empresas.id, o.empresas.nome); });
        const empresas = [...mapa].map(([id, nome]) => ({ id, nome })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
        return res.status(200).json({ papel: role, empresas, tecnicos: [{ id: tecnicoFixo.id, nome: tecnicoFixo.nome }] });
      }
      const [e, t] = await Promise.all([
        supabaseAdmin.from('empresas').select('id, nome').order('nome'),
        supabaseAdmin.from('tecnicos').select('id, nome, ativo').order('nome'),
      ]);
      if (e.error) throw new Error(e.error.message);
      return res.status(200).json({ papel: role, empresas: e.data || [], tecnicos: t.data || [] });
    }

    // ---------- Período ----------
    const dias = String(req.query.dias || '').split(',').map(s => s.trim()).filter(s => DATA_OK.test(s));
    const de = DATA_OK.test(String(req.query.de || '')) ? req.query.de : null;
    const ate = DATA_OK.test(String(req.query.ate || '')) ? req.query.ate : null;
    if (!dias.length && (!de || !ate)) return res.status(400).json({ error: 'Escolha o período: um intervalo de datas ou os dias da operação.' });
    if (!dias.length) {
      if (de > ate) return res.status(400).json({ error: 'A data inicial é depois da final.' });
      const nDias = (new Date(`${ate}T00:00:00Z`) - new Date(`${de}T00:00:00Z`)) / 864e5;
      if (nDias > MAX_DIAS_INTERVALO) return res.status(400).json({ error: 'Período muito longo: escolha até 12 meses.' });
    }

    // ---------- OS ----------
    let q = supabaseAdmin.from('ordens_servico')
      .select('*, empresas(id, nome), veiculos(id, placa, modelo)')
      .order('data', { ascending: true })
      .order('finalizada_em', { ascending: true, nullsFirst: false })
      .limit(MAX_OS + 1);
    q = dias.length ? q.in('data', dias) : q.gte('data', de).lte('data', ate);
    if (req.query.empresa) q = q.eq('empresa_id', req.query.empresa);
    if (tecnicoFixo) q = q.eq('tecnico_id', tecnicoFixo.id);
    else if (req.query.tecnico) q = q.eq('tecnico_id', req.query.tecnico);
    if (!req.query.abertas) q = q.neq('status', 'aberta');
    const { data: ordensBrutas, error } = await q;
    if (error) throw new Error(error.message);
    const truncado = (ordensBrutas || []).length > MAX_OS;
    const ordens = (ordensBrutas || []).slice(0, MAX_OS);

    // ---------- Itens (serviços com quantidade) e equipamentos ----------
    const osIds = ordens.map(o => o.id);
    const itens = await buscarEmLotes('ordens_servico_itens',
      ehAdm ? 'ordem_servico_id, servico_nome, quantidade, valor_tecnico, valor_cliente' : 'ordem_servico_id, servico_nome, quantidade',
      'ordem_servico_id', osIds);
    const rastIds = [...new Set(ordens.flatMap(o => [o.rastreador_instalado_id, o.rastreador_retirado_id]).filter(Boolean))];
    const rastreadores = await buscarEmLotes('rastreadores', 'id, serial, modelo, categoria', 'id', rastIds);
    const rastPorId = new Map(rastreadores.map(r => [r.id, r]));

    // Fotos: só a quantidade por OS (o relatório não carrega as imagens)
    const fotos = await buscarEmLotes('ordens_servico_fotos', 'ordem_servico_id', 'ordem_servico_id', osIds).catch(() => []);
    const fotosPorOs = {};
    fotos.forEach(f => { fotosPorOs[f.ordem_servico_id] = (fotosPorOs[f.ordem_servico_id] || 0) + 1; });

    const itensPorOs = {};
    itens.forEach(i => { (itensPorOs[i.ordem_servico_id] ||= []).push(i); });

    const resultado = ordens.map(o => {
      const limpa = {
        id: o.id,
        data: o.data,
        status: o.status,
        empresa_id: o.empresa_id,
        empresa_nome: o.empresas?.nome || null,
        placa: o.veiculos?.placa || o.placa_texto || null,
        modelo: o.veiculos?.modelo || null,
        tecnico_id: o.tecnico_id,
        tecnico_nome: o.tecnico_nome || null,
        servico_realizado: o.servico_realizado || '',
        itens: itensPorOs[o.id] || [],
        rastreador_instalado: rastPorId.get(o.rastreador_instalado_id) || null,
        rastreador_retirado: rastPorId.get(o.rastreador_retirado_id) || null,
        local_instalacao: o.local_instalacao || null,
        km_percorrido: o.km_percorrido,
        observacoes: o.observacoes || null,
        problemas_relatados: o.problemas_relatados || null,
        assinante_nome: o.assinante_nome || null,
        finalizada_em: o.finalizada_em || null,
        horario_previsto: o.horario_previsto || null,
        fotos: fotosPorOs[o.id] || 0,
      };
      if (ehAdm) CAMPOS_FINANCEIROS.forEach(k => { limpa[k] = o[k]; });
      return limpa;
    });

    return res.status(200).json({ papel: role, mostraValores: ehAdm, ordens: resultado, truncado });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Erro ao montar o relatório.' });
  }
}
