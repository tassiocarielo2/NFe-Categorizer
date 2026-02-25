import React, { useState, useEffect, useCallback } from "react";
import { 
  Upload, 
  FileText, 
  Download, 
  Loader2, 
  CheckCircle2, 
  AlertCircle,
  Search,
  Filter,
  Trash2,
  BrainCircuit
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import * as XLSX from "xlsx";
import { categorizeItems } from "./services/geminiService";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface NFeItem {
  id: number;
  access_key: string;
  description: string;
  unit: string;
  quantity: number;
  ncm: string;
  other_info: string;
  category: string | null;
  nfe_number: string;
  issue_date: string;
  supplier_name: string;
  supplier_cnpj: string;
}

export default function App() {
  const [items, setItems] = useState<NFeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [categorizing, setCategorizing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [dragActive, setDragActive] = useState(false);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/items");
      const data = await response.json();
      setItems(data);
    } catch (error) {
      console.error("Error fetching items:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setUploading(true);
    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append("files", files[i]);
    }

    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      setItems(data);
      
      // Auto-trigger categorization for new items
      const uncategorized = data.filter((item: NFeItem) => !item.category);
      if (uncategorized.length > 0) {
        await handleCategorization(uncategorized);
      }
    } catch (error) {
      console.error("Error uploading files:", error);
    } finally {
      setUploading(false);
    }
  };

  const handleCategorization = async (itemsToCategorize: NFeItem[]) => {
    if (itemsToCategorize.length === 0) return;
    
    setCategorizing(true);
    try {
      // Batch categorization (max 20 at a time to be safe with prompt size/limits)
      const batchSize = 20;
      for (let i = 0; i < itemsToCategorize.length; i += batchSize) {
        const batch = itemsToCategorize.slice(i, i + batchSize);
        const results = await categorizeItems(batch.map(item => ({
          id: item.id,
          description: item.description,
          ncm: item.ncm
        })));

        for (const res of results) {
          await fetch("/api/items/update-category", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: res.id, category: res.category }),
          });
        }
      }
      await fetchItems();
    } catch (error) {
      console.error("Error categorizing items:", error);
    } finally {
      setCategorizing(false);
    }
  };

  const exportToExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(items.map(item => ({
      "Descrição": item.description,
      "Unidade": item.unit,
      "Quantidade": item.quantity,
      "NCM": item.ncm,
      "NFe": item.nfe_number,
      "Data NFe": item.issue_date,
      "Fornecedor": item.supplier_name,
      "CNPJ": item.supplier_cnpj,
      "Categoria": item.category || "Pendente",
      "Outras Info": item.other_info
    })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Itens NFe");
    XLSX.writeFile(workbook, `itens_nfe_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const filteredItems = items.filter(item => 
    item.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.supplier_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.nfe_number.includes(searchTerm) ||
    (item.category && item.category.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-2 rounded-lg">
              <FileText className="text-white w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">NFe Categorizer</h1>
          </div>
          
          <div className="flex items-center gap-3">
            <button 
              onClick={exportToExcel}
              disabled={items.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              Exportar Excel
            </button>
            <button 
              onClick={() => handleCategorization(items.filter(i => !i.category))}
              disabled={categorizing || items.filter(i => !i.category).length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
            >
              {categorizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <BrainCircuit className="w-4 h-4" />}
              Categorizar com IA
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Upload Section */}
        <div 
          className={cn(
            "relative border-2 border-dashed rounded-2xl p-12 transition-all duration-200 flex flex-col items-center justify-center text-center mb-8",
            dragActive ? "border-indigo-500 bg-indigo-50/50" : "border-gray-300 bg-white",
            uploading && "opacity-50 pointer-events-none"
          )}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <input 
            type="file" 
            multiple 
            accept=".xml,.zip"
            onChange={(e) => handleFileUpload(e.target.files)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
          <div className="bg-indigo-100 p-4 rounded-full mb-4">
            {uploading ? (
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
            ) : (
              <Upload className="w-8 h-8 text-indigo-600" />
            )}
          </div>
          <h3 className="text-lg font-semibold mb-1">
            {uploading ? "Processando arquivos..." : "Subir Notas Fiscais"}
          </h3>
          <p className="text-gray-500 text-sm max-w-xs">
            Arraste e solte seus arquivos XML ou ZIP aqui, ou clique para selecionar.
          </p>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6 items-center justify-between">
          <div className="relative w-full sm:w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input 
              type="text"
              placeholder="Buscar por descrição, fornecedor, NFe ou categoria..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
            />
          </div>
          <div className="text-sm text-gray-500 font-medium">
            {filteredItems.length} itens encontrados
          </div>
        </div>

        {/* Table Section */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-bottom border-gray-200">
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Descrição</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Un.</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Qtd.</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">NCM</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">NFe</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Data</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Fornecedor</th>
                  <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Categoria</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <AnimatePresence mode="popLayout">
                  {filteredItems.map((item) => (
                    <motion.tr 
                      key={item.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="hover:bg-gray-50 transition-colors group"
                    >
                      <td className="px-6 py-4">
                        <div className="text-sm font-medium text-gray-900 line-clamp-2" title={item.description}>
                          {item.description}
                        </div>
                        <div className="text-[10px] text-gray-400 mt-1 font-mono">
                          {item.other_info}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{item.unit}</td>
                      <td className="px-6 py-4 text-sm text-gray-600 font-mono">{item.quantity.toLocaleString()}</td>
                      <td className="px-6 py-4 text-sm text-gray-600 font-mono">{item.ncm}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{item.nfe_number}</td>
                      <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">
                        {new Date(item.issue_date).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-gray-900 font-medium">{item.supplier_name}</div>
                        <div className="text-[10px] text-gray-400 font-mono">{item.supplier_cnpj}</div>
                      </td>
                      <td className="px-6 py-4">
                        {item.category ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                            {item.category}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 animate-pulse">
                            Pendente
                          </span>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
                {filteredItems.length === 0 && !loading && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center">
                      <div className="flex flex-col items-center justify-center text-gray-400">
                        <AlertCircle className="w-12 h-12 mb-2 opacity-20" />
                        <p className="text-sm">Nenhum item encontrado.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Loading Overlay */}
      {loading && (
        <div className="fixed inset-0 bg-white/50 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
            <p className="text-sm font-medium text-gray-600">Carregando dados...</p>
          </div>
        </div>
      )}
    </div>
  );
}
