// يشغّل دالة الخادم نفسها أثناء التطوير (npm start)
const tts = require('../api/tts');

module.exports = (app) => app.use('/api/tts', tts);
