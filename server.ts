import express from "express";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import path from "path";
import fs from "fs";
import Database from "better-sqlite3";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";

const app = express();
const PORT = 3000;
const upload = multer({ storage: multer.memoryStorage() });

// Database setup
const db = new Database("nfe_data.db");
db.exec(`
  CREATE TABLE IF NOT EXISTS nfe_headers (
    access_key TEXT PRIMARY KEY,
    nfe_number TEXT,
    issue_date TEXT,
    supplier_name TEXT,
    supplier_cnpj TEXT
  );

  CREATE TABLE IF NOT EXISTS nfe_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    access_key TEXT,
    description TEXT,
    unit TEXT,
    quantity REAL,
    ncm TEXT,
    other_info TEXT,
    category TEXT,
    FOREIGN KEY (access_key) REFERENCES nfe_headers(access_key)
  );
`);

app.use(express.json());

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
});

async function processXml(xmlContent: string) {
  const jsonObj = parser.parse(xmlContent);
  
  // NFe structure can vary slightly, but usually:
  // nfeProc -> NFe -> infNFe
  const nfe = jsonObj.nfeProc?.NFe || jsonObj.NFe;
  if (!nfe) return null;

  const infNFe = nfe.infNFe;
  const accessKey = infNFe["@_Id"]?.replace("NFe", "") || "";
  const ide = infNFe.ide;
  const emit = infNFe.emit;
  const det = Array.isArray(infNFe.det) ? infNFe.det : [infNFe.det];

  if (!accessKey) return null;

  // Check for duplicate
  const existing = db.prepare("SELECT access_key FROM nfe_headers WHERE access_key = ?").get(accessKey);
  if (existing) return { duplicate: true, accessKey };

  const header = {
    access_key: accessKey,
    nfe_number: ide.nNF,
    issue_date: ide.dhEmi || ide.dEmi,
    supplier_name: emit.xNome,
    supplier_cnpj: emit.CNPJ || emit.CPF,
  };

  const items = det.map((item: any) => ({
    access_key: accessKey,
    description: item.prod.xProd,
    unit: item.prod.uCom,
    quantity: parseFloat(item.prod.qCom),
    ncm: item.prod.NCM,
    other_info: `CFOP: ${item.prod.CFOP}, V. Un: ${item.prod.vUnCom}, Total: ${item.prod.vProd}`,
    category: null,
  }));

  return { header, items };
}

app.post("/api/upload", upload.array("files"), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  const results: any[] = [];

  for (const file of files) {
    if (file.mimetype === "application/zip" || file.originalname.endsWith(".zip")) {
      const zip = await JSZip.loadAsync(file.buffer);
      for (const [filename, zipEntry] of Object.entries(zip.files)) {
        if (filename.endsWith(".xml") && !zipEntry.dir) {
          const content = await zipEntry.async("string");
          const result = await processXml(content);
          if (result && !result.duplicate) results.push(result);
        }
      }
    } else if (file.mimetype === "text/xml" || file.originalname.endsWith(".xml")) {
      const content = file.buffer.toString("utf-8");
      const result = await processXml(content);
      if (result && !result.duplicate) results.push(result);
    }
  }

  // Save to DB
  const insertHeader = db.prepare(`
    INSERT INTO nfe_headers (access_key, nfe_number, issue_date, supplier_name, supplier_cnpj)
    VALUES (@access_key, @nfe_number, @issue_date, @supplier_name, @supplier_cnpj)
  `);

  const insertItem = db.prepare(`
    INSERT INTO nfe_items (access_key, description, unit, quantity, ncm, other_info, category)
    VALUES (@access_key, @description, @unit, @quantity, @ncm, @other_info, @category)
  `);

  const transaction = db.transaction((data) => {
    for (const entry of data) {
      insertHeader.run(entry.header);
      for (const item of entry.items) {
        insertItem.run(item);
      }
    }
  });

  transaction(results);

  // Return all items
  const allItems = db.prepare(`
    SELECT i.*, h.nfe_number, h.issue_date, h.supplier_name, h.supplier_cnpj
    FROM nfe_items i
    JOIN nfe_headers h ON i.access_key = h.access_key
    ORDER BY h.issue_date DESC
  `).all();

  res.json(allItems);
});

app.get("/api/items", (req, res) => {
  const allItems = db.prepare(`
    SELECT i.*, h.nfe_number, h.issue_date, h.supplier_name, h.supplier_cnpj
    FROM nfe_items i
    JOIN nfe_headers h ON i.access_key = h.access_key
    ORDER BY h.issue_date DESC
  `).all();
  res.json(allItems);
});

app.post("/api/items/update-category", (req, res) => {
  const { id, category } = req.body;
  db.prepare("UPDATE nfe_items SET category = ? WHERE id = ?").run(category, id);
  res.json({ success: true });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
    app.get("*", (req, res) => {
      res.sendFile(path.resolve("dist/index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
