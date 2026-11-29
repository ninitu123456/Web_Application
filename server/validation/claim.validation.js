import { HttpError } from '../utils/http-error.js';
import { positiveId } from './item.validation.js';

const invalid = () => new HttpError(400, 'Dữ liệu yêu cầu không hợp lệ');
function answers(value) {
  if (!Array.isArray(value) || value.length > 3) throw invalid();
  const seen = new Set();
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).some((key) => !['questionId', 'answer'].includes(key))) throw invalid();
    if (typeof entry.answer !== 'string') throw invalid();
    const answer = entry.answer.trim();
    if (!answer || Array.from(answer).length > 300) throw invalid();
    const questionId = positiveId(entry.questionId);
    if (seen.has(questionId)) throw invalid();
    seen.add(questionId);
    return { questionId, answer };
  });
}
// proofDescription is optional here: posts with verification questions take
// the answers as proof, and only legacy posts without questions need it. The
// service decides which applies once it can see the item.
export function validateCreateClaim(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['proofDescription', 'answers'].includes(key))) {
    throw invalid();
  }
  let proofDescription = null;
  if (body.proofDescription !== undefined && body.proofDescription !== null) {
    if (typeof body.proofDescription !== 'string') throw invalid();
    const value = body.proofDescription.trim();
    if (Buffer.byteLength(value, 'utf8') > 65535) throw invalid();
    proofDescription = value || null;
  }
  return { proofDescription, answers: body.answers === undefined ? [] : answers(body.answers) };
}

export { positiveId };
