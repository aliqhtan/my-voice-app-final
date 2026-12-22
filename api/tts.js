// دالة خادم: تحتفظ بمفتاح Gemini بعيداً عن المتصفح.
// تعمل على Vercel كما هي، وأثناء التطوير عبر src/setupProxy.js
const VOICES = ['Iapetus', 'Gacrux', 'Algenib', 'Schedar', 'Orus'];
const MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-tts'];
const MAX_CHARS = 3000;

const prompt = (voice, text) =>
  voice === 'Iapetus'
    ? `تحدث بهذا النص بصوت فخم وواضح، وبنبرة هادئة ومهيبة. استخدم وقفات طبيعية للتنفس والتأكيد لجعل الكلام واقعياً ومؤثراً، لكن بدون تجويد أو ترتيل. اقرأ فقط النص التالي: ${text}`
    : `تصرف كمعلق صوتي محترف وموهوب. مهمتك هي أن تبث الحياة في النص التالي. لا تقرأه فحسب، بل اروِه. استخدم نبرة صوت طبيعية ودافئة، مع وقفات محسوبة للتنفس والتأكيد. غيّر في سرعة كلامك ونبرتك بمهارة لتجسيد المشاعر في النص. تحدث بلغة عربية فصيحة وواضحة. النص هو: ${text}`;

async function readBody(req) {
  if (req.body) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'الطلب غير مسموح.' });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return send(res, 500, { error: 'مفتاح Gemini غير مضبوط على الخادم (GEMINI_API_KEY).' });

  let body;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'طلب غير صالح.' });
  }
  const { text, voice } = body || {};
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_CHARS || !VOICES.includes(voice)) {
    return send(res, 400, { error: `اكتب نصاً لا يزيد على ${MAX_CHARS} حرف، واختر صوتاً من القائمة.` });
  }

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: prompt(voice, text) }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });

  try {
    let response;
    for (const model of MODELS) {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: payload,
      });
      if (response.status !== 404) break; // 404 = النموذج أُوقف، نجرّب التالي
    }
    if (!response.ok) {
      console.error('Gemini error', response.status, await response.text());
      return send(res, 502, { error: `رفضت خدمة Gemini الطلب (${response.status}).` });
    }
    const audio = (await response.json())?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!audio?.data || !audio.mimeType?.startsWith('audio/')) {
      return send(res, 502, { error: 'لم يتم العثور على بيانات صوتية في الاستجابة.' });
    }
    return send(res, 200, { data: audio.data, mimeType: audio.mimeType });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: 'تعذر الاتصال بخدمة Gemini. تحقق من الإنترنت.' });
  }
};
