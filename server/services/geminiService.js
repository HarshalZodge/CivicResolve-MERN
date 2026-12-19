const { GoogleGenAI } = require('@google/genai');
const { getEnv } = require('../config/env');
const { sanitizeText } = require('../utils/sanitize');

const CATEGORY_DEPT_MAP = {
  pothole: { code: 'ROADS', name: 'Roads & Infrastructure Department' },
  garbage: { code: 'WASTE', name: 'Waste Management Department' },
  water: { code: 'WATER', name: 'Water & Sanitation Department' },
  electricity: { code: 'ELEC', name: 'Electrical & Power Department' },
  sanitation: { code: 'HEALTH', name: 'Health & Public Hygiene Department' },
  streetlight: { code: 'ELEC', name: 'Electrical & Power Department' },
  other: { code: 'ROADS', name: 'General Civic Services' },
};

const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);

function generateDeterministicEmbedding(text) {
  const dim = 64;
  const vec = new Array(dim).fill(0);
  const words = String(text || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  for (const word of words) {
    let charSum = 0;
    for (let i = 0; i < word.length; i += 1) {
      charSum += word.charCodeAt(i);
    }
    const idx = charSum % dim;
    vec[idx] += 1;
  }

  const norm = Math.sqrt(vec.reduce((acc, value) => acc + value * value, 0)) || 1;
  return vec.map((value) => value / norm);
}

function stripJsonFences(rawText) {
  const trimmed = String(rawText || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

const EMBEDDING_FALLBACK_MODEL = 'deterministic-hash-64';
const EMBEDDING_FALLBACK_VERSION = 'v1';

class GeminiService {
  constructor() {
    this._client = null;
    this._clientApiKey = null;
  }

  getClient() {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return null;
    }

    if (this._client && this._clientApiKey === apiKey) {
      return this._client;
    }

    try {
      this._client = new GoogleGenAI({ apiKey });
      this._clientApiKey = apiKey;
      return this._client;
    } catch (err) {
      console.warn(`Could not initialize @google/genai client: ${sanitizeText(err.message)}`);
      return null;
    }
  }

  async _callGenerate(contents, responseMimeType = 'application/json') {
    const client = this.getClient();
    if (!client) {
      return null;
    }

    const env = getEnv();
    const candidates = [
      env.GEMINI_MODEL_NAME,
      'gemini-2.0-flash',
      'gemini-1.5-flash',
      'gemini-1.5-pro',
    ];
    const models = [...new Set(candidates.filter(Boolean))];

    for (const model of models) {
      try {
        const config = { temperature: 0.2 };
        if (responseMimeType) {
          config.responseMimeType = responseMimeType;
        }

        const response = await client.models.generateContent({
          model,
          contents,
          config,
        });

        if (response && response.text) {
          return response.text.trim();
        }
      } catch (err) {
        console.warn(
          `Gemini generateContent failed with model '${model}': ${sanitizeText(err.message)}`
        );
      }
    }

    return null;
  }

  classifyWithHeuristics(text, hasImage = false) {
    const textLower = String(text || '').toLowerCase();
    let category = 'other';
    let priority = 'medium';
    let justification = 'General civic request analyzed. Routed for default departmental assessment.';

    if (['pothole', 'road', 'crack', 'asphalt', 'crater', 'tarmac'].some((w) => textLower.includes(w))) {
      category = 'pothole';
      priority = ['huge', 'deep', 'dangerous', 'accident', 'blocking'].some((w) =>
        textLower.includes(w)
      )
        ? 'high'
        : 'medium';
      justification =
        'Detected road defect keywords (pothole/asphalt). Assigned to Roads & Infrastructure Department.';
    } else if (
      ['garbage', 'trash', 'dump', 'waste', 'litter', 'smell', 'bin'].some((w) =>
        textLower.includes(w)
      )
    ) {
      category = 'garbage';
      priority = textLower.includes('overflowing') || textLower.includes('smell') ? 'high' : 'medium';
      justification =
        'Detected waste accumulation keywords. Assigned to Waste Management Department.';
    } else if (
      ['water', 'leak', 'pipe', 'burst', 'drain', 'sewage', 'flood'].some((w) =>
        textLower.includes(w)
      )
    ) {
      category = 'water';
      priority = ['burst', 'flood', 'drinking', 'gushing'].some((w) => textLower.includes(w))
        ? 'critical'
        : 'high';
      justification =
        'Detected water supply or drainage leakage keywords. Assigned to Water & Sanitation Department.';
    } else if (
      ['electric', 'wire', 'power', 'spark', 'transformer', 'current'].some((w) =>
        textLower.includes(w)
      )
    ) {
      category = 'electricity';
      priority = ['spark', 'hanging', 'live', 'danger'].some((w) => textLower.includes(w))
        ? 'critical'
        : 'high';
      justification =
        'Detected electrical hazard keywords. Assigned to Electrical & Power Department.';
    } else if (
      ['light', 'dark', 'lamp', 'street light', 'streetlight'].some((w) =>
        textLower.includes(w)
      )
    ) {
      category = 'streetlight';
      priority = 'medium';
      justification =
        'Detected public lighting deficit keywords. Assigned to Electrical & Power Department.';
    } else if (
      ['sanitation', 'toilet', 'hygiene', 'mosquito', 'foul'].some((w) =>
        textLower.includes(w)
      )
    ) {
      category = 'sanitation';
      priority = 'medium';
      justification =
        'Detected public health/sanitation issue keywords. Assigned to Health & Public Hygiene Department.';
    }

    const deptInfo = CATEGORY_DEPT_MAP[category];
    const photoSummary = hasImage
      ? 'Photo analysis unavailable. Classification used the report text only.'
      : null;

    return {
      category,
      department_code: deptInfo.code,
      department_name: deptInfo.name,
      priority,
      extracted_location: null,
      photo_analysis_summary: photoSummary,
      ai_justification: `${justification} (Heuristic classification fallback).`,
    };
  }

  async classifyComplaint(text, imageBuffer = null, mimeType = 'image/jpeg') {
    const prompt = `
You are an expert AI Civic Grievance Classifier for city municipal governance.
Analyze the following citizen complaint and optional photo analysis.

Citizen Description: "${String(text || '').replace(/"/g, '\\"')}"

Return ONLY a valid JSON object with the following schema:
{
  "category": "one of: pothole, garbage, water, electricity, sanitation, streetlight, other",
  "priority": "one of: low, medium, high, critical",
  "extracted_location": "extracted location or null if none",
  "photo_analysis_summary": "brief summary of photo content if photo provided, else null",
  "ai_justification": "clear 1-2 sentence explanation of why this category and priority score were assigned"
}
`;

    const contents = [prompt];
    if (imageBuffer && Buffer.isBuffer(imageBuffer) && this.getClient()) {
      contents.push({
        inlineData: {
          data: imageBuffer.toString('base64'),
          mimeType: mimeType || 'image/jpeg',
        },
      });
    }

    const rawText = await this._callGenerate(contents, 'application/json');
    if (rawText) {
      try {
        const parsed = JSON.parse(stripJsonFences(rawText));
        const rawCategory = String(parsed.category || 'other').toLowerCase();
        const category = rawCategory in CATEGORY_DEPT_MAP ? rawCategory : 'other';
        const deptInfo = CATEGORY_DEPT_MAP[category];
        const rawPriority = String(parsed.priority || 'medium').toLowerCase();
        const priority = VALID_PRIORITIES.has(rawPriority) ? rawPriority : 'medium';

        return {
          category,
          department_code: deptInfo.code,
          department_name: deptInfo.name,
          priority,
          extracted_location: parsed.extracted_location || null,
          photo_analysis_summary: parsed.photo_analysis_summary || null,
          ai_justification:
            parsed.ai_justification || 'Automated classification by Gemini AI model.',
        };
      } catch (err) {
        console.warn(`Failed to parse Gemini JSON output: ${sanitizeText(err.message)}`);
      }
    }

    return this.classifyWithHeuristics(text, Boolean(imageBuffer));
  }

  async generateEmbeddingWithMeta(text) {
    const client = this.getClient();
    if (client) {
      const env = getEnv();
      const models = [...new Set([env.GEMINI_EMBEDDING_MODEL, 'text-embedding-004', 'embedding-001'])];

      for (const model of models) {
        try {
          const response = await client.models.embedContent({
            model,
            contents: String(text || ''),
          });
          const values = response?.embeddings?.[0]?.values;
          if (Array.isArray(values) && values.length > 0) {
            return {
              vector: values,
              model,
              version: `gemini-dim${values.length}-v1`,
            };
          }
        } catch (err) {
          console.warn(`Gemini embedding failed with model '${model}': ${sanitizeText(err.message)}`);
        }
      }
    }

    return {
      vector: generateDeterministicEmbedding(text),
      model: EMBEDDING_FALLBACK_MODEL,
      version: EMBEDDING_FALLBACK_VERSION,
    };
  }

  async generateEmbedding(text) {
    const result = await this.generateEmbeddingWithMeta(text);
    return result.vector;
  }

  async draftEscalationNote(complaintTitle, category, ward, daysOverdue) {
    const prompt = `
Draft an official municipal escalation notice for an overdue civic complaint.
Complaint Title: "${complaintTitle}"
Category: ${category}
Ward: ${ward}
Days Overdue Past SLA Deadline: ${daysOverdue} days

Return a 2-paragraph professional supervisor escalation memo highlighting urgent priority and field crew dispatch requirement.
`;

    const resText = await this._callGenerate([prompt], '');
    if (resText) {
      return resText;
    }

    return (
      `URGENT SUPERVISOR ESCALATION: Complaint '${complaintTitle}' in ${ward} (${category}) has exceeded its SLA deadline by ${daysOverdue} day(s). ` +
      'Immediate supervisor intervention and priority crew dispatch are required to resolve this pending grievance.'
    );
  }

  async draftCitizenUpdate(trackingId, newStatus, notes) {
    const prompt = `
Draft a brief, polite, and reassuring 2-sentence update notification for a citizen regarding their civic complaint.
Tracking ID: #${trackingId}
New Status: ${newStatus}
Staff Notes: "${notes}"
`;

    const resText = await this._callGenerate([prompt], '');
    if (resText) {
      return resText;
    }

    return `Status Update for tracking ID #${trackingId}: Your report status is now '${newStatus}'. Update notes: ${notes}.`;
  }
}

const geminiService = new GeminiService();

module.exports = {
  GeminiService,
  geminiService,
  CATEGORY_DEPT_MAP,
  generateDeterministicEmbedding,
  EMBEDDING_FALLBACK_MODEL,
  EMBEDDING_FALLBACK_VERSION,
};
