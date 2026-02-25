import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function categorizeItems(items: { id: number; description: string; ncm: string }[]) {
  if (items.length === 0) return [];

  const prompt = `
    Você é um especialista em classificação fiscal e de produtos.
    Abaixo está uma lista de itens de Notas Fiscais Eletrônicas (NFe).
    Para cada item, forneça uma categoria curta e precisa (ex: Alimentos, Limpeza, Escritório, Construção, TI, etc).
    
    Itens:
    ${items.map(item => `ID: ${item.id} | Descrição: ${item.description} | NCM: ${item.ncm}`).join("\n")}
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.INTEGER },
              category: { type: Type.STRING }
            },
            required: ["id", "category"]
          }
        }
      }
    });

    const result = JSON.parse(response.text || "[]");
    return result as { id: number; category: string }[];
  } catch (error) {
    console.error("Error categorizing items:", error);
    return [];
  }
}
