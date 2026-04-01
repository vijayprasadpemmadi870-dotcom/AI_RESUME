import express from "express";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pdf = require("pdf-parse");
import mammoth from "mammoth";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // Gemini AI Setup
  const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

  // API Routes
  app.post("/api/analyze", (req, res, next) => {
    upload.single("resume")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ 
            error: "File is too large.", 
            details: "Please upload a resume smaller than 5MB.",
            suggestion: "Try compressing your PDF or removing high-resolution images."
          });
        }
        return res.status(400).json({ error: "File upload error.", details: err.message });
      } else if (err) {
        return res.status(500).json({ error: "An unknown error occurred during upload." });
      }
      next();
    });
  }, async (req, res) => {
    try {
      let text = "";
      const { manualText } = req.body;

      if (req.file) {
        const buffer = req.file.buffer;
        const mimetype = req.file.mimetype;

        try {
          if (mimetype === "application/pdf") {
            const data = await pdf(buffer);
            text = data.text;
          } else if (
            mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          ) {
            const result = await mammoth.extractRawText({ buffer });
            text = result.value;
          } else {
            return res.status(400).json({ 
              error: "Unsupported file format.", 
              details: "Only PDF and DOCX files are supported.",
              suggestion: "Convert your file to PDF or copy-paste the text manually."
            });
          }
        } catch (parseError) {
          console.error("Parsing Error:", parseError);
          return res.status(400).json({ 
            error: "Could not read file content.", 
            details: "The file might be corrupted or password-protected.",
            suggestion: "Try re-saving the file or copying the text into the manual input box."
          });
        }
      } else if (manualText) {
        text = manualText;
      } else {
        return res.status(400).json({ 
          error: "No content provided.", 
          details: "Please upload a file or paste your resume text.",
          suggestion: "Drag and drop your resume or use the text area below."
        });
      }

      if (!text || text.trim().length < 50) {
        return res.status(400).json({ 
          error: "Content too short.", 
          details: "The extracted text is too brief for a meaningful analysis.",
          suggestion: "Ensure your resume contains your experience, skills, and education."
        });
      }

      // Analyze with Gemini
      try {
        const model = "gemini-3-flash-preview";
        const prompt = `Analyze the following resume text and provide a structured JSON response.
        
        Resume Text:
        ${text}
        
        Requirements:
        1. Predicted Job Roles: A list of the top 3 most likely job roles or categories (e.g., Data Scientist, Web Developer, HR, etc.) along with a confidence probability (0-1) for each.
        2. ATS Score (0-100) based on formatting, keyword density, and section presence.
        3. Extracted Skills (List of key technical and soft skills).
        4. Suggestions for Improvement (Actionable advice to improve the resume).
        5. Key Keywords (Important keywords found in the resume).
        `;

        const response = await genAI.models.generateContent({
          model,
          contents: [{ parts: [{ text: prompt }] }],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                predicted_roles: { 
                  type: Type.ARRAY, 
                  items: { 
                    type: Type.OBJECT,
                    properties: {
                      role: { type: Type.STRING },
                      confidence: { type: Type.NUMBER }
                    },
                    required: ["role", "confidence"]
                  } 
                },
                score: { type: Type.NUMBER },
                skills: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["predicted_roles", "score", "skills", "suggestions", "keywords"],
            },
          },
        });

        const result = JSON.parse(response.text || "{}");
        res.json(result);
      } catch (aiError) {
        console.error("AI Analysis Error:", aiError);
        res.status(503).json({ 
          error: "AI Analysis failed.", 
          details: "The AI service is currently busy or unable to process this request.",
          suggestion: "Please try again in a few moments."
        });
      }
    } catch (error) {
      console.error("General Error:", error);
      res.status(500).json({ 
        error: "Internal Server Error.", 
        details: "An unexpected error occurred on our end.",
        suggestion: "Please refresh the page and try again."
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
