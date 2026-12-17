// Menu "Mais" do topo do painel administrativo: junta os atalhos que antes
// ficavam todos soltos em botões no cabeçalho.
import React, { useEffect, useState } from 'react';
import {
  FaBars, FaChevronDown, FaWallet, FaFileSignature, FaChartLine, FaFileAlt,
  FaShoppingCart, FaCartPlus, FaArrowLeft,
} from 'react-icons/fa';

export default function MenuAtalhos({ isSuperAdmin, acessoCompras, onSolicitarCompra }) {
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!aberto) return undefined;
    const aoTeclar = (e) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aberto]);

  const grupos = [
    {
      titulo: 'Gestão',
      itens: [
        isSuperAdmin && { href: '/financeiro', icone: FaWallet, texto: 'Financeiro' },
        isSuperAdmin && { href: '/contratos', icone: FaFileSignature, texto: 'Contratos' },
        { href: '/indicadores', icone: FaChartLine, texto: 'Indicadores' },
        { href: '/relatorio-operacao', icone: FaFileAlt, texto: 'Relatório de operação' },
      ].filter(Boolean),
    },
    {
      titulo: 'Compras',
      itens: [
        acessoCompras && { href: '/compras', icone: FaShoppingCart, texto: 'Área de compras' },
        { onClick: onSolicitarCompra, icone: FaCartPlus, texto: 'Solicitar compra' },
      ].filter(Boolean),
    },
  ];

  const classeItem = 'w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-300 hover:text-white hover:bg-gray-800/60 transition-colors text-left';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 text-sm text-gray-300 hover:text-white border border-gray-800 hover:border-gray-700 rounded-lg px-3.5 py-2 transition-colors"
      >
        <FaBars size={12} /> Mais <FaChevronDown size={10} className={`transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>

      {aberto && (
        <>
          <button type="button" aria-label="Fechar menu" className="fixed inset-0 z-[70] cursor-default" onClick={() => setAberto(false)} />
          <div role="menu" className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-20 sm:top-12 z-[71] sm:w-64 bg-gray-900 border border-gray-800 rounded-xl shadow-2xl overflow-hidden py-1">
            {grupos.map(g => (
              <div key={g.titulo} className="py-1 border-b border-gray-800/70">
                <p className="px-4 pt-1.5 pb-1 text-[11px] uppercase tracking-wider text-gray-500">{g.titulo}</p>
                {g.itens.map(({ href, onClick, icone: Icone, texto }) => (
                  href ? (
                    <a key={texto} role="menuitem" href={href} className={classeItem}>
                      <Icone size={13} className="text-gray-500" /> {texto}
                    </a>
                  ) : (
                    <button key={texto} role="menuitem" type="button" onClick={() => { setAberto(false); onClick?.(); }} className={classeItem}>
                      <Icone size={13} className="text-gray-500" /> {texto}
                    </button>
                  )
                ))}
              </div>
            ))}
            <a role="menuitem" href="/area-cliente" className={`${classeItem} mt-1`}>
              <FaArrowLeft size={12} className="text-gray-500" /> Voltar para a área do cliente
            </a>
          </div>
        </>
      )}
    </div>
  );
}
