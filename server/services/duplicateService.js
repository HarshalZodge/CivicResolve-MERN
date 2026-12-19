const { Complaint } = require('../models');
const {
  geminiService,
  EMBEDDING_FALLBACK_MODEL,
  EMBEDDING_FALLBACK_VERSION,
} = require('./geminiService');

function cosineSimilarity(v1, v2) {
  if (!Array.isArray(v1) || !Array.isArray(v2) || v1.length === 0 || v1.length !== v2.length) {
    return 0.0;
  }

  let dot = 0;
  let norm1Sq = 0;
  let norm2Sq = 0;

  for (let i = 0; i < v1.length; i += 1) {
    const a = v1[i];
    const b = v2[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return 0.0;
    }
    dot += a * b;
    norm1Sq += a * a;
    norm2Sq += b * b;
  }

  const norm1 = Math.sqrt(norm1Sq);
  const norm2 = Math.sqrt(norm2Sq);
  if (norm1 === 0 || norm2 === 0) {
    return 0.0;
  }

  return dot / (norm1 * norm2);
}

function isValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function areEmbeddingsCompatible(candidate, embeddingMeta) {
  if (!Array.isArray(candidate.similarity_vector) || candidate.similarity_vector.length === 0) {
    return false;
  }
  if (candidate.similarity_vector.length !== embeddingMeta.vector.length) {
    return false;
  }
  // Legacy records without stored metadata default to the deterministic 64-dim fallback
  const candidateModel = candidate.embedding_model || EMBEDDING_FALLBACK_MODEL;
  const candidateVersion = candidate.embedding_version || EMBEDDING_FALLBACK_VERSION;
  return (
    candidateModel === embeddingMeta.model && candidateVersion === embeddingMeta.version
  );
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000.0;
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaPhi = toRadians(lat2 - lat1);
  const deltaLambda = toRadians(lng2 - lng1);

  const a =
    Math.sin(deltaPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

async function findDuplicateComplaint({
  category,
  text,
  ward = null,
  lat = null,
  lng = null,
  maxDistanceMeters = 500.0,
  similarityThreshold = 0.8,
}) {
  const embeddingMeta = await geminiService.generateEmbeddingWithMeta(text);
  const newVector = embeddingMeta.vector;

  const filter = {
    status: { $in: ['new', 'assigned', 'in_progress', 'escalated'] },
  };
  if (category) {
    filter.category = category;
  }

  const candidates = await Complaint.find(filter).select(
    '+similarity_vector +embedding_model +embedding_version'
  );

  let bestMatch = null;
  let highestScore = 0.0;
  let bestMatchMode = null;

  const hasIncomingCoords = isValidCoords(lat, lng);
  const normalizedWard = typeof ward === 'string' && ward.trim() ? ward.trim().toLowerCase() : null;

  for (const candidate of candidates) {
    if (!areEmbeddingsCompatible(candidate, embeddingMeta)) {
      continue;
    }

    const hasCandidateCoords = isValidCoords(candidate.location_lat, candidate.location_lng);
    let matchMode = 'spatial';

    if (hasIncomingCoords && hasCandidateCoords) {
      const dist = calculateDistanceMeters(
        lat,
        lng,
        candidate.location_lat,
        candidate.location_lng
      );
      if (dist > maxDistanceMeters) {
        continue;
      }
    } else {
      // Missing coords on either side: never silently match across different wards
      const candidateWard =
        typeof candidate.ward === 'string' && candidate.ward.trim()
          ? candidate.ward.trim().toLowerCase()
          : null;
      if (!normalizedWard || !candidateWard || normalizedWard !== candidateWard) {
        continue;
      }
      matchMode = 'ward_only';
    }

    const score = cosineSimilarity(newVector, candidate.similarity_vector);
    if (score > highestScore) {
      highestScore = score;
      bestMatch = candidate;
      bestMatchMode = matchMode;
    }
  }

  if (bestMatch && highestScore >= similarityThreshold) {
    return {
      duplicateComplaint: bestMatch,
      similarityScore: highestScore,
      newVector,
      embeddingMeta,
      matchMode: bestMatchMode,
    };
  }

  return {
    duplicateComplaint: null,
    similarityScore: 0.0,
    newVector,
    embeddingMeta,
    matchMode: null,
  };
}

module.exports = {
  cosineSimilarity,
  calculateDistanceMeters,
  isValidCoords,
  areEmbeddingsCompatible,
  findDuplicateComplaint,
};
